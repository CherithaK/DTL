import {useEffect, useRef, useState} from 'react';
import {Phone, PhoneOff, Send, Mic, ShoppingBasket, CheckCircle2, AudioLines} from 'lucide-react';
import {useApp} from '../context/AppContext';
import {SUPPORTED_LANGUAGES, getTranslations, normalizeLanguage} from '../i18n';
import {apiFetch,apiResponse} from '../api';
import {openCallMicrophone, type MicMode} from '../callMicrophone';
import {MealSlot, SlotPlanData} from '../types';

const slots: MealSlot[] = ['breakfast','lunch','dinner'];
type Dish = {id:number; name:string; minutes?:number; missing?:string[]};
type Plan = Partial<Record<MealSlot,Dish|null>>;
type Choices = Partial<Record<MealSlot,Dish[]>>;
type Conversation = {focus:MealSlot|'all';action:string;choices:Partial<Record<MealSlot,number[]>>};
type Turn = {heard:string; reply:string; audio:string|null; plan:Plan; engine:string;language:string;choices:Choices;state:Conversation};
type CallEvent = {type:'heard';heard:string;language:string}|{type:'reply';turn:Turn}|{type:'audio';audio:string|null}|{type:'error'};
async function readTurn(options:RequestInit, onEvent:(e:CallEvent)=>void){
  const response=await apiResponse('/api/call/turn',{...options,headers:{Accept:'application/x-ndjson'}});
  if(!response.body||!response.headers.get('content-type')?.includes('ndjson')){
    const turn=await response.json() as Turn;
    onEvent({type:'heard',heard:turn.heard,language:turn.language});
    onEvent({type:'reply',turn});
    return turn.audio;
  }
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let pending='';
  try{
    while(true){
      const {value,done}=await reader.read();
      pending+=decoder.decode(value,{stream:!done});
      const lines=pending.split('\n');
      pending=lines.pop()||'';
      for(const line of lines){
        if(!line.trim())continue;
        const event=JSON.parse(line) as CallEvent;
        if(event.type==='audio')return event.audio;
        if(event.type==='error')throw Error('Please try that again.');
        onEvent(event);
      }
      if(done)return null;
    }
  }finally{reader.releaseLock();}
}
const hints={
  en:['Auto','More choices','Show me three more options for'],
  kn:['ಸ್ವಯಂ','ಇನ್ನಷ್ಟು ಆಯ್ಕೆಗಳು','ಇನ್ನೂ ಮೂರು ಆಯ್ಕೆಗಳನ್ನು ಹೇಳಿ'],
  hi:['अपने आप','और विकल्प','तीन और विकल्प बताइए'],
  te:['ఆటో','మరిన్ని ఎంపికలు','ఇంకా మూడు ఎంపికలు చెప్పండి'],
  ta:['தானாக','மேலும் விருப்பங்கள்','வேறு மூன்று விருப்பங்கள் சொல்லுங்கள்']
};
function tomorrow() {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now()+86400000);
}
function ids(p:Plan) {
  return Object.fromEntries(slots.map(s=>[s,p[s]?.id ?? null]));
}
async function encoded(blob:Blob) {
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(new Error('Recording could not be read.'));
    reader.readAsDataURL(blob);
  });
}

export function KitchenCall(){
  const {user,language:appLanguage,t}=useApp();
  const ui=t.call;
  const [engine,setEngine]=useState(ui.planner);
  const [checked,setChecked]=useState(false);
  const [basket,setBasket]=useState('');
  const [adding,setAdding]=useState(false);
  const useBrowser=useRef(true);
  const [language,setLanguage]=useState(appLanguage+'-IN');
  const spoken=useRef(language);
  const [detected,setDetected]=useState(language);
  const code=normalizeLanguage(detected.split('-')[0]);
  const prompts=getTranslations(code).call;
  const [choices,setChoices]=useState<Choices>({});
  const [focus,setFocus]=useState<MealSlot>('dinner');
  const [expanded,setExpanded]=useState(false);
  const conversation=useRef<Conversation|undefined>(undefined);
  const microphone=useRef<((mode:MicMode)=>void)|null>(null);
  const playback=useRef(0);
  const hasGnani=useRef(false);
  const [phase,setPhase]=useState<'Opening microphone'|'Listening'|'Paused'|'Thinking'|'Speaking'>('Paused');
  const [pending,setPending]=useState('');
  const [lines,setLines]=useState<string[]>([]);
  const [plan,setPlan]=useState<Plan>({});
  const [message,setMessage]=useState('');
  const [typed,setTyped]=useState('');
  const [saved,setSaved]=useState(false);
  const [saving,setSaving]=useState(false);
  const [connected,setConnected]=useState(false);
  const session=useRef<AbortController|null>(null);
  const player=useRef<HTMLAudioElement|null>(null);
  const draft=useRef<Plan>({});
  const history=useRef<string[]>([]);
  const date=useRef(tomorrow());
  const touched=useRef(false);
  const stopMic=useRef<(()=>void)|undefined>(undefined);
  function disconnect(){
    ++playback.current;microphone.current=null;
    session.current?.abort();session.current=null;
    player.current?.pause();player.current=null;
    window.speechSynthesis?.cancel();
    stopMic.current=undefined;
  }
  useEffect(()=>{
    let mounted=true;
    apiFetch<{gnaniConfigured:boolean}>('/api/health').then(status=>{
      if(!mounted)return;
      hasGnani.current=status.gnaniConfigured;useBrowser.current=!status.gnaniConfigured;
      setEngine(status.gnaniConfigured?'Gnani':ui.browser+' · '+ui.builtin);
    }).catch(()=>setEngine(ui.browser+' · '+ui.builtin)).finally(()=>{if(mounted)setChecked(true);});
    apiFetch<{slots:Record<MealSlot,SlotPlanData>}>('/api/plans/today?date='+date.current).then(({slots:day})=>{
      if(!mounted||touched.current)return;
      const existing:Plan={};
      for(const slot of slots){
        const m=day[slot].preferencesByMeal.find(x=>day[slot].myPreferenceMealIds.includes(x.mealId));
        if(m)existing[slot]={id:m.mealId,name:m.mealName};
      }
      draft.current=existing;setPlan(existing);setSaved(slots.every(s=>existing[s]));
    }).catch(()=>{});
    return ()=>{mounted=false;disconnect();};
  },[]);

  function hangUp(){
    disconnect();setPending('');setConnected(false);setPhase('Paused');
  }
  function addLine(line:string){
    history.current=[...history.current.slice(-11),line];setLines([...history.current]);
  }
  async function listen(c:AbortController){
    if(c.signal.aborted)return;
    setPhase('Opening microphone');
    try{
      if(useBrowser.current){
        const speech = window as Window & {SpeechRecognition?:any;webkitSpeechRecognition?:any};
        const Rec=speech.SpeechRecognition||speech.webkitSpeechRecognition;
        if(!Rec){setPhase('Paused');setMessage(ui.repeat);return;}
        const rec=new Rec();
        rec.lang=spoken.current;
        rec.continuous=false;
        rec.interimResults=false;
        let done=false;
        const cancel=()=>{done=true;rec.abort();};
        c.signal.addEventListener('abort',cancel,{once:true});
        stopMic.current=()=>rec.stop();
        rec.onresult=(e:{results:{transcript:string}[][]})=>{
          if(done||c.signal.aborted)return;
          done=true;void turn(c,{text:e.results[0][0].transcript});
        };
        rec.onend=()=>{
          c.signal.removeEventListener('abort',cancel);
          if(!done&&!c.signal.aborted){setPhase('Paused');setMessage(ui.repeat);}
        };
        rec.onerror=()=>{
          if(done||c.signal.aborted)return;
          done=true;setPhase('Paused');setMessage(ui.repeat);
        };
        rec.start();setPhase('Listening');return;
      }
      if(!microphone.current){
        const control=await openCallMicrophone(c.signal,async wav=>{
          if(c.signal.aborted)return;
          stopMic.current=undefined;
          if(wav.size<3244){microphone.current?.('listen');stopMic.current=()=>microphone.current?.('finish');return;}
          setPhase('Thinking');
          try{await turn(c,{clip:await encoded(wav)});}
          catch{if(!c.signal.aborted){setPhase('Paused');setMessage(ui.repeat);}}
        },()=>{
          ++playback.current;
          player.current?.pause();
          window.speechSynthesis?.cancel();
          setPhase('Listening');
          stopMic.current=()=>microphone.current?.('finish');
        });
        if(c.signal.aborted)return;
        microphone.current=control;
      }
      microphone.current('listen');
      stopMic.current=()=>microphone.current?.('finish');
      setPhase('Listening');
    }catch{
      if(!c.signal.aborted){setPhase('Paused');setMessage(ui.mic);}
    }
  }
  function say(c:AbortController,text:string,audio?:string|null){
    if(c.signal.aborted)return;
    setPhase('Speaking');
    const generation=++playback.current;
    microphone.current?.('speaking');
    const valid=()=>!c.signal.aborted&&generation===playback.current;
    const next=()=>{
      if(!valid())return;
      ++playback.current;clearTimeout(timer);
      void listen(c);
    };
    const timer=window.setTimeout(next,Math.max(12000,text.length*125));
    c.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    const fallback=()=>{
      if(!valid())return;
      if(!window.speechSynthesis){next();return;}
      const voice=new SpeechSynthesisUtterance(text);voice.lang=spoken.current;
      voice.onend=next;voice.onerror=next;window.speechSynthesis.speak(voice);
    };
    if(audio){
      const a=new Audio('data:audio/wav;base64,'+audio);player.current=a;
      a.onended=next;a.play().catch(fallback);
    }else fallback();
  }
  async function turn(c:AbortController,input:{text?:string;clip?:string;selection?:{slot:MealSlot;id:number};optionsFor?:MealSlot}){
    if(c.signal.aborted)return;
    setPhase('Thinking');setMessage('');setPending(input.text||'');setTyped('');
    let answer='';
    try {
      const audio=await readTurn({method:'POST',signal:c.signal,
        body:JSON.stringify({language:spoken.current,state:conversation.current,date:date.current,history:history.current,plan:ids(draft.current),...input})},
        event=>{
          if(c.signal.aborted)return;
          if(event.type==='heard'){
            spoken.current=event.language;setDetected(event.language);
            setPending(event.heard);
          }
          if(event.type!=='reply')return;
          const r=event.turn;
          answer=r.reply;
          setPending('');
          setEngine(r.engine==='evon'?'Gnani Evon':hasGnani.current?'Gnani · '+ui.builtin:ui.builtin);
          conversation.current=r.state;
          setChoices(r.choices||{});
          const target=r.state.focus==='all'?'dinner':r.state.focus;
          setFocus(target);
          if(r.state.action!=='talk')setExpanded(['options','more'].includes(r.state.action)&&Boolean(r.choices[target]?.length));
          if(slots.some(s=>draft.current[s]?.id!==r.plan[s]?.id)){setSaved(false);setBasket('');}
          draft.current=r.plan;setPlan(r.plan);
          addLine(ui.you+' · '+r.heard);addLine('Hearth · '+r.reply);
        });
      if(c.signal.aborted)return;
      if(!answer)throw Error(ui.repeat);
      say(c,answer,audio);
    }catch(e){
      if(c.signal.aborted)return;
      setPending('');
      if(answer){say(c,answer);return;}
      if(input.text)setTyped(input.text);
      setMessage((e as Error).message);
      if(input.clip && microphone.current){void listen(c);return;}
      setPhase('Paused');
    }
  }
  function takeTurn(){
    if(microphone.current && session.current){
      ++playback.current;
      microphone.current('hold');
      player.current?.pause();
      window.speechSynthesis?.cancel();
      return session.current;
    }
    return restart();
  }
  function restart(){
    disconnect();
    const c=new AbortController();session.current=c;setMessage('');
    return c;
  }
  function send(text:string){
    if(!text.trim()||phase==='Thinking')return;
    void turn(takeTurn(),{text:text.trim()});
  }
  function explore(slot:MealSlot){
    if(conversation.current)conversation.current.focus=slot;
    setFocus(slot);
    if(choices[slot]?.length && (expanded || choices[slot]!.length>1))setExpanded(true);
    else more(slot);
  }
  function choose(dish:Dish){
    void turn(takeTurn(),{text:dish.name,selection:{slot:focus,id:dish.id}});
  }
  function more(slot:MealSlot){
    void turn(takeTurn(),{text:hints[code][2]+' · '+getTranslations(code).slots[slot],optionsFor:slot});
  }
  async function groceries(){
    setAdding(true);
    try {
      const {added}=await apiFetch<{added:number}>('/api/call/groceries',{method:'POST',body:JSON.stringify({date:date.current,plan:ids(draft.current)})});
      setBasket(added ? ui.added+' · '+added : ui.none);
    } catch(e){setMessage((e as Error).message);} finally{setAdding(false);}
  }
  function start(){
    disconnect();touched.current=true;date.current=tomorrow();
    const c=new AbortController();session.current=c;
    spoken.current=language;setDetected(language);
    setChoices({});setExpanded(false);conversation.current=undefined;
    history.current=[];setMessage('');setPending('');setConnected(true);setFocus('dinner');
    const lang=normalizeLanguage(language.split('-')[0]);
    const greeting=lang==='en' && slots.every(s=>draft.current[s])
      ? 'Hey! Tomorrow’s menu is here. What would you like to change?'
      : getTranslations(lang).call.greeting;
    addLine('Hearth · '+greeting);
    say(c,greeting);
  }
  async function save(){
    hangUp();setSaving(true);setMessage('');
    try {
      await apiFetch('/api/call/save',{method:'POST',body:JSON.stringify({date:date.current,plan:ids(draft.current)})});
      setSaved(true);
    }catch(e){setMessage((e as Error).message);}
    finally{setSaving(false);}
  }
  const hasPlan=slots.some(s=>plan[s]);
  const full=slots.every(s=>plan[s]);
  const missing=[...new Set(slots.flatMap(s=>plan[s]?.missing||[]))];
  return <section className="kitchen-call rounded-3xl text-white p-4 sm:p-5 space-y-3">
    <div className="flex items-center gap-3">
      <div className={'voice-mark '+(connected?'active':'')}><AudioLines size={26}/></div>
      <div className="flex-1">
        <p className="text-[11px] tracking-wide text-[#f6d699] font-semibold">{engine}{!connected&&hasGnani.current&&<span> · {hints[appLanguage][0]}</span>}{connected && <span> · {hasGnani.current?hints[appLanguage][0]+' · ':''}{SUPPORTED_LANGUAGES.find(l=>l.code===code)?.nativeLabel}</span>}</p>
        <h2 className="font-bold text-xl tracking-tight">{ui.title}</h2>
        <p className="text-xs text-[#D9E8DA]">{new Date(date.current+'T12:00:00').toLocaleDateString(appLanguage+'-IN',{weekday:'long',month:'long',day:'numeric'})} · {ui.three}</p>
      </div>
    </div>
    {!connected ? <div className="flex items-center gap-2 flex-wrap">
      <select aria-label={ui.voice} value={language} onChange={e=>{setLanguage(e.target.value);setDetected(e.target.value);}} className="bg-white/10 text-white border border-white/30 rounded-xl p-3 text-sm">
          {SUPPORTED_LANGUAGES.map(l=><option key={l.code} className="text-black" value={l.code+'-IN'}>{l.nativeLabel}</option>)}
      </select>
      <button disabled={!checked||saving||adding} onClick={start} className="bg-[#F8E7BF] text-[#263B29] flex-1 justify-center flex items-center gap-2 rounded-xl px-3 py-3 font-bold text-sm"><Phone size={17}/>{ui.call}</button>
    </div> : <>
      <div className="flex gap-2 items-center flex-wrap">
        <span role="status" className="text-sm font-semibold flex items-center gap-1.5"><span className={phase==='Paused'?'w-2 h-2 bg-white/50 rounded-full':'w-2 h-2 bg-[#bde8a3] rounded-full animate-pulse'}/>{ui[phase]}</span>
        {phase==='Listening' && <button onClick={()=>stopMic.current?.()} className="underline text-sm p-1">{ui.done}</button>}
        {(phase==='Paused'||phase==='Speaking') && <button onClick={()=>void listen(takeTurn())} className="flex items-center gap-1 text-sm underline p-1"><Mic size={14}/>{phase==='Paused'?ui.resume:ui.interrupt}</button>}
        <button aria-label={ui.endCall} onClick={hangUp} className="ml-auto rounded-xl bg-[#B9473F] px-4 py-3 flex gap-2 items-center text-sm"><PhoneOff size={18}/>{ui.end}</button>
      </div>
      {lines.length>0 && <div aria-live="polite" className="rounded-xl bg-black/15 text-sm p-3 space-y-1.5 break-words">{pending?<p className="text-[#f5d99d]">{ui.you} · {pending}</p>:lines.slice(-2).map((line,i)=><p className={line.startsWith(ui.you+' · ')?'text-[#f5d99d]':''} key={i}>{line}</p>)}</div>}
      <form className="flex gap-2" onSubmit={e=>{e.preventDefault();send(typed);}}>
        <input aria-label={ui.type} maxLength={600} value={typed} onChange={e=>setTyped(e.target.value)} className="min-w-0 flex-1 rounded-xl p-2.5 text-base text-black bg-white" placeholder={ui.type}/>
        <button aria-label={ui.send} disabled={!typed.trim()||phase==='Thinking'} className="rounded-xl p-3 bg-white/20 disabled:opacity-50"><Send size={18}/></button>
      </form>
      <div className="flex flex-wrap gap-2">
        {!expanded && (full?[prompts.dinner,prompts.lunch]:[prompts.veg,prompts.dosa]).map(prompt=>
          <button key={prompt} disabled={phase==='Thinking'} className="text-xs border border-white/40 rounded-full py-2 px-3 disabled:opacity-50" onClick={()=>send(prompt)}>{prompt}</button>)}
        {!expanded && <button className="text-xs rounded-full py-2 px-3 bg-white/15" disabled={phase==='Thinking'} onClick={()=>explore(focus)}>{hints[appLanguage][1]}</button>}
      </div>
      {expanded && <div className="rounded-2xl bg-black/15 p-2 space-y-2">
        <div className="grid grid-cols-3 gap-1">{slots.map(s=><button key={s} disabled={phase==='Thinking'} aria-pressed={focus===s} className={'text-xs py-2 rounded-lg [overflow-wrap:anywhere] '+(focus===s?'bg-[#F8E7BF] text-[#203e32] font-semibold':'bg-white/10')} onClick={()=>explore(s)}>{t.slots[s]}</button>)}</div>
        {choices[focus]?.map((dish,i)=><button key={dish.id} disabled={phase==='Thinking'} onClick={()=>choose(dish)} className="w-full flex text-left items-center rounded-xl gap-2 px-3 py-2 bg-white/10 text-sm">
          <span className="font-bold text-[#f5d99d]">{i+1}</span>
          <span className="flex-1">{dish.name}</span>
          <span className="text-xs">{dish.minutes} {t.common.mins}</span>
          {plan[focus]?.id===dish.id&&<CheckCircle2 size={15}/>}
        </button>)}
        <button className="w-full py-2 text-sm text-[#f5d99d]" disabled={phase==='Thinking'} onClick={()=>more(focus)}>{hints[appLanguage][1]} →</button>
      </div>}
    </>}
    {message && <p role="alert" className="text-sm text-[#ffe1ae]">{message}</p>}
    {hasPlan && <div className="rounded-2xl bg-[#fffcf6] text-[#263B29] py-1 px-3 divide-y divide-[#ebe6d9]">{slots.map(s=>
      <div key={s} className="flex gap-2 items-center py-2.5 text-sm"><span className="capitalize text-[#716a62] w-[31%] text-xs leading-5 shrink-0 [overflow-wrap:anywhere]">{t.slots[s]}</span><strong className="flex-1 min-w-0 break-words">{plan[s]?.name || ui.undecided}</strong>{plan[s]?.minutes && <span className="text-xs">{plan[s]?.minutes} {t.common.mins}</span>}</div>)}
      {missing.length>0 && <p className="text-xs py-2 leading-relaxed"><b>{ui.gaps}</b> · {missing.join(', ')}</p>}
    </div>}
    {saved ? <>
      <p className="text-sm flex gap-2 items-center"><CheckCircle2 size={17}/>{ui.saved}</p>
      {user?.permissions.canManageShoppingList && (basket?<p className="text-sm text-[#f6d699]">{basket}</p>:<button disabled={adding} onClick={groceries} className="rounded-xl flex items-center gap-2 bg-white/15 py-3 px-4 text-sm font-bold"><ShoppingBasket size={17}/>{adding?ui.checking:ui.add}</button>)}
    </> : full && <button disabled={saving || phase==='Thinking'} onClick={save} className="w-full rounded-xl bg-[#F8E7BF] text-[#263B29] px-4 py-3 font-bold text-sm">{saving?ui.saving:ui.save}</button>}
  </section>;
}

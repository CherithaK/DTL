import {useEffect, useRef, useState} from 'react';
import {Phone, PhoneOff, Send, Mic, ShoppingBasket, CheckCircle2, AudioLines} from 'lucide-react';
import {useApp} from '../context/AppContext';
import {apiFetch} from '../api';
import {recordMeal} from '../mealRecording';
import {MealSlot, SlotPlanData} from '../types';

const slots: MealSlot[] = ['breakfast','lunch','dinner'];
type Dish = {id:number; name:string; minutes?:number; missing?:string[]};
type Plan = Partial<Record<MealSlot,Dish|null>>;
type Turn = {heard:string; reply:string; audio:string|null; plan:Plan; engine:string};
const greetings:Record<string,string> = {
  'en-IN':"Hello, this is Hearth. Let's plan tomorrow's meals. What's on your mind?",
  'kn-IN':'ನಮಸ್ಕಾರ! ನಾನು ಹರ್ಥ್. ನಾಳೆಯ ತಿಂಡಿ, ಊಟಕ್ಕೆ ಏನು ಮಾಡೋಣ?',
  'hi-IN':'नमस्ते! मैं हर्थ हूँ। कल के नाश्ते और खाने में आप क्या पसंद करेंगे?'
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
  const {user}=useApp();
  const [engine,setEngine]=useState('Voice planner');
  const [basket,setBasket]=useState('');
  const [adding,setAdding]=useState(false);
  const useBrowser=useRef(true);
  const [language,setLanguage]=useState('en-IN');
  const [phase,setPhase]=useState('Ready');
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
    session.current?.abort();session.current=null;
    player.current?.pause();player.current=null;
    window.speechSynthesis?.cancel();
    stopMic.current=undefined;
  }
  useEffect(()=>{
    let mounted=true;
    apiFetch<{gnaniConfigured:boolean}>('/api/health').then(status=>{
      if(!mounted)return;
      useBrowser.current=!status.gnaniConfigured;
      setEngine(status.gnaniConfigured?'Gnani voice':'Browser voice · Built-in planner');
    }).catch(()=>setEngine('Browser voice · Built-in planner'));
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
    disconnect();setConnected(false);setPhase('Call ended');
  }
  function addLine(line:string){
    history.current=[...history.current.slice(-7),line];setLines([...history.current]);
  }
  async function listen(c:AbortController){
    if(c.signal.aborted)return;
    setPhase('Opening microphone');
    try{
      if(useBrowser.current){
        const speech = window as Window & {SpeechRecognition?:any;webkitSpeechRecognition?:any};
        const Rec=speech.SpeechRecognition||speech.webkitSpeechRecognition;
        if(!Rec){setPhase('Paused');setMessage('Voice input needs a compatible browser. Type below or use keyboard dictation.');return;}
        const rec=new Rec();
        rec.lang=language;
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
          if(!done&&!c.signal.aborted){setPhase('Paused');setMessage('Tap Resume to speak, or use the keyboard.');}
        };
        rec.onerror=()=>{
          if(done||c.signal.aborted)return;
          done=true;setPhase('Paused');setMessage('Couldn’t hear you. Check microphone access or type below.');
        };
        rec.start();setPhase('Listening');return;
      }
      stopMic.current=await recordMeal(c.signal,async wav=>{
        if(c.signal.aborted)return;
        stopMic.current=undefined;
        if(wav.size<3244){setPhase('Paused');setMessage('No speech detected. Resume when ready.');return;}
        setPhase('Thinking');
        try{await turn(c,{clip:await encoded(wav)});}
        catch{if(!c.signal.aborted){setPhase('Paused');setMessage('Could not read the microphone recording.');}}
      },true);
      if(!c.signal.aborted)setPhase('Listening');
    }catch{
      if(!c.signal.aborted){setPhase('Paused');setMessage('Allow microphone access, then tap Resume. You can also type a turn.');}
    }
  }
  function say(c:AbortController,text:string,audio?:string|null){
    if(c.signal.aborted)return;
    setPhase('Speaking');
    let finished=false;
    const next=()=>{if(finished||c.signal.aborted)return;finished=true;void listen(c);};
    const timer=window.setTimeout(next,Math.max(10000,text.length*115));
    c.signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    const fallback=()=>{
      if(c.signal.aborted)return;
      if(!window.speechSynthesis){next();return;}
      const voice=new SpeechSynthesisUtterance(text);voice.lang=language;
      voice.onend=next;voice.onerror=next;window.speechSynthesis.speak(voice);
    };
    if(audio){
      const a=new Audio('data:audio/wav;base64,'+audio);player.current=a;
      a.onended=next;a.play().catch(fallback);
    }else fallback();
  }
  async function turn(c:AbortController,input:{text?:string;clip?:string}){
    if(c.signal.aborted)return;
    setPhase('Thinking');setMessage('');
    try {
      const r=await apiFetch<Turn>('/api/call/turn',{method:'POST',signal:c.signal,
        body:JSON.stringify({language,date:date.current,history:history.current,plan:ids(draft.current),...input})});
      if(c.signal.aborted)return;
      setEngine(r.engine==='evon'?(r.audio?'Gnani Evon · Timbre':'Gnani Evon · Browser voice'):'Built-in planner');
      setSaved(false);setBasket('');draft.current=r.plan;setPlan(r.plan);
      addLine('You · '+r.heard);addLine('Hearth · '+r.reply);setTyped('');
      say(c,r.reply,r.audio);
    }catch(e){if(!c.signal.aborted){
      if(input.clip){useBrowser.current=true;setEngine('Browser speech');}
      setPhase('Paused');setMessage((e as Error).message);
    }}
  }
  function restart(){
    disconnect();
    const c=new AbortController();session.current=c;setMessage('');
    return c;
  }
  function send(text:string){
    if(!text.trim()||phase==='Thinking')return;
    void turn(restart(),{text:text.trim()});
  }
  async function groceries(){
    setAdding(true);
    try {
      const {added}=await apiFetch<{added:number}>('/api/call/groceries',{method:'POST',body:JSON.stringify({date:date.current,plan:ids(draft.current)})});
      setBasket(added ? added+' new items in Pantry → Shopping list' : 'No new groceries needed.');
    } catch(e){setMessage((e as Error).message);} finally{setAdding(false);}
  }
  function start(){
    disconnect();touched.current=true;date.current=tomorrow();
    const c=new AbortController();session.current=c;
    history.current=[];setMessage('');setConnected(true);
    const greeting=greetings[language];addLine('Hearth · '+greeting);say(c,greeting);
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
        <p className="text-[11px] tracking-wide text-[#f6d699] font-semibold">{engine}</p>
        <h2 className="font-bold text-xl tracking-tight">Plan tomorrow</h2>
        <p className="text-xs text-[#D9E8DA]">{new Date(date.current+'T12:00:00').toLocaleDateString('en-IN',{weekday:'long',month:'long',day:'numeric'})} · 3 meals</p>
      </div>
    </div>
    {!connected ? <div className="flex items-center gap-2 flex-wrap">
      <select aria-label="Call language" value={language} onChange={e=>setLanguage(e.target.value)} className="bg-white/10 text-white border border-white/30 rounded-xl p-3 text-sm">
        <option className="text-black" value="en-IN">English</option><option className="text-black" value="kn-IN">ಕನ್ನಡ</option><option className="text-black" value="hi-IN">हिन्दी</option>
      </select>
      <button disabled={saving||adding} onClick={start} className="bg-[#F8E7BF] text-[#263B29] flex-1 justify-center flex items-center gap-2 rounded-xl px-3 py-3 font-bold text-sm"><Phone size={17}/>Call Hearth</button>
    </div> : <>
      <div className="flex gap-2 items-center flex-wrap">
        <span role="status" className="text-sm font-semibold flex items-center gap-1.5"><span className="w-2 h-2 bg-[#bde8a3] rounded-full animate-pulse"/>{phase}</span>
        {phase==='Listening' && <button onClick={()=>stopMic.current?.()} className="underline text-sm p-1">Done</button>}
        {(phase==='Paused'||phase==='Speaking') && <button onClick={()=>void listen(restart())} className="flex items-center gap-1 text-sm underline p-1"><Mic size={14}/>{phase==='Paused'?'Resume':'Interrupt'}</button>}
        <button aria-label="End call" onClick={hangUp} className="ml-auto rounded-xl bg-[#B9473F] px-4 py-3 flex gap-2 items-center text-sm"><PhoneOff size={18}/>End</button>
      </div>
      {lines.length>0 && <div aria-live="polite" className="rounded-xl bg-black/15 text-sm p-3 space-y-1.5 break-words">{lines.slice(-2).map((line,i)=><p className={line.startsWith('You')?'text-[#f5d99d]':''} key={i}>{line}</p>)}</div>}
      <form className="flex gap-2" onSubmit={e=>{e.preventDefault();send(typed);}}>
        <input aria-label="Message Hearth" maxLength={600} value={typed} onChange={e=>setTyped(e.target.value)} className="min-w-0 flex-1 rounded-xl p-2.5 text-base text-black bg-white" placeholder="Or type a request"/>
        <button aria-label="Send" disabled={!typed.trim()||phase==='Thinking'} className="rounded-xl p-3 bg-white/20 disabled:opacity-50"><Send size={18}/></button>
      </form>
      <div className="flex flex-wrap gap-2">
        {(full?['Change only dinner','Make lunch quicker']:['Plan three vegetarian meals','Start with masala dosa']).map(prompt=>
          <button key={prompt} disabled={phase==='Thinking'} className="text-xs border border-white/40 rounded-full py-2 px-3 disabled:opacity-50" onClick={()=>send(prompt)}>{prompt}</button>)}
      </div>
    </>}
    {message && <p role="alert" className="text-sm text-[#ffe1ae]">{message}</p>}
    {hasPlan && <div className="rounded-2xl bg-[#fffcf6] text-[#263B29] py-1 px-3 divide-y divide-[#ebe6d9]">{slots.map(s=>
      <div key={s} className="flex gap-2 items-center py-2.5 text-sm"><span className="capitalize text-[#716a62] w-16 text-xs shrink-0">{s}</span><strong className="flex-1">{plan[s]?.name || 'Undecided'}</strong>{plan[s]?.minutes && <span className="text-xs">{plan[s]?.minutes} min</span>}</div>)}
      {missing.length>0 && <p className="text-xs py-2 leading-relaxed"><b>Pantry gaps</b> · {missing.join(', ')}</p>}
    </div>}
    {saved ? <>
      <p className="text-sm flex gap-2 items-center"><CheckCircle2 size={17}/>Tomorrow’s preferences saved</p>
      {user?.permissions.canManageShoppingList && (basket?<p className="text-sm text-[#f6d699]">{basket}</p>:<button disabled={adding} onClick={groceries} className="rounded-xl flex items-center gap-2 bg-white/15 py-3 px-4 text-sm font-bold"><ShoppingBasket size={17}/>{adding?'Checking pantry…':'Add missing groceries'}</button>)}
    </> : full && <button disabled={saving || phase==='Thinking'} onClick={save} className="w-full rounded-xl bg-[#F8E7BF] text-[#263B29] px-4 py-3 font-bold text-sm">{saving?'Saving…':'Save preferences for tomorrow'}</button>}
  </section>;
}

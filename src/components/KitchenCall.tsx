import {useEffect, useRef, useState} from 'react';
import {Phone, PhoneOff} from 'lucide-react';
import {apiFetch} from '../api';
import {recordMeal} from '../mealRecording';
import {MealSlot, SlotPlanData} from '../types';

const slots: MealSlot[] = ['breakfast','lunch','dinner'];
type Dish = {id:number; name:string};
type Plan = Partial<Record<MealSlot,Dish|null>>;
type Turn = {heard:string; reply:string; audio:string|null; plan:Plan};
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
      setSaved(false);draft.current=r.plan;setPlan(r.plan);
      addLine('You · '+r.heard);addLine('Hearth · '+r.reply);setTyped('');
      say(c,r.reply,r.audio);
    }catch(e){if(!c.signal.aborted){setPhase('Paused');setMessage((e as Error).message);}}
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
  return <section className="rounded-3xl bg-[#264535] text-white p-5 space-y-3">
    <div className="flex items-center justify-between gap-3"><h2 className="font-bold text-lg">Tomorrow’s kitchen call</h2><Phone size={21}/></div>
    <p className="text-sm text-[#D9E8DA]">{new Date(date.current+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'short',day:'numeric'})} · Breakfast, lunch and dinner</p>
    {!connected ? <div className="flex items-center gap-2 flex-wrap"><select aria-label="Call language" value={language} onChange={e=>setLanguage(e.target.value)} className="bg-white text-black rounded-xl p-2.5">
      <option value="en-IN">English</option><option value="kn-IN">ಕನ್ನಡ</option><option value="hi-IN">हिन्दी</option></select>
      <button disabled={saving} onClick={start} className="bg-[#F8E7BF] text-[#263B29] rounded-xl px-4 py-3 font-bold text-sm">Call Hearth</button></div> :
      <div className="flex gap-2 items-center flex-wrap">
        <span role="status" className="text-sm font-semibold">{phase}…</span>
        {phase==='Listening' && <button onClick={()=>stopMic.current?.()} className="underline text-sm">Done speaking</button>}
        {phase==='Paused' && <button onClick={()=>{setMessage('');if(session.current)void listen(session.current);}} className="underline">Resume</button>}
        <button onClick={hangUp} className="ml-auto rounded-xl bg-[#AB423E] px-3 py-3 flex gap-2 items-center text-sm"><PhoneOff size={16}/>End call</button>
      </div>}
    {lines.length>0 && <div aria-live="polite" className="rounded-xl bg-black/15 text-sm p-3 space-y-1">{lines.slice(-2).map((line,i)=><p key={i}>{line}</p>)}</div>}
    {message && <p role="alert" className="text-sm">{message}</p>}
    {connected && phase==='Paused' && <form className="flex gap-2" onSubmit={e=>{e.preventDefault();if(session.current&&typed.trim())void turn(session.current,{text:typed});}}>
      <input aria-label="Type a turn" maxLength={600} value={typed} onChange={e=>setTyped(e.target.value)} className="min-w-0 flex-1 rounded-xl p-2 text-black bg-white" placeholder="Type a turn"/><button>Send</button></form>}
    {slots.some(s=>plan[s]) && <div className="rounded-xl bg-white text-[#263B29] p-3 space-y-1">{slots.map(s=><div key={s} className="flex gap-3 justify-between text-sm"><span className="capitalize">{s}</span><strong>{plan[s]?.name || 'Undecided'}</strong></div>)}</div>}
    {saved ? <p className="text-sm">Your preferences are saved for tomorrow.</p> : slots.every(s=>plan[s]) && <button disabled={saving || phase==='Thinking'} onClick={save} className="rounded-xl bg-[#F8E7BF] text-[#263B29] px-4 py-3 font-bold text-sm">{saving?'Saving…':'Save preferences for tomorrow'}</button>}
  </section>;
}
import { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';
import {useApp} from '../context/AppContext';
import {SUPPORTED_LANGUAGES} from '../i18n';
import { apiFetch } from '../api';
import { recordMeal } from '../mealRecording';
import { Meal, MealSlot } from '../types';

type Phase = 'idle' | 'permission' | 'recording' | 'searching';
type Answer = {mealId: number | null; transcript?: string; reply?: string; audio?: string | null};

export function MealFinder({slot, meals, onInspect}: {slot: MealSlot; meals: Meal[]; onInspect: (meal: Meal) => void}) {
  const {language:appLanguage,t}=useApp();
  const ui=t.call;
  const [question, setQuestion] = useState('');
  const [language, setLanguage] = useState(appLanguage+'-IN');
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<Meal>();
  const [audio, setAudio] = useState('');
  const previousId = useRef<number | undefined>(undefined);
  const turn = useRef<AbortController | null>(null);
  const finish = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => turn.current?.abort(), []);

  function cancel() {
    turn.current?.abort();
    turn.current = null;
    finish.current = undefined;
    setPhase('idle');
    setAudio('');
  }

  async function search(controller: AbortController, clip?: Blob) {
    setPhase('searching');
    setMessage(''); setAudio(''); setResult(undefined);
    try {
      const params = new URLSearchParams({slot, language});
      if (previousId.current) params.set('previousId', String(previousId.current));
      const answer = clip
        ? await apiFetch<Answer>('/api/meals/voice?' + params, {
            method:'POST', body:clip, headers:{'Content-Type':'audio/wav'}, signal:controller.signal
          })
        : await apiFetch<Answer>('/api/meals/find', {
            method:'POST', body:JSON.stringify({slot, question, previousId:previousId.current}), signal:controller.signal
          });
      if (controller.signal.aborted) return;
      if (answer.transcript) setQuestion(answer.transcript);
      const meal = meals.find(item => item.id === answer.mealId);
      previousId.current = meal?.id;
      setResult(meal);
      setMessage(answer.reply ?? (meal ? '' : 'No matching dish. Try a different ingredient or time limit.'));
      if (answer.audio) setAudio('data:audio/wav;base64,' + answer.audio);
      if (clip && !answer.audio) setMessage(text => text + ' Audio playback is unavailable for this reply.');
    } catch (error) {
      if (!controller.signal.aborted) setMessage((error as Error).message);
    } finally {
      if (!controller.signal.aborted) setPhase('idle');
    }
  }

  async function listen() {
    if (phase === 'recording') { finish.current?.(); return; }
    if (phase !== 'idle') return;
    const controller = new AbortController();
    turn.current = controller;
    setPhase('permission'); setMessage(''); setAudio(''); setResult(undefined);
    try {
      finish.current = await recordMeal(controller.signal, clip => void search(controller, clip));
      if (!controller.signal.aborted) setPhase('recording');
    } catch (error) {
      if (controller.signal.aborted) return;
      setMessage((error as Error).name === 'NotAllowedError'
        ? 'Allow microphone access in the browser, or type your request below.'
        : 'Microphone unavailable. Open Hearth on localhost or HTTPS, or type your request.');
      setPhase('idle');
    }
  }

  const busy = phase !== 'idle';
  const buttonStyle = 'rounded-xl bg-[#395D44] text-white px-4 py-3 text-sm font-semibold disabled:opacity-60';
  return <details className="rounded-2xl bg-[#E9F0EA] border border-[#C6D9C9] p-4" onToggle={e => {if (!e.currentTarget.open) cancel();}}>
    <summary className="cursor-pointer text-sm font-bold text-[#34523D]">{ui.finder}</summary>
    <div className="mt-3 space-y-3">
      <label className="block text-sm">{ui.voice}
        <select value={language} disabled={busy} onChange={e => setLanguage(e.target.value)}
          className="block mt-1 p-2 rounded-xl border bg-white w-full">
          {SUPPORTED_LANGUAGES.map(l=><option key={l.code} value={l.code+'-IN'}>{l.nativeLabel}</option>)}
        </select>
      </label>
      <div className="flex gap-2 flex-wrap">
        <button type="button" onClick={listen} disabled={busy && phase !== 'recording'}
          className={buttonStyle + ' inline-flex items-center gap-2'}>
          {phase === 'recording' ? <Square size={16}/> : <Mic size={16}/>}
          {phase === 'recording' ? ui.finish : ui.speak}
        </button>
        {busy && <button type="button" className="text-sm underline" onClick={cancel}>{t.common.cancel}</button>}
      </div>
      <p aria-live="polite" className="text-xs">{phase === 'recording' ? ui.Listening+'…' :
        phase === 'permission' ? ui['Opening microphone'] : phase === 'searching' ? ui.finding : ui.notice}</p>
      <form className="space-y-2" onSubmit={e => {
        e.preventDefault(); if (busy || !question.trim()) return;
        const controller = new AbortController(); turn.current = controller; void search(controller);
      }}>
        <label className="block text-sm">{t.slots[slot]}
          <input value={question} maxLength={300} required disabled={busy} onChange={e => {setQuestion(e.target.value); setResult(undefined); setAudio(''); setMessage('');}}
            placeholder={ui.example} className="block mt-2 bg-white w-full rounded-xl border border-[#C6D9C9] p-3 text-base"/>
        </label>
        <button disabled={busy || !question.trim()} className={buttonStyle}>{ui.find}</button>
      </form>
      <p aria-live="polite" className="text-sm">{message}</p>
      {audio && <audio key={audio} aria-label="Spoken meal recommendation" controls autoPlay src={audio} className="w-full"/>}
      {result && <button type="button" onClick={() => onInspect(result)} className="text-sm underline font-semibold">{result.name} · {ui.ingredients}</button>}
    </div>
  </details>;
}
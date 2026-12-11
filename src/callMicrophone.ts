import {makeWav} from './mealRecording';

export type MicMode='hold'|'listen'|'speaking'|'finish';
export async function openCallMicrophone(signal:AbortSignal, onClip:(wav:Blob)=>void, onInterrupt:()=>void) {
  const context=new AudioContext();
  let stream:MediaStream|undefined;
  let mic:AudioWorkletNode|undefined;
  function close() {
    if(mic)mic.port.onmessage=null;
    stream?.getTracks().forEach(t=>t.stop());
    if(context.state!=='closed') void context.close().catch(()=>{});
    signal.removeEventListener('abort',close);
  }
  signal.addEventListener('abort',close,{once:true});
  try {
    await context.resume();
    signal.throwIfAborted();
    stream=await navigator.mediaDevices.getUserMedia({audio:{
      echoCancellation:true,noiseSuppression:true,channelCount:1
    }});
    signal.throwIfAborted();
    await context.audioWorklet.addModule('/call-microphone.js');
    signal.throwIfAborted();
    mic=new AudioWorkletNode(context,'hearth-call');
    mic.port.onmessage=({data})=>{
      if(signal.aborted)return;
      if(data.interrupt)onInterrupt();
      else if(data.recording)onClip(makeWav(data.recording,data.rate));
    };
    context.createMediaStreamSource(stream).connect(mic);
    mic.connect(context.destination);
    return (mode:MicMode)=>mic?.port.postMessage(mode);
  } catch(e) {close();throw e;}
}

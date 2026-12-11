// Encode a mono, 16 kHz PCM WAV that the speech endpoint accepts.
export function makeWav(samples: Float32Array, inputRate: number) {
  const rate = 16000;
  const count = Math.floor(samples.length * rate / inputRate);
  const buffer = new ArrayBuffer(44 + 2 * count);
  const view = new DataView(buffer);
  function label(at: number, value: string) {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  }
  label(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true);
  label(8, 'WAVE'); label(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  label(36, 'data'); view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * inputRate / rate);
    const end = Math.max(start + 1, Math.floor((i + 1) * inputRate / rate));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j];
    const value = Math.max(-1, Math.min(1, sum / (end - start)));
    view.setInt16(44 + i * 2, value * (value < 0 ? 32768 : 32767), true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export async function recordMeal(signal: AbortSignal, onClip: (wav: Blob) => void, handsFree = false) {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
    throw new Error('Open Hearth on localhost or HTTPS to use the microphone.');
  }
  const context = new AudioContext();
  let stream: MediaStream | undefined;
  let mic: AudioWorkletNode | undefined;
  const close = () => {
    if (mic) mic.port.onmessage = null;
    stream?.getTracks().forEach(track => track.stop());
    if (context.state !== 'closed') void context.close().catch(() => {});
    signal.removeEventListener('abort', close);
  };
  signal.addEventListener('abort', close, {once:true});
  try {
    await context.resume();
    signal.throwIfAborted();
    stream = await navigator.mediaDevices.getUserMedia({audio:{channelCount:1, echoCancellation:true}});
    signal.throwIfAborted();
    await context.audioWorklet.addModule('/meal-microphone.js');
    signal.throwIfAborted();
    mic = new AudioWorkletNode(context, 'meal-microphone', {processorOptions:{handsFree}});
    mic.port.onmessage = ({data}) => {
      close();
      if (!signal.aborted) onClip(makeWav(data.recording, data.rate));
    };
    context.createMediaStreamSource(stream).connect(mic);
    mic.connect(context.destination); // The worklet outputs silence.
    return () => mic?.port.postMessage('finish');
  } catch (error) {
    close();
    throw error;
  }
}
// Keep one microphone for the call. Only forward voiced audio. While Hearth
// speaks, wait for sustained near-field audio before interrupting playback.
class CallMicrophone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(sampleRate * 24);
    this.reset('hold');
    this.port.onmessage = ({data}) => {
      if (data === 'finish') this.finish();
      else this.reset(data);
    };
  }
  reset(mode) {
    this.mode = mode;
    this.length = 0;
    this.voiced = 0;
    this.lastVoice = 0;
    this.started = false;
  }
  finish() {
    if (this.mode !== 'listen') return;
    const from = Math.max(0, this.firstVoice - Math.round(sampleRate * 0.22));
    const recording = this.samples.slice(from, this.started ? this.length : 0);
    this.reset('hold');
    this.port.postMessage({recording,rate:sampleRate},[recording.buffer]);
  }
  process(inputs) {
    const chunk = inputs[0]?.[0];
    if (!chunk || this.mode === 'hold') return true;
    const n = Math.min(chunk.length, this.samples.length - this.length);
    this.samples.set(chunk.subarray(0,n),this.length);
    this.length += n;
    const playing = this.mode === 'speaking';
    let energy = 0;
    for (const sample of chunk) energy += sample * sample;
    const voiced = energy/chunk.length > (playing ? 0.0025 : 0.00014);
    if (voiced && (!playing || this.length > sampleRate * 0.32)) {
      if (this.length - this.lastVoice > sampleRate * 0.16 && !this.started) this.voiced = 0;
      if (!this.voiced) this.firstVoice = this.length;
      this.voiced += n;
      this.lastVoice = this.length;
      if (!this.started && this.voiced > sampleRate * (playing ? 0.19 : 0.075)) {
        this.started = true;
        this.mode = 'listen';
        this.port.postMessage({speech:true,interrupt:playing});
      }
    }
    if (this.started && this.length-this.lastVoice > sampleRate*0.64) this.finish();
    else if (!this.started && this.length>sampleRate*16) {
      if (playing) this.reset('speaking');
      else this.reset('listen');
    } else if (this.length===this.samples.length) this.finish();
    return true;
  }
}
registerProcessor('hearth-call',CallMicrophone);

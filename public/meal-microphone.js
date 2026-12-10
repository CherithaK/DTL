// Collect at most 25 seconds, then transfer the mono recording to the page.
class MealMicrophone extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.samples = new Float32Array(sampleRate * 25);
    this.length = 0;
    this.handsFree = options.processorOptions?.handsFree;
    this.lastSpeech = 0;
    this.speechSamples = 0;
    this.finished = false;
    this.port.onmessage = () => this.finish();
  }
  finish() {
    if (this.finished) return;
    this.finished = true;
    const recording = this.samples.slice(0, this.length);
    this.port.postMessage({ recording, rate: sampleRate }, [recording.buffer]);
  }
  process(inputs) {
    if (this.finished) return false;
    const channel = inputs[0]?.[0];
    if (channel) {
      const count = Math.min(channel.length, this.samples.length - this.length);
      this.samples.set(channel.subarray(0, count), this.length);
      this.length += count;
      if (this.handsFree) {
        let energy = 0;
        for (const sample of channel) energy += sample * sample;
        if (energy / channel.length > 0.00018) {
          this.lastSpeech = this.length;
          this.speechSamples += count;
        }
        if (this.speechSamples > sampleRate * 0.12 && this.length - this.lastSpeech > sampleRate * 1.1) this.finish();
        if (!this.speechSamples && this.length > sampleRate * 10) { this.length = 0; this.finish(); }
      }
      if (this.length === this.samples.length) this.finish();
    }
    return true;
  }
}
registerProcessor('meal-microphone', MealMicrophone);
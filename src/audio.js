export class PracticeAudio {
  constructor() { this.context = null; this.voices = new Set(); }
  async ready() {
    this.context ??= new AudioContext();
    await this.context.resume();
  }
  get time() { return this.context?.currentTime ?? 0; }
  pluck(midi) {
    if (!this.context || this.context.state !== 'running') return;
    const context = this.context;
    const oscillator = context.createOscillator();
    const overtone = context.createOscillator();
    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    oscillator.type = 'triangle'; oscillator.frequency.value = frequency;
    overtone.type = 'sine'; overtone.frequency.value = frequency * 2;
    filter.type = 'lowpass'; filter.frequency.setValueAtTime(2200, context.currentTime);
    filter.frequency.exponentialRampToValueAtTime(650, context.currentTime + .65);
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(.14, context.currentTime + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + 1.1);
    oscillator.connect(filter); overtone.connect(filter); filter.connect(gain); gain.connect(context.destination);
    oscillator.start(); overtone.start(); oscillator.stop(context.currentTime + 1.2); overtone.stop(context.currentTime + 1.2);
    this.voices.add(gain);
    oscillator.onended = () => { gain.disconnect(); this.voices.delete(gain); };
  }
  silence() { for (const voice of this.voices) voice.gain.setTargetAtTime(0, this.time, .01); }
}

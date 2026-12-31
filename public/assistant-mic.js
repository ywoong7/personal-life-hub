class AssistantMic extends AudioWorkletProcessor {
  frames = new Int16Array(1600);
  offset = 0;
  mutedUntil = 0;

  constructor() {
    super();
    this.port.onmessage = ({ data }) => {
      this.mutedUntil = data.mutedUntil;
      this.offset = 0;
    };
  }

  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples || currentTime < this.mutedUntil) {
      this.offset = 0;
      return true;
    }
    for (const sample of samples) {
      this.frames[this.offset++] = Math.max(-1, Math.min(1, sample)) * 32767;
      if (this.offset === this.frames.length) {
        this.port.postMessage(this.frames.buffer, [this.frames.buffer]);
        this.frames = new Int16Array(1600);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor("assistant-mic", AssistantMic);

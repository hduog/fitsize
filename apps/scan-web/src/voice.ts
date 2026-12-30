/** Đọc lời nhắc bằng giọng tiếng Việt (nếu máy có) và phát tiếng bíp khi chụp. */
export class Voice {
  enabled = true;
  private audio: AudioContext | null = null;
  private lastText = '';
  private lastAt = 0;

  /** Gọi trong sự kiện bấm nút để trình duyệt cho phép phát âm thanh. */
  unlock(): void {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audio ??= new Ctx();
      void this.audio.resume();
    } catch { /* không có âm thanh */ }
  }

  beep(freq = 880, ms = 140): void {
    if (!this.enabled || !this.audio) return;
    try {
      const o = this.audio.createOscillator(), g = this.audio.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.25, this.audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.audio.currentTime + ms / 1000);
      o.connect(g).connect(this.audio.destination);
      o.start();
      o.stop(this.audio.currentTime + ms / 1000);
    } catch { /* bỏ qua */ }
  }

  say(text: string, force = false): void {
    if (!this.enabled || !('speechSynthesis' in window)) return;
    const now = performance.now();
    if (!force && (text === this.lastText ? now - this.lastAt < 6000 : now - this.lastAt < 2500)) return;
    this.lastText = text;
    this.lastAt = now;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'vi-VN';
      const v = speechSynthesis.getVoices().find((x) => x.lang.toLowerCase().startsWith('vi'));
      if (v) u.voice = v;
      u.rate = 1.05;
      speechSynthesis.speak(u);
    } catch { /* bỏ qua */ }
  }

  stop(): void {
    try { speechSynthesis.cancel(); } catch { /* bỏ qua */ }
  }
}

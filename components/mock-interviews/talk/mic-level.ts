// How loudly the person is speaking, for the stage's animation only. The sound
// is measured in the browser and thrown away: nothing is recorded or sent.

const chromium = () => /Chrome|Edg\//.test(navigator.userAgent);

/**
 * Starts measuring and returns a function to stop. `read` gives 0 to 1. Only
 * once the microphone is already allowed, so it never adds a second question,
 * and only in Chrome and Edge: in Safari a second use of the mic can cut off
 * speech to text, which matters far more than the animation.
 */
export function micMeter(): { read: () => number; stop: () => void; live: () => boolean } {
  let stopped = false;
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let data: Float32Array<ArrayBuffer> | null = null;

  void (async () => {
    try {
      if (!chromium() || !navigator.mediaDevices?.getUserMedia) return;
      const p = await navigator.permissions.query({ name: "microphone" as PermissionName });
      if (p.state !== "granted" || stopped) return;
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      if (stopped) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      ctx = new AudioContext();
      void ctx.resume().catch(() => {});
      const a = ctx.createAnalyser();
      a.fftSize = 512;
      ctx.createMediaStreamSource(s).connect(a);
      data = new Float32Array(a.fftSize);
      analyser = a;
    } catch {
      /* no meter: the animation follows the words instead */
    }
  })();

  return {
    live: () => analyser !== null,
    read: () => {
      if (!analyser || !data) return 0;
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (const v of data) sum += v * v;
      // Normal speech is roughly 0.02 to 0.15 here; below that is the room.
      return Math.min(1, Math.max(0, (Math.sqrt(sum / data.length) - 0.01) * 9));
    },
    stop: () => {
      stopped = true;
      analyser = null;
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => {});
    },
  };
}

// Draws the interviewer's presence: a soft, living orb with waves running
// through it, sized and colored by who's speaking and how loudly. Plain canvas,
// no library. Our own shape in the brand's blues and violets.

export type Mood = "speaking" | "listening" | "sending" | "thinking" | "off";
export type StageTheme = "light" | "dark";

type RGB = [number, number, number];
/** core, three lights moving inside it, and the glow around it. */
type Palette = [RGB, RGB, RGB, RGB, RGB];

const COLORS: Record<StageTheme, Record<Mood, Palette>> = {
  light: {
    speaking: [[79, 70, 229], [139, 92, 246], [56, 189, 248], [165, 180, 252], [99, 102, 241]],
    listening: [[13, 148, 136], [6, 182, 212], [52, 211, 153], [153, 246, 228], [20, 184, 166]],
    sending: [[67, 56, 202], [99, 102, 241], [56, 189, 248], [165, 180, 252], [99, 102, 241]],
    thinking: [[109, 93, 222], [167, 139, 250], [125, 180, 252], [221, 214, 254], [139, 124, 246]],
    off: [[148, 163, 184], [186, 198, 214], [203, 213, 225], [226, 232, 240], [148, 163, 184]],
  },
  dark: {
    speaking: [[67, 56, 202], [139, 92, 246], [56, 189, 248], [199, 210, 254], [129, 140, 248]],
    listening: [[15, 118, 110], [34, 211, 238], [52, 211, 153], [204, 251, 241], [45, 212, 191]],
    sending: [[67, 56, 202], [129, 140, 248], [56, 189, 248], [199, 210, 254], [129, 140, 248]],
    thinking: [[76, 63, 190], [139, 124, 246], [96, 165, 250], [221, 214, 254], [139, 124, 246]],
    off: [[71, 85, 105], [100, 116, 139], [148, 163, 184], [203, 213, 225], [100, 116, 139]],
  },
};

const css = (c: RGB, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const TAU = Math.PI * 2;

export interface OrbState {
  t: number;
  level: number;
  colors: Palette;
  ring: number;
}

export function newOrb(theme: StageTheme, mood: Mood): OrbState {
  return { t: 0, level: 0, colors: COLORS[theme][mood].map((c) => [...c]) as Palette, ring: 0 };
}

/** Moves the orb on by `dt` seconds toward the mood, level (0 to 1) and countdown (0 to 1, or 0 for none). */
export function stepOrb(o: OrbState, dt: number, theme: StageTheme, mood: Mood, level: number, ring: number) {
  o.t += dt * (mood === "off" ? 0.25 : mood === "thinking" ? 0.8 : 1);
  // Quick to rise, slower to fall, the way a voice looks.
  o.level += (level - o.level) * Math.min(1, dt * (level > o.level ? 16 : 6));
  const to = COLORS[theme][mood];
  const k = Math.min(1, dt * 4);
  o.colors.forEach((c, i) => c.forEach((v, j) => (c[j] = v + (to[i][j] - v) * k)));
  o.ring = ring === 0 ? 0 : o.ring + (ring - o.ring) * Math.min(1, dt * 5);
}

function blob(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, wobble: number, t: number) {
  x.beginPath();
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * TAU;
    const k = r + wobble * (Math.sin(a * 3 + t) + 0.6 * Math.sin(a * 5 - t * 1.3) + 0.5 * Math.sin(a * 2 + t * 0.7));
    const px = cx + Math.cos(a) * k;
    const py = cy + Math.sin(a) * k;
    if (i) x.lineTo(px, py);
    else x.moveTo(px, py);
  }
  x.closePath();
}

/** `top` and `bottom` are the space the header and the caption take: the orb sits between them, the glow runs under both. */
export function drawOrb(x: CanvasRenderingContext2D, w: number, full: number, top: number, bottom: number, o: OrbState, theme: StageTheme) {
  const h = Math.max(60, full - top - bottom);
  const { t, level: lv, colors } = o;
  const [core, a, b, c, glow] = colors;
  const cx = w / 2;
  const cy = top + h / 2;
  const base = Math.min(h * 0.32, w * 0.2);
  const R = base * (1 + lv * 0.2 + Math.sin(t * 1.4) * 0.015);
  x.clearRect(0, 0, w, full);

  // The glow, breathing with the voice.
  const reach = R * (2.1 + lv * 0.9);
  const g = x.createRadialGradient(cx, cy, R * 0.5, cx, cy, reach);
  g.addColorStop(0, css(glow, (theme === "light" ? 0.34 : 0.5) + lv * 0.25));
  g.addColorStop(0.5, css(glow, 0.12 + lv * 0.1));
  g.addColorStop(1, css(glow, 0));
  x.fillStyle = g;
  x.fillRect(0, 0, w, full);

  // Waves across the whole stage, tallest at the orb and gone at the edges.
  const span = Math.min(w * 0.48, base * 5.2);
  const waves: [RGB, number, number, number][] = [[a, 2.1, 1.7, 0.26], [b, 2.9, -2.2, 0.3], [core, 1.6, 2.6, 0.2], [c, 3.6, -1.4, 0.32]];
  for (const [color, freq, speed, alpha] of waves) {
    const amp = h * 0.04 * 0.35 + h * 0.3 * lv * (0.55 + 0.45 * Math.sin(t * speed * 0.7 + freq));
    x.beginPath();
    for (const side of [1, -1]) {
      for (let i = 0; i <= 60; i++) {
        const u = side === 1 ? i / 30 - 1 : 1 - i / 30;
        const fall = Math.pow(1 - u * u, 2.4);
        const y = cy + side * amp * fall * (0.6 + 0.4 * Math.sin(u * freq * 4 + t * speed * 2.4));
        const px = cx + u * span;
        if (side === 1 && i === 0) x.moveTo(px, y);
        else x.lineTo(px, y);
      }
    }
    x.closePath();
    const wg = x.createLinearGradient(cx - span, 0, cx + span, 0);
    wg.addColorStop(0, css(color, 0));
    wg.addColorStop(0.5, css(color, alpha + lv * 0.25));
    wg.addColorStop(1, css(color, 0));
    x.fillStyle = wg;
    x.fill();
  }

  // Ripples leaving the orb.
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.35 + i / 3) % 1;
    blob(x, cx, cy, R * (1.08 + p * (0.35 + lv * 0.8)), R * 0.02 * (1 + lv * 2), t + i);
    x.strokeStyle = css(glow, (1 - p) * (0.1 + lv * 0.4));
    x.lineWidth = 1.5;
    x.stroke();
  }

  // The orb itself.
  x.save();
  blob(x, cx, cy, R, R * (0.018 + lv * 0.05), t * 1.6);
  x.clip();
  const body = x.createRadialGradient(cx - R * 0.35, cy - R * 0.45, R * 0.1, cx, cy, R * 1.25);
  body.addColorStop(0, css(c, 1));
  body.addColorStop(0.45, css(a, 1));
  body.addColorStop(1, css(core, 1));
  x.fillStyle = body;
  x.fillRect(cx - R * 1.4, cy - R * 1.4, R * 2.8, R * 2.8);
  const lights: [RGB, number, number, number][] = [[b, 0.9, 1.3, 0.95], [a, -1.1, 0.8, 0.85], [core, 0.7, -1.2, 0.8], [c, -0.8, -0.9, 0.6]];
  for (const [color, sx, sy, size] of lights) {
    const px = cx + Math.cos(t * sx + size * 5) * R * (0.5 + lv * 0.18);
    const py = cy + Math.sin(t * sy + size * 3) * R * (0.5 + lv * 0.18);
    const lg = x.createRadialGradient(px, py, 0, px, py, R * size);
    lg.addColorStop(0, css(color, 0.85));
    lg.addColorStop(1, css(color, 0));
    x.fillStyle = lg;
    x.fillRect(cx - R * 1.4, cy - R * 1.4, R * 2.8, R * 2.8);
  }
  // A band of light that rides the voice.
  x.beginPath();
  for (let i = 0; i <= 40; i++) {
    const u = i / 20 - 1;
    const y = cy + Math.sin(u * 3.4 + t * 3.2) * R * (0.05 + lv * 0.34) * (1 - u * u);
    if (i) x.lineTo(cx + u * R * 1.1, y);
    else x.moveTo(cx + u * R * 1.1, y);
  }
  x.strokeStyle = `rgba(255,255,255,${0.28 + lv * 0.5})`;
  x.lineWidth = R * (0.05 + lv * 0.05);
  x.lineCap = "round";
  x.stroke();
  // Glass: light from above, a touch of shade below.
  const shine = x.createRadialGradient(cx - R * 0.3, cy - R * 0.55, 0, cx - R * 0.3, cy - R * 0.55, R * 0.95);
  shine.addColorStop(0, "rgba(255,255,255,0.62)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = shine;
  x.fillRect(cx - R * 1.4, cy - R * 1.4, R * 2.8, R * 2.8);
  x.restore();

  // The countdown closes around it.
  if (o.ring > 0.005) {
    const rr = base * 1.48;
    x.lineWidth = 5;
    x.lineCap = "round";
    x.strokeStyle = css(core, 0.14);
    x.beginPath();
    x.arc(cx, cy, rr, 0, TAU);
    x.stroke();
    x.strokeStyle = css(core, 0.95);
    x.beginPath();
    x.arc(cx, cy, rr, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, o.ring));
    x.stroke();
  }
}

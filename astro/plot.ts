// Plot helpers for BarPlot, LinePlot, and charts of your own: scales, ticks, number formats,
// the per-slot styles (color, texture, dash, marker), label markup, and label spreading.
// Everything here runs at build time; the plots it draws are static SVG.

/** A scale maps a data value to a position. `domain` and `range` are kept for axes. */
export interface Scale {
  (value: number): number;
  domain: [number, number];
  range: [number, number];
  kind: "linear" | "log";
}

/** Linear scale from `domain` to `range`. A domain of one value (a single point) maps to the middle of the range. */
export function linear(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  const f = (d1 === d0 ? () => (r0 + r1) / 2 : (v: number) => r0 + (v - d0) * k) as Scale;
  return Object.assign(f, { domain, range, kind: "linear" as const });
}

/** Base 10 log scale from `domain` (both ends above 0) to `range`. */
export function log(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain;
  if (d0 <= 0 || d1 <= 0) throw new Error("log scale needs a domain above 0");
  const [l0, l1] = [Math.log10(d0), Math.log10(d1)];
  const [r0, r1] = range;
  const f = (l1 === l0 ? () => (r0 + r1) / 2 : (v: number) => r0 + (Math.log10(v) - l0) * ((r1 - r0) / (l1 - l0))) as Scale;
  return Object.assign(f, { domain, range, kind: "log" as const });
}

/** Evenly spaced bands for categories: `start(i)`, `center(i)`, and the band's `width`. */
export function band(count: number, range: [number, number], padding = 0.28) {
  const [r0, r1] = range;
  const step = (r1 - r0) / Math.max(count, 1);
  const width = step * (1 - padding);
  return {
    step,
    width,
    start: (i: number) => r0 + i * step + (step - width) / 2,
    center: (i: number) => r0 + i * step + step / 2,
  };
}

/** About `count` round tick values covering min to max (1, 2, 2.5 or 5 times a power of ten). */
export function ticks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (max === min) return [min];
  const raw = (max - min) / Math.max(count, 1);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
  const out: number[] = [];
  // The cap keeps a span too small for the numbers' precision (1e16 to 1e16 + 4) from looping for good.
  for (let i = 0, v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-9 && i < 200 && v + step !== v; i++, v += step) out.push(+v.toFixed(10));
  return out;
}

/** The domain's end rounded up to the next tick, so the top gridline closes the plot. */
export function niceMax(max: number, count = 5): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const t = ticks(0, max, count);
  const last = t.at(-1) ?? max;
  return last >= max ? last : last + (t[1] - t[0]);
}

/** Powers of ten from min to max, for a log axis. */
export function logTicks(min: number, max: number): number[] {
  const out: number[] = [];
  for (let e = Math.ceil(Math.log10(min) - 1e-9); e <= Math.floor(Math.log10(max) + 1e-9); e++) out.push(10 ** e);
  return out;
}

/** A number as a short label: up to `digits` decimals, trailing zeros dropped. */
export function format(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "";
  return String(+value.toFixed(digits));
}

/** A power of ten as 10 with a superscript exponent, in label markup ("10^{-4}"); 1 and 10 stay plain. */
export function formatPower(value: number): string {
  const e = Math.round(Math.log10(value));
  if (e === 0) return "1";
  if (e === 1) return "10";
  return `10^{${e}}`;
}

// ---------------------------------------------------------------- slot styles

/** The eight series slots, in the fixed order of the --ply-viz-* tokens. */
export const SLOTS = 8;
/** One texture per slot, drawn in the ground color over the slot's fill. */
export const TEXTURES = ["stripes", "dots", "stripes-back", "cross", "rows", "columns", "grid", "checks"] as const;
/** One dash pattern per slot for lines; slot 1 is solid. */
export const DASHES = ["", "7 4", "9 3 2 3", "1 4", "13 4", "7 3 2 3 2 3", "4 3", "11 3 3 3"] as const;
/** One marker shape per slot. */
export const MARKERS = ["circle", "square", "triangle", "diamond", "triangle-down", "pentagon", "hexagon", "cross"] as const;

export type Texture = (typeof TEXTURES)[number];
export type Marker = (typeof MARKERS)[number];

/** The slot for series `index` (0-based) unless one is given. Slots never cycle past the eighth. */
export function slotOf(slot: number | undefined, index: number): number {
  const s = slot ?? index + 1;
  if (!Number.isInteger(s) || s < 1 || s > SLOTS) throw new Error(`chart slot ${s} is outside 1 to ${SLOTS}`);
  return s;
}

/** Everything a mark in slot `s` uses: its color token, texture, dash, marker, and linecap. */
export function styleOf(slot: number) {
  const i = slot - 1;
  return {
    slot,
    color: `var(--ply-viz-${slot})`,
    texture: TEXTURES[i],
    dash: DASHES[i],
    // A dotted dash reads as dots only with round caps.
    cap: DASHES[i] === "1 4" ? "round" : "butt",
    marker: MARKERS[i],
  };
}

/** SVG path data for a marker of radius `r` centered on (cx, cy). Shapes are scaled to look the same size. */
export function markerPath(marker: Marker, cx: number, cy: number, r: number): string {
  const poly = (n: number, rot: number, k = 1) =>
    Array.from({ length: n }, (_, i) => {
      const a = rot + (i * 2 * Math.PI) / n;
      return `${(cx + k * r * Math.cos(a)).toFixed(2)},${(cy + k * r * Math.sin(a)).toFixed(2)}`;
    }).join(" L");
  const up = -Math.PI / 2;
  switch (marker) {
    case "circle":
      return `M${cx - r},${cy} a${r},${r} 0 1,0 ${2 * r},0 a${r},${r} 0 1,0 ${-2 * r},0 Z`;
    case "square": {
      const s = r * 0.9;
      return `M${cx - s},${cy - s} h${2 * s} v${2 * s} h${-2 * s} Z`;
    }
    case "triangle":
      return `M${poly(3, up, 1.25)} Z`;
    case "triangle-down":
      return `M${poly(3, -up, 1.25)} Z`;
    case "diamond":
      return `M${poly(4, up, 1.2)} Z`;
    case "pentagon":
      return `M${poly(5, up, 1.1)} Z`;
    case "hexagon":
      return `M${poly(6, 0, 1.08)} Z`;
    case "cross": {
      const a = r * 1.1, b = r * 0.38;
      return `M${cx - b},${cy - a} h${2 * b} v${a - b} h${a - b} v${2 * b} h${b - a} v${a - b} h${-2 * b} v${b - a} h${b - a} v${-2 * b} h${a - b} Z`;
    }
  }
}

/** Move 1-D label positions apart so neighbors are at least `gap` apart, each group centered on its members. */
export function spread(positions: number[], gap: number): number[] {
  const order = positions.map((_, i) => i).sort((a, b) => positions[a] - positions[b]);
  const groups: { members: number[]; first: number }[] = [];
  for (const idx of order) {
    groups.push({ members: [idx], first: positions[idx] });
    while (groups.length > 1) {
      const prev = groups[groups.length - 2], cur = groups[groups.length - 1];
      if (cur.first - (prev.first + gap * (prev.members.length - 1)) >= gap) break;
      const members = [...prev.members, ...cur.members];
      const mean = members.reduce((s, i) => s + positions[i], 0) / members.length;
      groups.splice(-2, 2, { members, first: mean - (gap * (members.length - 1)) / 2 });
    }
  }
  const out = new Array<number>(positions.length);
  for (const g of groups) g.members.forEach((idx, k) => (out[idx] = g.first + k * gap));
  return out;
}

// ---------------------------------------------------------------- label markup

/** A run of label text, raised or lowered. */
export interface Segment {
  text: string;
  shift?: "sup" | "sub";
}

const GREEK: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ",
  eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ",
  nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ",
  upsilon: "υ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
};

/**
 * Parse label markup into lines of segments. The markup is small on purpose:
 * `x^{-1}` or `x^2` raises, `L_{blend}` or `t_c` lowers, `\mu` and the other Greek names give the
 * letter, `\\` is a backslash, and a newline starts a new line.
 */
export function parseLabel(src: string): Segment[][] {
  const lines: Segment[][] = [];
  for (const line of String(src).split("\n")) {
    const segs: Segment[] = [];
    let buf = "";
    const push = (text: string, shift?: Segment["shift"]) => {
      if (!text) return;
      const last = segs.at(-1);
      if (last && last.shift === shift) last.text += text;
      else segs.push(shift ? { text, shift } : { text });
    };
    const greek = (s: string) => s.replace(/\\([A-Za-z]+)/g, (m, name) => GREEK[name] ?? m).replace(/\\\\/g, "\\");
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if ((c === "^" || c === "_") && i + 1 < line.length) {
        push(greek(buf));
        buf = "";
        let body: string;
        if (line[i + 1] === "{") {
          const end = line.indexOf("}", i + 2);
          body = end < 0 ? line.slice(i + 2) : line.slice(i + 2, end);
          i = end < 0 ? line.length : end;
        } else if (line[i + 1] === "\\") {
          const m = line.slice(i + 1).match(/^\\[A-Za-z]+/);
          body = m ? m[0] : "\\";
          i += body.length;
        } else {
          body = line[i + 1];
          i += 1;
        }
        push(greek(body), c === "^" ? "sup" : "sub");
      } else buf += c;
    }
    push(greek(buf));
    lines.push(segs);
  }
  return lines;
}

/** Label markup as plain text, for titles and the accessible name: raised text after "^", lowered text after a space. */
export function plainLabel(src: string): string {
  return parseLabel(src)
    .map((segs) => segs.map((s) => (s.shift === "sup" ? `^${s.text}` : s.shift === "sub" ? ` ${s.text}` : s.text)).join(""))
    .join(" ");
}

/** Rough width of a label at `size` px in Libre Franklin, for margins. */
export function textWidth(src: string, size = 13): number {
  const lines = parseLabel(src);
  const w = (segs: Segment[]) => segs.reduce((n, s) => n + s.text.length * (s.shift ? 0.72 : 1), 0);
  return Math.max(0, ...lines.map(w)) * size * 0.6;
}

let counter = 0;
/** A fresh id prefix for a plot's patterns, unique within a build. */
export function plotId(prefix = "ply-plot"): string {
  counter += 1;
  return `${prefix}-${counter}`;
}

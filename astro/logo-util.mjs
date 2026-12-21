// Helpers for Logo.astro: name lookup with close matches, and the per-copy changes to a logo's markup.
// Pure functions, no file access; Logo.astro supplies the file list and the text.

// Short names people reach for, mapped to the file names in astro/logos/.
export const ALIASES = { cpp: "cplusplus", "c++": "cplusplus", js: "javascript", ts: "typescript", tex: "latex", sklearn: "scikitlearn", "c#": "csharp", aws: "amazonwebservices", gcp: "googlecloud", k8s: "kubernetes" };

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

export function closeMatches(name, names, limit = 6) {
  return names
    .map((n) => ({ n, score: n.includes(name) || name.includes(n) ? 0 : distance(n, name) }))
    .filter((x) => x.score <= 3)
    .sort((a, b) => a.score - b.score || a.n.localeCompare(b.n))
    .slice(0, limit)
    .map((x) => x.n);
}

// Which file holds a logo: the asked-for variant, else the full-color one, else plain.
// `files` is the set of file stems in astro/logos/ (python, pandas-plain, ...).
export function pickFile(rawName, variant, files) {
  const name = ALIASES[rawName] ?? rawName;
  const stems = [...files];
  const wanted = variant && variant !== "original" ? [`${name}-${variant}`] : [name, `${name}-plain`];
  const hit = wanted.find((w) => files.has(w));
  if (hit) return hit;
  const bases = [...new Set(stems.map((s) => s.replace(/-plain$/, "")))].sort();
  if (!bases.includes(name)) {
    const close = closeMatches(name, bases);
    throw new Error(`Logo: no logo named "${rawName}".` + (close.length ? ` Close matches: ${close.join(", ")}.` : "") + ` Names: ${bases.join(", ")}. To add one, put an optimized SVG in astro/logos/.`);
  }
  throw new Error(`Logo: "${name}" has no "${variant}" variant. Files: ${stems.filter((s) => s === name || s.startsWith(name + "-")).join(", ")}.`);
}

const luma = (hex) => {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// The viewBox and inner markup of one copy of a logo, with its ids made unique by `prefix`.
// A mark with no fill of its own, or with one dark color only, follows the text color, so a
// black mark such as LaTeX turns white on a dark page. Marks with several colors are untouched.
export function prepare(svg, prefix) {
  const m = svg.trim().match(/^<svg\b([^>]*)>([\s\S]*)<\/svg>$/);
  if (!m) throw new Error("Logo: a file in astro/logos/ is not a plain SVG.");
  const viewBox = (m[1].match(/viewBox="([^"]+)"/) ?? [])[1] ?? "0 0 128 128";
  let body = m[2];
  // A gradient fill (url(#...)) counts as a color, so a gradient mark is never recolored.
  const fills = new Set([...body.matchAll(/\bfill="(#[0-9a-fA-F]{3,6}|url\([^)]+\)|[a-zA-Z]+)"/g)].map((x) => x[1].toLowerCase()).filter((f) => f !== "none"));
  const mono = fills.size === 0 || (fills.size === 1 && /^#/.test([...fills][0]) && luma([...fills][0]) < 60);
  if (mono) body = body.replace(/\bfill="#[0-9a-fA-F]{3,6}"/g, 'fill="currentColor"');
  if (/\bid="/.test(body)) {
    body = body
      .replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}${id}"`)
      .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${prefix}${id})`)
      .replace(/\b(xlink:)?href="#([^"]+)"/g, (_, x, id) => `${x ?? ""}href="#${prefix}${id}"`);
  }
  return { viewBox, body, mono };
}

// A Satteri hast plugin: in a Markdown or MDX body, ==word== becomes
// <span class="ply-accent">word</span>, the same markup as the Accent component.
//   import { accentMarks } from "@dario-loi/polytope/astro/accent-marks.mjs";
//   // astro.config.mjs: add accentMarks() to hastPlugins, as your Astro 7 setup registers them
// Rules: the delimiters must sit inside one run of text (a span cannot cross emphasis, a link,
// or other markup); the text between them must not start or end with a space; ==== is left alone;
// several spans in one paragraph all work. Text inside code, pre, kbd, samp, script, style, and
// KaTeX output is never touched, so inline code shows == literally. A backslash does not escape
// the marks (the parser has already turned \= into =), so put literal == in a code span.
// No options. The span carries the class "ply-accent".
const SKIP = new Set(["code", "pre", "kbd", "samp", "script", "style", "math", "svg", "textarea"]);
const PATTERN = /==(?=\S)([^=]*?\S)==/g;

function skipped(el) {
  const cls = el.properties?.className;
  const list = Array.isArray(cls) ? cls : typeof cls === "string" ? cls.split(/\s+/) : [];
  return SKIP.has(el.tagName) || list.some((c) => c === "katex" || c === "katex-display");
}

export function accentMarks() {
  return () => ({
    name: "ply-accent-marks",
    text(node, v) {
      const value = node.value;
      if (!value.includes("==")) return;
      for (let p = v.parent(node); p && p.type === "element"; p = v.parent(p)) {
        if (skipped(p)) return;
      }
      PATTERN.lastIndex = 0;
      const parts = [];
      let last = 0;
      for (const m of value.matchAll(PATTERN)) {
        if (m.index > last) parts.push({ type: "text", value: value.slice(last, m.index) });
        parts.push({ type: "element", tagName: "span", properties: { className: ["ply-accent"] }, children: [{ type: "text", value: m[1] }] });
        last = m.index + m[0].length;
      }
      if (parts.length === 0) return;
      if (last < value.length) parts.push({ type: "text", value: value.slice(last) });
      v.replaceNode(node, parts);
    },
  });
}

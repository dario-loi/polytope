// A Satteri hast plugin (Astro 7's Markdown and MDX pipelines): inline code that ends in a
// language tag is highlighted with Shiki at build time, the rehype-pretty-code way.
//   `std::vector<float>{:cpp}`  becomes  <code class="ply-code-inline" data-lang="cpp">...tokens...</code>
// Inline code without a tag is left alone, and so is code inside a fenced block. A tag naming
// a language Shiki does not know leaves the code exactly as written, tag included, and warns
// once per language at build time. Nothing ships to the browser: the output is spans.
//
// Token colors are CSS variables (--ply-code-token-*), set in polytope.css for the light and
// dark page themes, so inline code follows the theme switch and keeps the inline code box.
//   import { inlineCode } from "@dario-loi/polytope/astro/inline-code.mjs";
//   // astro.config.mjs: satteri({ hastPlugins: [inlineCode()] })
// Options:
//   langs    extra grammars: { name: grammar | () => Promise<grammar> }, for a language Shiki
//            does not bundle (every language Shiki bundles is available without this)
//   aliases  extra tag names: { cu: "cpp" }
// Needs shiki (Astro brings it). It tokenizes with Shiki's Oniguruma engine, which matches the
// code blocks exactly. Grammars load on first use, so a site pays only for the
// languages it writes.
import { createHighlighterCore } from "shiki/core";
import { createOnigurumaEngine } from "shiki/engine/oniguruma";
import { bundledLanguages } from "shiki/langs";

const TAG = /^([\s\S]*\S)\{:([A-Za-z0-9_+#.-]+)\}$/;

// The same scopes as dist/code-theme.json (the code panel theme), but each color is a CSS
// variable, so polytope.css can pick values that read on the page ground in both themes.
const v = (name) => `var(--ply-code-${name})`;
const theme = {
  name: "ply-inline",
  type: "light",
  colors: { "editor.foreground": v("foreground"), "editor.background": "transparent" },
  tokenColors: [
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: v("comment") } },
    { scope: ["keyword", "storage", "storage.type", "keyword.operator.new", "keyword.control"], settings: { foreground: v("keyword") } },
    { scope: ["string", "string.quoted", "markup.inline.raw"], settings: { foreground: v("string") } },
    { scope: ["constant.numeric", "constant.language", "constant.character"], settings: { foreground: v("number") } },
    { scope: ["entity.name.function", "support.function", "meta.function-call"], settings: { foreground: v("function"), fontStyle: "bold" } },
    { scope: ["entity.name.tag", "support.type.property-name", "entity.other.attribute-name"], settings: { foreground: v("tag") } },
    { scope: ["variable", "variable.other", "meta.definition.variable"], settings: { foreground: v("foreground") } },
    { scope: ["entity.name.type", "support.type", "support.class"], settings: { foreground: v("type") } },
    { scope: ["punctuation", "meta.brace"], settings: { foreground: v("punctuation") } },
  ],
};

// One highlighter per process, shared by every file and every plugin instance.
let shared;
const loaded = new Map();
const warned = new Set();

function highlighter() {
  shared ??= createHighlighterCore({
    themes: [theme],
    langs: [],
    engine: createOnigurumaEngine(import("shiki/wasm")),
  });
  return shared;
}

// Resolve once per language: the grammar loaded, or false when the language is unknown.
function load(lang, loaders) {
  if (!loaded.has(lang)) {
    loaded.set(
      lang,
      (async () => {
        const source = loaders[lang] ?? bundledLanguages[lang];
        if (!source) return false;
        const hl = await highlighter();
        await hl.loadLanguage(typeof source === "function" ? source() : source);
        return true;
      })(),
    );
  }
  return loaded.get(lang);
}

export function inlineCode({ langs = {}, aliases = {} } = {}) {
  return () => ({
    name: "ply-inline-code",
    element: {
      filter: ["code"],
      async visit(node, ctx) {
        const parent = ctx.parent(node);
        if (parent && parent.type === "element" && parent.tagName === "pre") return;
        const kids = node.children ?? [];
        if (kids.length === 0 || kids.some((c) => c.type !== "text")) return;
        const match = TAG.exec(ctx.textContent(node));
        if (!match) return;
        const [, code, tag] = match;
        const lang = aliases[tag] ?? tag;
        if (!(await load(lang, langs))) {
          if (!warned.has(tag)) {
            warned.add(tag);
            console.warn(`[ply-inline-code] Unknown language "${tag}": inline code ending in {:${tag}} is left as written.`);
          }
          return;
        }
        const hl = await highlighter();
        const root = hl.codeToHast(code, { lang, theme: "ply-inline", structure: "inline" });
        ctx.replaceNode(node, {
          type: "element",
          tagName: "code",
          properties: { className: ["ply-code-inline"], dataLang: tag },
          children: root.children,
        });
      },
    },
  });
}

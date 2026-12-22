// Every page as Markdown, for agents and language-model tools. After `astro build`, each
// index.html in the output that has no index.md next to it gets one, converted from its <main>.
// A site that writes some index.md files itself (a paper with its BibTeX, say) keeps those.
// Scripts, styles, SVG drawings, buttons, forms, navigation, and anything hidden or marked data-ply-no-md
// are left out; links and images become absolute, using the config's site and base. A page
// without a <main> that names a canonical address (a redirect stub) gets a short "Moved" file.
//
// Serve the files to agents with a rewrite of <page>/ to <page>/index.md when the request's
// Accept header asks for text/markdown (a Cloudflare URL Rewrite Rule does this for free), and
// link each page to its file with <link rel="alternate" type="text/markdown">.
//
// Needs node-html-markdown and node-html-parser (optional peer dependencies).
//
//   import { pageMarkdown } from "@dario-loi/polytope/astro/page-markdown.mjs";
//   integrations: [pageMarkdown({ skip: ["/pagefind/"], index: "/llms.txt" })]
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "node-html-parser";
import { NodeHtmlMarkdown } from "node-html-markdown";

const dropped = "script, style, svg, noscript, template, button, form, dialog, nav, .ply-toc, .ply-pager, [hidden], [aria-hidden=true], [data-ply-no-md], .ply-sr-only, .ply-visually-hidden";

function pages(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) pages(p, out);
    else if (name === "index.html") out.push(p);
  }
  return out;
}

/**
 * @param {object} [options]
 * @param {string[]} [options.skip] Paths (after the base, starting with "/") whose pages get no file.
 * @param {string} [options.index] A path (after the base) to name in each file's footer as the
 *   index of the whole site, such as "/llms.txt".
 * @param {string} [options.drop] Extra CSS selectors to leave out, added to the defaults.
 */
export function pageMarkdown({ skip = [], index, drop } = {}) {
  let site = "http://localhost/";
  let base = "/";
  const remove = drop ? `${dropped}, ${drop}` : dropped;
  const nhm = new NodeHtmlMarkdown({ bulletMarker: "-", emDelimiter: "*", maxConsecutiveNewlines: 2, useInlineLinks: true });
  return {
    name: "polytope-page-markdown",
    hooks: {
      "astro:config:done": ({ config }) => {
        if (config.site) site = config.site;
        base = `${config.base.replace(/\/$/, "")}/`;
      },
      "astro:build:done": ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const at = (path) => new URL(`${base}${path.replace(/^\//, "")}`, site).href;
        const footer = index ? ` (index of the whole site: ${at(index)})` : "";
        let made = 0;
        for (const file of pages(root)) {
          const md = file.replace(/index\.html$/, "index.md");
          const path = `/${relative(root, file).replace(/\\/g, "/").replace(/index\.html$/, "")}`;
          if (existsSync(md) || skip.some((s) => path.startsWith(s))) continue;
          const doc = parse(readFileSync(file, "utf8"));
          const url = at(path);
          const main = doc.querySelector("main");
          if (!main) {
            // An old address that only redirects: say where the page went, so an agent asking
            // for Markdown here gets an answer rather than a 404.
            const to = doc.querySelector('link[rel="canonical"]')?.getAttribute("href");
            if (to) {
              writeFileSync(md, `# Moved\n\nThis page moved to ${new URL(to, url).href}\n`);
              made++;
            }
            continue;
          }
          for (const el of main.querySelectorAll(remove)) el.remove();
          // Inline pieces set side by side by CSS (a date and a license, a row of links) would run
          // together as text; a space after each keeps them apart. Code is left as it is.
          for (const el of main.querySelectorAll("span, a, time, small, abbr, data")) if (!el.closest("pre, code")) el.insertAdjacentHTML("afterend", " ");
          for (const a of main.querySelectorAll("a[href]")) a.setAttribute("href", new URL(a.getAttribute("href"), url).href);
          for (const img of main.querySelectorAll("img[src]")) img.setAttribute("src", new URL(img.getAttribute("src"), url).href);
          const title = doc.querySelector("title")?.text.trim() ?? path;
          // Outside code fences: drop the spaces added above where they land before punctuation
          // or at a line's end (two spaces, a Markdown line break, stay).
          const body = nhm
            .translate(main.innerHTML)
            .split(/(^```[\s\S]*?^```$)/m)
            .map((part, i) => (i % 2 ? part : part.replace(/ +([,.;:)])/g, "$1").replace(/([^ ]) \n/g, "$1\n").replace(/([^ ]) $/gm, "$1")))
            .join("")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
          const head = body.startsWith("# ") ? "" : `# ${title}\n\n`;
          writeFileSync(md, `${head}${body}\n\n---\n\nPage: ${url}\nFrom ${at("/")}${footer}.\n`);
          made++;
        }
        logger.info(`${made} pages converted to Markdown`);
      },
    },
  };
}

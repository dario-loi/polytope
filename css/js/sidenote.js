// Sidenotes on narrow layouts. A note is written inside its sentence, and where the page has a
// margin (see components/writing.css) it floats out there. Where it has none, a block in the
// middle of the sentence would split it in two, so each note moves to just after the block that
// holds its reference and takes the class ply-sidenote--below. When the page widens again the
// note goes back to where it was written, and the margin takes it. Without script the note stays
// where it was written, and the sentence is split, but nothing is hidden.
//   <script type="module" src=".../js/sidenote.js"></script>  (also part of js/all.js; Sidenote loads it)
//
// The block a note moves after is the nearest child of .ply-prose that holds it, so a note in a
// list item, a quote, or a table cell comes after the whole list, quote, or table. Outside
// .ply-prose it is the nearest paragraph, or else the note's own parent. Several notes from one
// block stay together, in the order they were written. The note keeps role="note" and its
// number; the reference mark before it is not changed, and the note is read after the block, in
// order, so nothing is read twice.
//
// "Narrow" is the same test the CSS makes: the nearest ply-main container is under 60rem wide,
// or, with no such container, the window is under 90rem.

const NOTE = ".ply-sidenote";
const BELOW = "ply-sidenote--below";
const homes = new WeakMap(); // note -> comment marking where it was written
const modes = new Map(); // container (or null) -> "narrow" | "wide"

function containerOf(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (getComputedStyle(p).containerName.split(/\s+/).includes("ply-main")) return p;
  }
  return null;
}

function anchorOf(note) {
  return note.closest(".ply-prose > *") || note.closest("p") || note.parentElement;
}

function toBelow(notes) {
  const last = new Map(); // block -> last note placed after it
  for (const note of notes) {
    if (note.classList.contains(BELOW)) continue;
    const anchor = anchorOf(note);
    if (!anchor || anchor === note) continue;
    const home = document.createComment("ply-sidenote");
    homes.set(note, home);
    note.replaceWith(home);
    (last.get(anchor) || anchor).after(note);
    last.set(anchor, note);
    note.classList.add(BELOW);
  }
}

function toInline(notes) {
  for (const note of notes) {
    if (!note.classList.contains(BELOW)) continue;
    note.classList.remove(BELOW);
    const home = homes.get(note);
    if (home?.isConnected) home.replaceWith(note);
    homes.delete(note);
  }
}

function apply(container, narrow) {
  const mode = narrow ? "narrow" : "wide";
  if (modes.get(container) === mode) return;
  modes.set(container, mode);
  // Notes now below a block are in the container still, so one query finds both kinds.
  const notes = [...(container || document).querySelectorAll(NOTE)].filter((n) => containerOf(n) === container);
  (narrow ? toBelow : toInline)(notes);
}

function start() {
  const groups = new Map();
  for (const note of document.querySelectorAll(NOTE)) {
    const c = containerOf(note);
    if (!groups.has(c)) groups.set(c, true);
  }
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  for (const c of groups.keys()) {
    if (c) {
      // Container queries measure the content box, and so does this.
      new ResizeObserver(([entry]) => apply(c, entry.contentBoxSize[0].inlineSize < 60 * rem)).observe(c);
    } else {
      // Media queries count rem as the browser's default size, 16px.
      const wide = matchMedia("(min-width: 90rem)");
      apply(null, !wide.matches);
      wide.addEventListener("change", () => apply(null, !wide.matches));
    }
  }
}

if (typeof ResizeObserver !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}

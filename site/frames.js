// Draws a device out of plain characters and puts a screenshot, or text, inside.
// The meadow on the index (art/meadow.js) and the tiles use the same drawing and the same character size.
// A character is 0.6em wide and a line 1.2em high. A larger device has more columns and rows, never bigger letters.
const rep = (s, n) => s.repeat(Math.max(0, n));
const mid = (s, n, f = " ") => { const l = Math.floor((n - s.length) / 2); return rep(f, l) + s + rep(f, n - s.length - l); };
const edge = (l, c, r) => " " + l + rep("-", c) + r + " ";
// Each device: c and r are the columns and rows of its screen at the smallest size,
// top and bot are the lines above and below the screen. A line is c + 4 characters wide.
const FRAMES = {
  iphone: { c: 24, r: 26,
    top: c => [edge(".", c, "."), "/ " + mid("'--'", c) + " \\"],
    bot: c => ["\\ " + mid("----", c) + " /", edge("'", c, "'")] },
  ipad: { c: 44, r: 30,
    top: c => [edge(".", c, "."), "| " + mid(".", c) + " |"],
    bot: c => ["| " + rep(" ", c) + " |", edge("'", c, "'")] },
  mac: { c: 64, r: 20,
    top: c => [edge(".", c, ".")],
    bot: c => [edge("'", c, "'"), "/ " + mid("'----'", c) + " \\", "'" + rep("-", c + 2) + "'"] },
  web: { c: 64, r: 20,
    top: (c, u) => [edge(".", c, "."), "| " + ("<  >   ( " + u + " )").slice(0, c).padEnd(c) + " |", "| " + rep("-", c) + " |"],
    bot: c => [edge("'", c, "'")] },
  code: { c: 64, r: 20,
    top: c => [edge(".", c, "."), "| " + ("o o o" + rep(" ", c - 7) + ">_").slice(-c).padStart(c) + " |"],
    bot: c => [edge("'", c, "'")] },
};
// The lines of one device for a screen of c columns and r rows, and where the screen sits in them.
function deviceLines(kind, c, r, host = "") {
  const f = FRAMES[kind], top = f.top(c, host), bot = f.bot(c);
  const body = Array.from({ length: r }, () => "| " + rep(" ", c) + " |");
  return { lines: [...top, ...body, ...bot], left: 2, top: top.length, cols: c + 4, rows: top.length + r + bot.length };
}
// Picks columns and rows for the devices of one project, so that together they fill the space given in characters.
// The devices stand side by side, `gap` columns apart, and each keeps the shape of its screen.
function fitDevices(screens, cols, rows, gap = 3, most = 2.4) {
  const base = screens.map(s => { const f = FRAMES[s.kind]; return { kind: s.kind, c: f.c, r: s.r || f.r, extra: f.top(8, "").length + f.bot(8).length }; });
  const room = cols - gap * (base.length - 1) - 4 * base.length;
  let k = Math.min(most, room / base.reduce((a, b) => a + b.c, 0), ...base.map(b => (rows - b.extra) / b.r));
  k = Math.max(0.3, k);
  return base.map(b => ({ kind: b.kind, c: Math.max(8, Math.floor(b.c * k)), r: Math.max(4, Math.round(b.r * k)) }));
}
const hostOf = url => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

const still_ = matchMedia("(prefers-reduced-motion: reduce)").matches;
// The screen of a device. The still is there at once. The clip is laid over it once it plays.
// The clip's first frame is the still, so the change cannot be seen.
function glassFor({ img, video, desk }, alt) {
  const glass = document.createElement("div");
  glass.className = "glass";
  const i = new Image(); i.decoding = "async"; i.alt = alt; i.src = img; glass.append(i);
  glass.play = () => {
    if (still_ || !video || desk && !matchMedia("(hover: hover) and (min-width: 861px)").matches) return;
    let v = glass.querySelector("video");
    if (!v) { v = document.createElement("video"); Object.assign(v, { muted: true, loop: true, playsInline: true, preload: "auto", src: video }); v.setAttribute("aria-hidden", "true"); v.addEventListener("playing", () => v.classList.add("on"), { once: true }); glass.append(v); }
    v.play().catch(() => {});
  };
  glass.pause = () => { const v = glass.querySelector("video"); if (v) v.pause(); };
  return glass;
}
// A device as an element, for the tiles. size(c, r) redraws it for a screen of that many columns and rows.
function frame(screen, url, alt) {
  const el = document.createElement("div"), pre = document.createElement("pre"), glass = glassFor(screen, alt);
  el.className = "frame " + screen.kind; el.screen = screen;
  glass.querySelector("img").loading = "lazy";
  pre.setAttribute("aria-hidden", "true");
  el.size = (c, r) => {
    const d = deviceLines(screen.kind, c, r, hostOf(url));
    el.style.setProperty("--cols", d.cols); el.style.setProperty("--rows", d.rows);
    pre.textContent = d.lines.join("\n");
    glass.style.cssText = `left:${d.left}ch;top:${d.top * 1.2}em;width:${c}ch;height:${r * 1.2}em`;
  };
  el.play = glass.play; el.pause = glass.pause;
  el.append(pre, glass);
  el.size(FRAMES[screen.kind].c, screen.r || FRAMES[screen.kind].r);
  return el;
}
const kindOf = w => w.on.find(k => k !== "code") || "code";
const framesFor = w => w.screens.map(s => frame(s, w.url, `${w.name} on ${KINDS[s.kind]}`));
// Sizes the frames in a tile. The letters keep the meadow's size, 10 px on a computer and 8 px on a phone,
// and the devices take as many columns and rows as fit with some air.
function fit(pic) {
  const fs = [...pic.querySelectorAll(".frame")], px = pic.clientWidth < 420 ? 8 : 10, gap = 3;
  if (!fs.length || !pic.clientWidth) return;
  pic.style.fontSize = px + "px"; pic.style.gap = gap + "ch";
  const sizes = fitDevices(fs.map(f => f.screen), Math.floor(pic.clientWidth * .9 / (px * .6)), Math.floor(pic.clientHeight * .86 / (px * 1.2)), gap);
  fs.forEach((f, i) => f.size(sizes[i].c, sizes[i].r));
}
// Clips play only while they can be seen.
const watch = new IntersectionObserver(es => es.forEach(e => e.isIntersecting ? e.target.play() : e.target.pause()), { threshold: .35 });

// [1] [2] [3] open the pages, as the header says.
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches("input,textarea")) return;
  const a = document.querySelector(`header a[data-key="${e.key}"]`); if (a) a.click();
});

// The browsers inside TikTok and Instagram block App Store pages. Other apps open them fine.
// So the link goes to Safari. If that is blocked too, a note says how to get out by hand.
const inApp = /musical_ly|BytedanceWebview|TikTok|trill|Instagram|FBAN|FBAV/i.test(navigator.userAgent);
if (inApp) addEventListener("click", e => {
  const a = e.target.closest('a[href^="https://apps.apple.com/"]'); if (!a) return;
  e.preventDefault();
  location.href = "x-safari-" + a.href;
  setTimeout(() => {
    if (document.visibilityState !== "visible" || document.querySelector(".hint")) return;
    const p = document.createElement("p"); p.className = "hint"; p.setAttribute("role", "status");
    p.innerHTML = "To open an app in the App Store, tap <b>•••</b> at the top right and choose <b>Open in browser</b>.";
    document.body.append(p);
  }, 1200);
});

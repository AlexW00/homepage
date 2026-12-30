// Art 2: Meadow. Twelve stems of grass and wild flowers, one for each project, grown from one line of ground.
// Gusts of wind travel through from the left. Pointing at a project stills its stem and turns its head green.
// Opening a project lets the tall meadow go down into the ground while a small one comes up in its place,
// and a green stem grows from that project's plant and carries its device as its flower:
// the outline draws itself from the joint with the stem, in the same characters, ink and grid.
// While no project is open, moving the pointer or a finger over the meadow is wind: the stems near it bend
// in the direction of the move, the next ones follow, and all swing back. A quick sweep loosens a few seeds.
//
// mount(el, { still, count, devices, glass }) returns { point(i), open(i), resize(), stop() }.
// devices[i] lists the devices of project i as { kind, r, host }; they need frames.js on the page.
// glass(i, a, rects) is called when the screens of project i should show with opacity a at those places
// in el, in CSS pixels. With a = 0 they can be removed.
// For checks: at holds the clock, hold = { open, ms, fold } holds an opening,
// and gust = { speed, ms } shows a sweep of the pointer at that many pixels a second, ms after it began.
(() => {
"use strict";

// ---------- Kernel (shared at first with 1.js and 3.js; this one also opens devices) ----------
const INK = [26, 26, 26], SOFT = [107, 107, 102], PALE = [186, 186, 180], GREEN = [128, 140, 39];
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
function mulberry(a) {
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
// Smooth noise between -1 and 1.
const noise = x => { const i = Math.floor(x), f = x - i; return mix(hash(i), hash(i + 1), f * f * (3 - 2 * f)) * 2 - 1; };

// A sheet holds one character per grid cell. The first character in a cell stays.
function Sheet(cw, ch, cols, rows) {
  const cells = new Map(), list = [];
  const inside = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows;
  const free = (c, r) => inside(c, r) && !cells.has(c + "," + r);
  function put(c, r, s, attrs) {
    if (!free(c, r)) return null;
    const g = Object.assign({ c, r, x: (c + 0.5) * cw, y: (r + 0.5) * ch, s, b: 0, tone: 0, lo: 0, hi: -1, accent: 0, rest: 0 }, attrs);
    cells.set(c + "," + r, g); list.push(g);
    return g;
  }
  // Draws a line of points {x, y, a} as characters: one per row where the line is steep,
  // one per column where it is flat. `a` holds the attributes of that point.
  function stroke(pts) {
    let cur = null;
    const done = () => {
      if (!cur || cur.len < cw * 0.35) return;
      const ax = Math.abs(cur.dx) / cw, ay = Math.abs(cur.dy) / ch;
      const slope = ax < 1e-6 ? 99 : ay / ax, up = cur.dx * cur.dy < 0;
      const c = Math.floor(cur.mx / cur.len / cw);
      let r = Math.floor(cur.my / cur.len / ch);
      const yf = cur.my / cur.len / ch - r;
      let s;
      if (slope > 2.6) s = "|";
      else if (slope > 0.75) s = up ? "/" : "\\";
      else if (slope > 0.17) s = yf > (slope > 0.4 ? 0.5 : 0.3) ? "_" : up ? "/" : "\\";
      else if (yf < 0.3) { s = "_"; r -= 1; }
      else s = yf > 0.7 ? "_" : "-";
      put(c, r, s, pts[cur.i].a);
    };
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1], L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 1e-6) continue;
      const steep = Math.abs(q.y - p.y) / ch > Math.abs(q.x - p.x) / cw * 0.75;
      const n = Math.max(1, Math.ceil(L / (cw * 0.2)));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, x = mix(p.x, q.x, t), y = mix(p.y, q.y, t);
        const key = steep ? "r" + Math.floor(y / ch) : "c" + Math.floor(x / cw);
        if (!cur || cur.key !== key) { done(); cur = { key, i: t < 0.5 ? i : i + 1, len: 0, dx: 0, dy: 0, mx: 0, my: 0 }; }
        const l = L / n;
        cur.len += l; cur.dx += (q.x - p.x) / n; cur.dy += (q.y - p.y) / n; cur.mx += x * l; cur.my += y * l;
      }
    }
    done();
  }
  return { put, free, stroke, list };
}

// How long a device takes to open and to fold back, and the meadow to sink and to stand up, in seconds.
const OPEN = 0.5, FOLD = 0.26, SINK = 0.3, RISE = 0.42;
// Runs a piece: sizes the canvas, keeps the clock, draws the characters, and answers point() and open().
// A piece gives build(env) -> { glyphs, grow } and move(g, t, env, out).
function run(el, opts, piece) {
  const still = !!opts.still, count = Math.max(1, opts.count | 0 || 12);
  const held = typeof opts.at === "number";
  const cv = document.createElement("canvas");
  cv.style.cssText = "display:block;position:absolute;left:0;top:0;";
  // The canvas lies over the element, so the element must be a positioned box.
  const wasStatic = getComputedStyle(el).position === "static";
  if (wasStatic) el.style.position = "relative";
  el.append(cv);
  const ctx = cv.getContext("2d");
  const hl = new Float32Array(count);
  // open[i] runs from 0 to 1 as project i opens. low runs from 0 to 1 as the meadow sinks.
  // Everything drawn follows from these numbers, so a change of mind starts from where things are.
  const open = new Float32Array(count), shownA = new Float32Array(count);
  let low = 0, opened = null;
  const glassAt = p => ease(clamp((p - 0.6) / 0.4));
  let W = 0, H = 0, dpr = 1, env = null, glyphs = [], grow = 5, font = "";
  let clock = held ? opts.at : 0, last = 0, raf = 0, ready = false, stopped = false, onscreen = true;
  let target = null, dim = 0, busy = false, windy = false;
  // For checks: hold = { open: i, ms } shows project i that many milliseconds into opening,
  // and with fold: true that many milliseconds into folding back.
  const hold = opts.hold || null;
  function held2() {
    const i = hold.open, ms = Math.max(0, hold.ms) / 1000;
    target = hold.fold ? null : i; opened = target;
    hl[i] = hold.fold ? Math.exp(-ms / 0.16) : 1 - Math.exp(-ms / 0.16); dim = hl[i];
    open[i] = hold.fold ? clamp(1 - ms / FOLD) : clamp(ms / OPEN);
    low = hold.fold ? clamp(1 - ms / RISE) : clamp(ms / SINK);
    env.low = low;
  }
  const css = new Map();
  const colour = (r, g, b) => {
    const k = (r << 16) | (g << 8) | b;
    let s = css.get(k);
    if (!s) css.set(k, s = `rgb(${r},${g},${b})`);
    return s;
  };

  function layout() {
    W = el.clientWidth; H = el.clientHeight;
    if (W < 40 || H < 40) { glyphs = []; return; }
    dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + "px"; cv.style.height = H + "px";
    const fs = piece.fontSize(W, H);
    font = `${fs}px Mono, ui-monospace, Menlo, monospace`;
    ctx.font = font;
    const cw = ctx.measureText("M").width, ch = fs * 1.2;
    env = { W, H, cw, ch, fs, cols: Math.floor(W / cw), rows: Math.floor(H / ch), count, still, hl, open, low, devices: opts.devices || null };
    const built = piece.build(env);
    glyphs = built.glyphs; grow = built.grow;
    shownA.fill(-1);                      // tell the page again where the screens are
  }
  // Tells the page how far each project's screens have faded in.
  function tell() {
    if (!opts.glass || !env || !env.rects) return;
    for (let i = 0; i < count; i++) {
      const a = env.rects[i] ? glassAt(open[i]) : 0;
      if (a === shownA[i]) continue;
      if (a === 0 && shownA[i] < 0) { shownA[i] = 0; continue; }
      shownA[i] = a;
      opts.glass(i, a, env.rects[i]);
    }
  }

  const out = { x: 0, y: 0, a: 1, t: 0, g: 0 };
  let marked = false;
  function draw() {
    // A mark in the browser's timeline, to measure how soon the meadow shows.
    if (!marked) { marked = true; try { performance.mark("meadow-first-frame"); } catch (e) {} }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.font = font; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const t = still ? 1e6 : clock;
    for (const g of glyphs) {
      const age = t - g.b;
      if (age <= 0) continue;
      const a = age >= 0.08 ? 1 : ease(age / 0.08);
      out.x = 0; out.y = 0; out.a = 1; out.t = 0; out.g = 0;
      piece.move(g, t, env, out);
      if (out.a <= 0) continue;
      let h = 0;
      for (let i = g.lo; i <= g.hi; i++) if (hl[i] > h) h = hl[i];
      // Base tone: 0 is ink, 1 is soft, 2 is pale.
      // The low meadow and the devices keep one ink. They don't fade when another project is pointed at.
      const tone = clamp(g.tone + out.t + (g.flat ? 0 : dim * (1 - h) * 0.45), 0, 2);
      const A = tone < 1 ? INK : SOFT, B = tone < 1 ? SOFT : PALE, f = tone < 1 ? tone : tone - 1;
      let r = mix(A[0], B[0], f), gg = mix(A[1], B[1], f), b = mix(A[2], B[2], f);
      const green = Math.max(out.g, g.accent ? Math.max(h, g.rest * (1 - dim)) : 0), ink = g.accent || g.flat ? 0 : h;
      if (ink) { r = mix(r, INK[0], ink); gg = mix(gg, INK[1], ink); b = mix(b, INK[2], ink); }
      if (green) { r = mix(r, GREEN[0], green); gg = mix(gg, GREEN[1], green); b = mix(b, GREEN[2], green); }
      ctx.globalAlpha = a * out.a;
      ctx.fillStyle = colour(Math.round(r), Math.round(gg), Math.round(b));
      ctx.fillText(g.s, g.x + out.x, g.y + out.y + (1 - a) * env.ch * 0.35);
    }
    // Seeds that a gust has loosened.
    if (env.wind) for (const d of env.wind.seeds) {
      ctx.globalAlpha = d.a;
      ctx.fillStyle = colour(SOFT[0], SOFT[1], SOFT[2]);
      ctx.fillText(d.s, d.x, d.y);
    }
    ctx.globalAlpha = 1;
    tell();
  }

  function settle(dt) {
    // Eases the highlight of each project. Returns true while something still changes.
    let moving = false;
    const k = dt === Infinity ? 1 : 1 - Math.exp(-dt / 0.16);
    for (let i = 0; i < count; i++) {
      const to = target === i ? 1 : 0, d = to - hl[i];
      if (Math.abs(d) > 0.002) { hl[i] += d * k; moving = true; } else hl[i] = to;
    }
    const to = target === null ? 0 : 1, d = to - dim;
    if (Math.abs(d) > 0.002) { dim += d * k; moving = true; } else dim = to;
    if (hold) return false;
    // Devices open and fold at a steady pace. Folding is quicker.
    for (let i = 0; i < count; i++) {
      const to = opened === i ? 1 : 0;
      if (open[i] === to) continue;
      open[i] = dt === Infinity ? to : to ? Math.min(1, open[i] + dt / OPEN) : Math.max(0, open[i] - dt / FOLD);
      moving = true;
    }
    // The meadow stays low while a project is pointed at or still folding.
    let any = opened !== null || target !== null;
    const lowTo = any ? 1 : 0;
    if (low !== lowTo) { low = dt === Infinity ? lowTo : lowTo ? Math.min(1, low + dt / SINK) : Math.max(0, low - dt / RISE); moving = true; }
    env && (env.low = low);
    busy = moving;
    return moving;
  }

  function frame(now) {
    raf = 0;
    if (stopped) return;
    const fixed = still || held;
    // 30 frames a second once the piece has grown. Full rate while it grows.
    const gap = !busy && !windy && (fixed || clock > grow + 0.5) ? 33 : 0;
    if (now - last >= gap - 2) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!fixed) clock += dt;
      const moving = settle(dt);
      windy = !fixed && !!env && piece.blow(env, dt, clock);
      draw();
      if (fixed && !moving) return;       // a still piece only runs while a highlight fades
    }
    raf = requestAnimationFrame(frame);
  }
  function wake() {
    if (stopped || !ready || raf) return;
    if (document.hidden || !onscreen) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function sleep() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  const onVisible = () => document.hidden ? sleep() : wake();
  document.addEventListener("visibilitychange", onVisible);
  const io = "IntersectionObserver" in window ? new IntersectionObserver(es => {
    onscreen = es[es.length - 1].isIntersecting;
    onscreen ? wake() : sleep();
  }) : null;
  if (io) io.observe(el);

  // The pointer is wind. Each move tells the piece how far and how fast it went.
  // The listeners are passive and never stop an event, so a finger still scrolls the page.
  let was = null;
  const calmNow = () => { was = null; };
  function moved(x, y) {
    const now = performance.now() / 1000, box = el.getBoundingClientRect();
    x -= box.left; y -= box.top;
    const from = was;
    was = { x, y, t: now };
    // The first move after a pause only says where the pointer is. So entering fast from the side is no jump.
    if (!from || now - from.t > 0.12 || !env || !raf) return;
    if (target !== null || opened !== null || low > 0) return;
    const dt = Math.max(0.004, now - from.t);
    piece.push(env, x, y, x - from.x, Math.abs(x - from.x) / dt, clock);
  }
  const onPointer = e => { if (e.pointerType !== "touch") moved(e.clientX, e.clientY); };
  const onTouch = e => { const f = e.touches[0]; if (f) moved(f.clientX, f.clientY); };
  const windOn = !still && !held && !hold, quiet = { passive: true };
  if (windOn) {
    el.addEventListener("pointermove", onPointer, quiet);
    el.addEventListener("pointerleave", calmNow, quiet);
    el.addEventListener("touchstart", calmNow, quiet);
    el.addEventListener("touchmove", onTouch, quiet);
    el.addEventListener("touchend", calmNow, quiet);
  }
  // For checks: plays a sweep across the meadow up to the moment asked for.
  function sweep(g) {
    const sp = g.speed || 600, a = sp > 0 ? W * 0.12 : W * 0.88, y = env.gy - (env.gy - env.ch * 6.5) * 0.45;
    const until = Math.max(0, g.ms) / 1000, h = 1 / 120, end = W * 0.76 / Math.abs(sp);
    for (let t = h; t <= until + 1e-9; t += h) {
      if (t <= end) piece.push(env, a + sp * t, y, sp * h, Math.abs(sp), clock + t);
      piece.blow(env, h, clock + t);
    }
    clock += until;
  }

  const fonts = document.fonts;
  // The meadow waits for its own font only, not for the page's other fonts or pictures.
  Promise.resolve(fonts ? fonts.load("16px Mono").catch(() => {}) : 0).then(() => {
    if (stopped) return;
    ready = true;
    layout();
    if (hold && env) held2();
    if (opts.gust && env && !still && !hold) sweep(opts.gust);
    if (still) { settle(Infinity); draw(); } else wake();
  });

  return {
    // The stem of project i answers at once.
    point(i) {
      if (hold) return;
      target = typeof i === "number" && i >= 0 && i < count ? i : null;
      if (!ready) return;
      if (still) { settle(Infinity); draw(); } else wake();
    },
    // Opens the device of project i on its stem, or folds back what is open with null.
    open(i) {
      if (hold) return;
      opened = typeof i === "number" && i >= 0 && i < count ? i : null;
      if (!ready) return;
      if (still) { settle(Infinity); draw(); } else wake();
    },
    resize() {
      if (!ready || stopped) return;
      if (el.clientWidth === W && el.clientHeight === H) return;
      layout();
      draw();
      wake();
    },
    stop() {
      stopped = true; sleep();
      document.removeEventListener("visibilitychange", onVisible);
      if (windOn) {
        el.removeEventListener("pointermove", onPointer, quiet);
        el.removeEventListener("pointerleave", calmNow, quiet);
        el.removeEventListener("touchstart", calmNow, quiet);
        el.removeEventListener("touchmove", onTouch, quiet);
        el.removeEventListener("touchend", calmNow, quiet);
      }
      if (io) io.disconnect();
      if (opts.glass) for (let i = 0; i < count; i++) if (shownA[i] > 0) opts.glass(i, 0, null);
      cv.remove();
      if (wasStatic) el.style.position = "";
    },
  };
}
// ---------- End of the kernel ----------

const SEED = 23;
// Kind and height of each stem. Neighbours differ in height, so that no head sits in another.
const STEMS = [["umbel", 0.62], ["panicle", 0.9], ["daisy", 0.38], ["globe", 0.75], ["spike", 0.5], ["umbel", 0.97],
  ["sprig", 0.36], ["globe", 0.63], ["panicle", 0.84], ["daisy", 0.45], ["umbel", 0.73], ["spike", 0.55]];

function build(env) {
  const { W, H, cw, ch, cols, rows, count } = env;
  const R = mulberry(SEED);
  const sheet = Sheet(cw, ch, cols, rows);
  const u = ch;
  const groundRow = rows - 3, gy = groundRow * ch;
  const room = gy - ch * 6.5;                 // the tallest a stem may be
  const left = W * 0.08, right = W * 0.86;
  const stems = [];
  let latest = 0;

  // Gives every character made since `from` its stem, so that they bend together.
  const bind = (from, s) => {
    for (let k = from; k < sheet.list.length; k++) {
      const g = sheet.list[k];
      g.x0 = s.x0; g.tall = s.tall; g.st = g.lo; g.ph = s.ph; g.stem = s;
      g.q = Math.max(0, (gy - g.y) / s.tall) * (g.blade ? 1.25 : 1);
    }
  };
  // A blade of grass: rises from the ground and leans out more the higher it gets.
  const blade = (x, len, side, a) => {
    const pts = [], out = len * (0.22 + R() * 0.2);
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      pts.push({ x: x + side * out * t * t, y: gy - len * t * (1 - 0.12 * t), a: { ...a, b: a.b + t * a.rise } });
    }
    sheet.stroke(pts);
  };
  // Heads shrink when the stems stand closer than in the usual twelve.
  const fit = Math.min(1, (right - left) / count / (8.2 * cw));

  for (let i = 0; i < count; i++) {
    const [kind, frac] = STEMS[i % STEMS.length];
    const tall = room * (frac + (R() - 0.5) * 0.03);
    const x0 = (Math.floor((left + (i + 0.5 + (R() - 0.5) * 0.36) / count * (right - left)) / cw) + 0.5) * cw;
    const tone = 0.15 + R() * 0.5;
    // The growth: quick at first and soft at the end. The left stems stand within a blink, all are up after about a second.
    const t0 = (x0 / W) * 0.04 + R() * 0.03, dur = 0.5 + 0.4 * (tall / room);
    const born = h => t0 + dur * (1 - Math.pow(1 - clamp(h / tall, 0, 0.999), 0.25));
    const s = { x0, tall, ph: R() * 6.283, i, kind, bend: 0, vel: 0, om: 4.5 + 1100 / (tall + 90) };
    stems.push(s);
    const from = sheet.list.length;
    const own = { lo: i, hi: i };
    // The stem leans a little. A panicle bows over at the top.
    const bow = kind === "panicle" ? tall * 0.06 : 0, tipLean = (bow ? 0 : 0.01 + R() * 0.05) * tall;
    const at = h => {
      const t = h / tall;
      return { x: x0 + tipLean * t * t + bow * Math.pow(Math.max(0, t - 0.5) / 0.5, 2.2), y: gy - h + Math.abs(bow) * 0.9 * Math.pow(Math.max(0, t - 0.62) / 0.38, 2.6) };
    };
    const cut = kind === "spike" ? tall - u * 0.2 : tall;
    const pts = [];
    for (let h = 0; h <= cut; h += u * 0.4) pts.push({ ...at(h), a: { ...own, b: born(h), tone } });
    sheet.stroke(pts);
    const T = at(tall), bt = born(tall);
    const head = (dx, dy, c, extra) => sheet.put(Math.floor((T.x + dx) / cw), Math.floor((T.y + dy) / ch), c,
      { ...own, accent: 1, rest: i === 0 ? 1 : 0, tone: tone + 0.2, b: bt + 0.03 + Math.hypot(dx, dy) / u * 0.03 + R() * 0.06, flut: 1, ...extra });
    const ray = (x1, y1, x2, y2, extra) => sheet.stroke([0, 0.5, 1].map(t => ({ x: mix(x1, x2, t), y: mix(y1, y2, t),
      a: { ...own, accent: 1, rest: i === 0 ? 1 : 0, tone: tone + 0.25, b: bt + 0.02 + Math.hypot(mix(x1, x2, t) - T.x, mix(y1, y2, t) - T.y) / u * 0.03, ...extra } })));

    if (kind === "umbel") {
      const n = 6 + (R() < 0.5 ? 1 : 0), len = (3 + R() * 0.5) * u * fit;
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n * 2 - 1) * 1.05 + (R() - 0.5) * 0.1;
        const ex = Math.sin(a) * len, ey = -Math.cos(a) * len * 0.72 - u * 0.5;
        ray(T.x, T.y, T.x + ex, T.y + ey);
        head(ex, ey - u * 0.8, "*");
        head(ex + (k % 2 ? cw : -cw), ey - u * 1.7, k % 3 ? "." : "'");
      }
    } else if (kind === "panicle") {
      // Seeds hang under the bowed end of the stem.
      const hang = ["'", "!", "'", ":", "'", "!"];
      let k = 0;
      for (let h = tall * 0.7; h <= tall; h += u * 0.95, k++) {
        const P = at(h), c = Math.floor(P.x / cw), r = Math.floor(P.y / ch);
        const a = { ...own, accent: 1, rest: i === 0 ? 1 : 0, tone: tone + 0.2, b: born(h) + 0.08 + R() * 0.1, flut: 1 };
        if (sheet.free(c, r + 1)) sheet.put(c, r + 1, hang[k % hang.length], a);
        else sheet.put(c + 1, r + 1, hang[k % hang.length], a);
        if (k % 3 === 1) sheet.put(c, r + 2, "'", { ...a, b: a.b + 0.05 });
      }
    } else if (kind === "spike") {
      const n = 6 + Math.floor(R() * 3);
      for (let k = 0; k < n; k++) {
        const P = at(tall - (k + 0.5) * u), c = Math.floor(P.x / cw), r = Math.floor(P.y / ch);
        const a = { ...own, accent: 1, rest: i === 0 ? 1 : 0, tone: tone + 0.1, b: born(tall - k * u) + 0.06 + R() * 0.08, flut: 1 };
        sheet.put(c - 1, r, "\\", a); sheet.put(c + 1, r, "/", a);
        if (k === 0) { sheet.put(c, r - 1, "'", a); sheet.put(c, r, "|", a); }
      }
    } else if (kind === "globe") {
      const rad = (2.4 + R() * 0.4) * u * fit, cyc = -rad;
      const dot = (dx, dy) => { const yf = (T.y + cyc + dy) / ch; head(dx, cyc + dy, yf - Math.floor(yf) < 0.5 ? "'" : "."); };
      for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283 + 0.2; dot(Math.cos(a) * rad * 1.05, Math.sin(a) * rad); }
      for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283 + 0.6; dot(Math.cos(a) * rad * 0.55, Math.sin(a) * rad * 0.55); }
      head(0, cyc, "*");
    } else if (kind === "daisy") {
      const cyc = -u * 1.5;
      head(0, cyc, "o");
      head(-2 * cw, cyc - u, "\\"); head(0, cyc - u, "|"); head(2 * cw, cyc - u, "/");
      head(-2 * cw, cyc, "-"); head(2 * cw, cyc, "-");
      head(-2 * cw, cyc + u, "/"); head(2 * cw, cyc + u, "\\");
    } else {
      // Sprig: small leaves in turn up the stem.
      let k = 0;
      for (let h = tall * 0.22; h < tall - u * 0.5; h += u * (1 + (k % 3 === 2 ? 1 : 0)), k++) {
        const P = at(h), side = k % 2 ? 1 : -1;
        sheet.put(Math.floor(P.x / cw) + side, Math.floor(P.y / ch), side < 0 ? "\\" : "/", { ...own, accent: 1, rest: i === 0 ? 1 : 0, tone: tone + 0.25, b: born(h) + 0.08 + R() * 0.08, flut: 1 });
      }
      head(0, -u * 0.6, "'");
    }
    // Blades at the foot of the stem.
    if (kind !== "sprig" && i % 2 === 0) {
      const side = R() < 0.5 ? -1 : 1;
      blade(x0 + side * cw, room * (0.1 + R() * 0.1), side, { ...own, tone: tone + 0.7, b: t0 + 0.05 + R() * 0.1, rise: 0.3, blade: 1 });
    }
    bind(from, s);
    s.heads = sheet.list.slice(from).filter(g => g.accent);
    latest = Math.max(latest, t0 + dur + 0.3);
  }

  // The low meadow: one small plant for each project, where its tall stem stands. It shows while a project is open.
  // It is drawn on a sheet of its own, so a cell holds one plant only, and the heads keep air between them.
  const INKT = 0.55;                                          // the one ink of the low meadow and the devices
  const low = Sheet(cw, ch, cols, rows), HEIGHTS = [3, 5, 2, 4, 3, 5, 2, 4, 5, 2, 4, 3];
  const SMALL = {                                             // rows from the top down, centred on the stem
    umbel: ["* * *", " \\|/ "], panicle: ["  ,", " /'"], daisy: ["\\|/", "-o-"], globe: [".:.", "':'"],
    spike: [" ' ", "\\|/", "\\|/"], sprig: [" ' ", "\\| ", " |/", "\\| "],
  };
  for (const s of stems) {
    const c = Math.floor(s.x0 / cw), rowsUp = HEIGHTS[s.i % HEIGHTS.length], head = SMALL[s.kind];
    const span = rowsUp + head.length, a = { low: s.i, lo: s.i, hi: s.i, flat: 1, tone: INKT, b: 0, rise: (span + 1) * ch };
    s.col = c;
    head.forEach((line, y) => {
      const r = groundRow - rowsUp - head.length + y, half = (line.length - 1) / 2;
      for (let x = 0; x < line.length; x++) if (line[x] !== " ") {
        const stemPart = line[x] === "|" && x === half && s.kind !== "daisy";
        low.put(c - half + x, r, line[x], { ...a, accent: stemPart ? 0 : 1 });
      }
    });
    for (let r = groundRow - rowsUp; r < groundRow; r++) low.put(c, r, "|", a);
  }
  // A few marks of short grass in the gaps, never beside a plant.
  for (let c = 3; c < cols - 3; c++) {
    if (R() < 0.8) continue;
    let alone = true;
    for (let d = -2; d <= 2; d++) if (!low.free(c + d, groundRow - 1) || !low.free(c + d, groundRow - 2)) alone = false;
    if (alone) low.put(c, groundRow - 1, R() < 0.5 ? "'" : ",", { low: -1, flat: 1, tone: INKT + 0.5, b: 0, rise: 2 * ch });
  }

  // The devices. Each project's devices stand side by side above the low meadow, on a stem that grows
  // from the project's plant. Their characters lie on the same grid. They are not in the sheet, as they share cells with it.
  const devs = [], rects = [];
  const draw = window.deviceLines, size = window.fitDevices;
  if (env.devices && draw && size) for (let i = 0; i < count; i++) {
    const list = env.devices[i], s = stems[i];
    rects[i] = null;
    if (!list || !list.length || W < 420) continue;
    const gap = 3, pair = list.length > 1, foot = groundRow - 1;      // the stem starts on the row above the ground
    // The row of the lowest line of the frames. Two devices sit on a fork, three rows above the stem's end.
    // Their stem arches over to the gap between them, so it gets more rows the further it has to go.
    let bottom = groundRow - (pair ? 13 : 11), sizes, parts, all, c0, tipC;
    for (let tries = 0; ; tries++) {
      sizes = size(list, cols - 4, bottom - 1, gap);
      parts = sizes.map((z, k) => ({ ...draw(z.kind, z.c, z.r, list[k].host || ""), z }));
      all = parts.reduce((a, d) => a + d.cols, 0) + gap * (parts.length - 1);
      const room = Math.max(0, cols - 4 - all);
      if (!pair) {
        c0 = 2 + clamp(Math.round(s.col - all / 2) - 2, 0, room);
        tipC = clamp(s.col, c0 + 4, c0 + all - 5);
        // A device that is not tall stands on a longer stem.
        bottom -= Math.floor((bottom - 1 - parts[0].rows) * 0.45);
        break;
      }
      // The smaller device goes to the stem's side, and the pair moves as near to the stem as the stage allows.
      const turned = parts.slice().reverse(), gapOf = ps => ps[0].cols + 1;
      const miss = ps => Math.abs(2 + clamp(s.col - gapOf(ps) - 2, 0, room) + gapOf(ps) - s.col);
      if (miss(turned) < miss(parts)) parts = turned;
      c0 = 2 + clamp(s.col - gapOf(parts) - 2, 0, room);
      tipC = c0 + gapOf(parts);
      const stemRows = foot - (bottom + 4) + 1;
      if (Math.abs(tipC - s.col) <= (stemRows - 2) * 1.5 || tries >= 8) break;
      bottom -= 1;
    }
    const tip = { c: tipC, r: bottom + (pair ? 4 : 1) };           // the upper end of the stem
    const own = Sheet(cw, ch, cols, rows), a0 = { dev: i, lo: i, hi: i, flat: 1, tone: INKT, b: 0 };
    rects[i] = [];
    // The stem: straight up, or leaning evenly when it has to go sideways. Its first and last rows stand upright.
    const span = foot - tip.r;
    if (tip.c === s.col) for (let r = foot; r >= tip.r; r--) own.put(tip.c, r, "|", { ...a0, stalk: 1, up: (foot - r) / Math.max(1, span) });
    else {
      const pts = [];
      for (let j = 0; j <= 40; j++) {
        const t = j / 40;
        pts.push({ x: (s.col + 0.5 + (tip.c - s.col) * clamp((t * span - 1) / Math.max(1, span - 2))) * cw, y: (foot + 0.5 - span * t) * ch, a: { ...a0, stalk: 1, up: t } });
      }
      own.stroke(pts);
    }
    const joints = [];
    let cx = c0;
    parts.forEach((d, k) => {
      const r0 = bottom - d.rows + 1;
      d.lines.forEach((line, y) => {
        for (let x = 0; x < line.length; x++) {
          if (line[x] === " ") continue;
          const inner = y > 0 && y < d.rows - 1 && x > 1 && x < d.cols - 2 && line[x] !== "|";
          own.put(cx + x, r0 + y, line[x], { ...a0, tone: inner ? INKT + 0.5 : INKT, inner: inner ? 1 : 0 });
        }
      });
      rects[i][sizes.indexOf(d.z)] = { x: (cx + d.left) * cw, y: (r0 + d.top) * ch, w: d.z.c * cw, h: d.z.r * ch };
      // Where the stem, or its branch, grows into the lowest line of this device.
      joints.push(pair ? (k === 0 ? cx + d.cols - 3 : cx + 2) : tip.c);
      cx += d.cols + gap;
    });
    if (pair) {
      // The fork: two short branches from the end of the stem, one to each device.
      for (let k = 1; k <= 3; k++) {
        own.put(tip.c - k, tip.r - k, "\\", { ...a0, branch: 1 });
        own.put(tip.c + k, tip.r - k, "/", { ...a0, branch: 1 });
      }
      joints[0] = tip.c - 4; joints[1] = tip.c + 4;
    }
    // The joint: the stem ends in the line itself.
    const cell = new Map(own.list.map(g => [g.c + "," + g.r, g]));
    for (const c of joints) { const g = cell.get(c + "," + bottom); if (g) { g.s = "+"; g.joint = 1; } }
    // The order of drawing: how far each character is from the end of the stem, going along the lines.
    for (const g of own.list) g.far = Infinity;
    const todo = [];
    for (const g of own.list) if (g.joint || (g.branch && g.r === tip.r - 1)) { g.far = g.joint && pair ? 8 : 0; todo.push(g); }
    while (todo.length) {
      todo.sort((a, b) => b.far - a.far);
      const g = todo.pop();
      for (let dc = -2; dc <= 2; dc++) for (let dr = -1; dr <= 1; dr++) {
        const n = cell.get((g.c + dc) + "," + (g.r + dr));
        if (!n || n.inner || n.stalk) continue;
        const far = g.far + Math.abs(dc) + 2 * Math.abs(dr);
        if (far < n.far) { n.far = far; todo.push(n); }
      }
    }
    let most = 1;
    for (const g of own.list) if (g.far < Infinity) most = Math.max(most, g.far);
    for (const g of own.list) {
      g.ord = g.stalk ? 0 : g.far < Infinity ? g.far / most * 0.86 : 0.9 + 0.1 * hash(g.c * 7 + g.r);
      devs.push(g);
    }
  }
  env.rects = rects; env.gy = gy;

  // Tufts of short grass between the stems. They belong to no project.
  const tufts = Math.round(count * 0.75), loose = [];
  for (let k = 0; k < tufts; k++) {
    const x0 = (Math.floor((left - 3 * cw + R() * (right - left + 6 * cw)) / cw) + 0.5) * cw;
    const s = { x0, tall: (3 + R() * 5) * u, ph: R() * 6.283, bend: 0, vel: 0 };
    s.om = 4.5 + 1100 / (s.tall + 90);
    loose.push(s);
    const from = sheet.list.length, n = 2;
    for (let j = 0; j < n; j++) {
      blade(x0 + (j * 2 - 1) * cw, s.tall * (0.55 + R() * 0.45), j === 0 ? -1 : 1,
        { tone: 1.45 + R() * 0.5, b: 0.02 + (x0 / W) * 0.1 + R() * 0.15, rise: 0.3, blade: 1 });
    }
    bind(from, s);
    for (let j = from; j < sheet.list.length; j++) sheet.list[j].st = -1;
  }
  // The ground: a broken line.
  for (let c = 2; c < cols - 2; c++) {
    const r = R();
    if (r < 0.42) continue;
    sheet.put(c, groundRow, r > 0.62 ? "_" : r > 0.5 ? "." : ",", { tone: 1.2 + R() * 0.7, b: (c / cols) * 0.06 + R() * 0.04 });
  }
  // The wind of the pointer: gusts on their way, every stem and tuft with its swing, and loose seeds.
  env.wind = { packs: [], stems: stems.concat(loose), seeds: [], last: -9, R: mulberry(SEED + 5) };
  return { glyphs: sheet.list.concat(low.list, devs), grow: latest };
}

// Wind: gusts travel across the meadow from the left. Each stem bows as the gust reaches it
// and swings back after it. A stem that is pointed at stands almost still.
// When a project opens, the tall meadow goes down into the ground and fades, and the small one comes up.
const easeOut = t => 1 - Math.pow(1 - t, 3);
function move(g, t, env, out) {
  if (g.dev !== undefined) {
    const p = env.open[g.dev];
    if (p <= 0) { out.a = 0; return; }
    // The stem grows up from the ground first, in green.
    if (g.stalk) { out.a = clamp((easeOut(clamp(p / 0.4)) * 1.25 - g.up) / 0.25); out.g = 1; return; }
    // Then the outline runs out from the joint, and the small marks inside come last.
    out.a = clamp((1.12 * ease(clamp((p - 0.16) / 0.66)) - g.ord) / 0.12);
    if (g.branch || g.joint) out.g = 1;
    return;
  }
  if (g.low !== undefined) {
    // The small meadow comes up out of the ground. A plant whose project is open gives way to the stem.
    const up = easeOut(clamp((env.low - 0.3) / 0.7)), off = (1 - up) * g.rise;
    out.y = off;
    out.a = clamp((env.gy - (g.y + off)) / (env.ch * 0.7));
    if (g.low >= 0) { out.a *= 1 - easeOut(clamp(env.open[g.low] / 0.3)); out.t = -0.35 * env.hl[g.low]; }
    return;
  }
  if (!g.q) return;
  const L = env.low;
  let calm = 1, q = g.q;
  if (L > 0) {
    // The tall meadow: down and away.
    const drop = ease(L) * Math.min(g.tall, 16 * env.ch) * 0.8, y = g.y + drop;
    out.y = drop;
    out.a = (1 - ease(clamp(L / 0.75))) * clamp((env.gy - y) / (env.ch * 0.7));
    if (out.a <= 0) return;
    q = Math.max(0, (env.gy - y) / g.tall);
  }
  if (g.st >= 0) calm = 1 - 0.8 * env.hl[g.st];
  if (!q || env.still) return;
  const on = ease(clamp((t - 0.6) / 1.5));
  const s = t * 0.36 - g.x0 / env.W * 0.95;
  const gust = Math.pow(0.5 + 0.5 * noise(s * 1.15 + 3.7), 1.6);
  const swing = Math.sin(t * (1.5 + 260 / (g.tall + 120)) + g.ph) * (0.25 + gust);
  // A breath goes through the meadow while it goes down or stands up.
  const breath = Math.sin(Math.PI * L) * 0.05;
  const lean = (0.006 + gust * 0.04 + swing * 0.006 + breath) * on * calm + (g.stem ? g.stem.bend : 0);
  const bend = Math.pow(q, 1.8);
  let dx = lean * g.tall * bend, dy = lean * lean * g.tall * q * 1.6;
  if (g.flut) {
    dx += Math.sin(t * 2.6 + g.x * 0.05 + g.ph) * env.cw * 0.12 * (0.3 + gust) * on * calm;
    dy += Math.cos(t * 2.1 + g.y * 0.05 + g.ph) * env.ch * 0.05 * (0.3 + gust) * on * calm;
  }
  out.x = dx; out.y += dy;
}

// The wind of the pointer. A move leaves a gust where the pointer is. It travels on in the direction of the move,
// gets wider and dies down. Every stem is a soft spring that the gusts push, so it swings back past its middle.
const MAXBEND = 0.13;                     // the furthest a stem leans, as a part of its height
function push(env, x, y, dx, speed, t) {
  const w = env.wind;
  if (!w || !dx || y > env.gy + 2 * env.ch) return;
  const dir = dx < 0 ? -1 : 1;
  let p = w.packs[w.packs.length - 1];
  if (!p || t - p.t0 > 0.06 || p.dir !== dir) {
    p = { x, y, dir, amp: 0, t0: t };
    w.packs.push(p);
    if (w.packs.length > 14) w.packs.shift();
  }
  // A slow move counts for little: it is a breath.
  p.amp += Math.min(Math.abs(dx), 160) * Math.sqrt(Math.min(1, speed / 1200));
  p.x = x; p.y = y;
}
// Moves the gusts, the stems and the seeds on by dt. Returns false when all is calm, so that nothing is worked out then.
function blow(env, dt, t) {
  const w = env.wind;
  if (!w) return false;
  const packs = w.packs;
  while (packs.length && t - packs[0].t0 > 2) packs.shift();
  if (!packs.length && !w.live && !w.seeds.length) return false;
  let live = false;
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
  for (const s of w.stems) {
    let sum = 0;
    for (const p of packs) {
      const age = t - p.t0, d = s.x0 - (p.x + p.dir * 420 * age), wide = 60 + 150 * age;
      // A pointer high above a short stem reaches it less.
      const over = env.gy - s.tall - p.y;
      sum += p.dir * p.amp * Math.exp(-age / 0.45 - d * d / (2 * wide * wide)) * (over > 0 ? clamp(1 - over / (10 * env.ch), 0.3, 1) : 1);
    }
    const to = MAXBEND * Math.tanh(sum / 110);
    for (let k = 0; k < n; k++) {
      s.vel += (s.om * s.om * (to - s.bend) - 0.52 * s.om * s.vel) * h;
      s.bend += s.vel * h;
    }
    s.bend = clamp(s.bend, -MAXBEND * 1.15, MAXBEND * 1.15);
    if (Math.abs(s.bend) > 2e-4 || Math.abs(s.vel) > 2e-3 || Math.abs(to) > 1e-4) live = true;
    else { s.bend = 0; s.vel = 0; }
    // A strong gust takes a seed off a head. At most five are in the air.
    if (s.heads && s.heads.length && Math.abs(to) > 0.55 * MAXBEND && Math.abs(s.vel) > 0.3 && w.seeds.length < 5 && t - w.last > 0.12 && !env.low && w.R() < 0.5) {
      const g = s.heads[Math.floor(w.R() * s.heads.length)], dir = to < 0 ? -1 : 1;
      w.seeds.push({ s: g.s === "*" || g.s === "." ? g.s : "'", x: g.x + s.bend * s.tall * Math.pow(g.q, 1.8), y: g.y,
        vx: dir * (80 + w.R() * 90), vy: -(8 + w.R() * 26), age: 0, life: 1.3 + w.R() * 0.7, ph: w.R() * 6.283, a: 0 });
      w.last = t;
    }
  }
  // Seeds drift with the wind, slow down, sink a little and fade.
  for (let k = w.seeds.length - 1; k >= 0; k--) {
    const d = w.seeds[k];
    d.age += dt;
    if (d.age >= d.life) { w.seeds.splice(k, 1); continue; }
    d.vx *= Math.exp(-dt * 0.9); d.vy += 30 * dt;
    d.x += d.vx * dt; d.y += (d.vy + Math.sin(d.age * 5 + d.ph) * 9) * dt;
    d.a = Math.min(1, d.age / 0.12) * Math.pow(1 - d.age / d.life, 1.3) * (1 - env.low);
  }
  w.live = live;
  return live || w.seeds.length > 0;
}

window.ART = {
  name: "Meadow",
  mount(el, opts = {}) {
    return run(el, opts, { build, move, push, blow, fontSize: (W, H) => clamp(Math.min(W / 62, H / 76), 8, 14) });
  },
};
})();

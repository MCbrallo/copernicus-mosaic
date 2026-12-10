
"use strict";
const QS = new URLSearchParams(location.search);
const BASE = QS.get("base") || "https://huggingface.co/datasets/MCbrallo/copernicus-mosaic/resolve/main/final/";
const $ = id => document.getElementById(id);
const TH = 32;
const tick = () => new Promise(r => setTimeout(r, 0));
const nextFrame = () => new Promise(r => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(go); setTimeout(go, 60); });
const MQ = matchMedia("(max-width: 760px)");
const REDUCE = matchMedia("(prefers-reduced-motion: reduce)");
const fmt = n => n.toLocaleString("en-US");

const FAM = {
  coasts: ["Coasts", "#4FA3A5"], deltas: ["Deltas and rivers", "#7FA05A"], mountains: ["Mountains", "#9C8BB8"],
  ice: ["Ice and snow", "#A9CCDD"], deserts: ["Deserts", "#D2B07A"], agriculture: ["Fields", "#B6BE5C"],
  cities: ["Cities", "#D0785A"], landscape: ["Landscapes", "#8C9AA6"], curated: ["Curated", "#C996B0"]
};
const famName = f => (FAM[f] || [f[0].toUpperCase() + f.slice(1)])[0];
const famCol = f => (FAM[f] || [0, "#8C9AA6"])[1];
const REC_GROUP = { true: "natural", curated: "natural", false_nir: "infrared", agri: "infrared", swir: "swir", geo: "swir", lava: "swir", ice: "swir", urban: "urban" };
const REC_GROUPS = [["natural", "Natural colour"], ["infrared", "Infrared"], ["swir", "Shortwave infrared"], ["urban", "Urban"]];
const RECIPE_TXT = {
  true: "Natural colour", curated: "Curated composite", false_nir: "Infrared", agri: "Agriculture", swir: "Shortwave infrared",
  lava: "Shortwave infrared, heat", geo: "Geology", urban: "Urban", ice: "Snow and ice"
};
/* which band feeds each colour channel */
const BANDMAP = {
  true: [["--b4", "4", "red light", "665 nm"], ["--b3", "3", "green light", "560 nm"], ["--b2", "2", "blue light", "490 nm"]],
  false_nir: [["--b8", "8", "near infrared", "842 nm"], ["--b4", "4", "red light", "665 nm"], ["--b3", "3", "green light", "560 nm"]],
  swir: [["--b12", "12", "shortwave infrared", "2,190 nm"], ["--b8a", "8A", "near infrared", "865 nm"], ["--b4", "4", "red light", "665 nm"]],
  urban: [["--b12", "12", "shortwave infrared", "2,190 nm"], ["--b11", "11", "shortwave infrared", "1,610 nm"], ["--b4", "4", "red light", "665 nm"]],
  agri: [["--b11", "11", "shortwave infrared", "1,610 nm"], ["--b8", "8", "near infrared", "842 nm"], ["--b2", "2", "blue light", "490 nm"]]
};
BANDMAP.lava = BANDMAP.swir; BANDMAP.geo = BANDMAP.swir; BANDMAP.ice = BANDMAP.swir;
const REGIONS = [["europe", "Europe"], ["africa", "Africa"], ["asia", "Asia"], ["namerica", "North America"], ["samerica", "South America"], ["oceania", "Oceania"], ["polar", "Polar"]];
function regionOf(lat, lon) {
  if (lat == null || lon == null || Number.isNaN(lat)) return -1;
  if (lat < -60 || lat > 72 || (lat > 59 && lon > -75 && lon < -10)) return 6;
  if (lat >= 35 && lon >= -25 && lon <= 45) return 0;
  if (lat >= 12 && lat <= 42 && lon > 33 && lon <= 63) return 2;
  if (lon >= -20 && lon <= 52 && lat < 37) return 1;
  if ((lat < 0 && (lon >= 110 || lon <= -140)) || (lat < 2 && lon >= 128 && lon <= 160)) return 5;
  if (lon > 45 || (lon > 100 && lat > -11)) return 2;
  if (lon >= -82 && lon <= -30 && lat < 13) return 4;
  if (lon > -95 && lon < -30 && lat < 7) return 4;
  if (lon >= -170 && lon < -30) return 3;
  return 5;
}
const DISTS = [["close", "Close, 10 m per pixel"], ["mid", "Middle, 20 to 30 m"], ["far", "Far, 40 to 60 m"]];
const distOf = m => !m ? -1 : m <= 10 ? 0 : m <= 30 ? 1 : 2;

const BANDS = ["--b1", "--b2", "--b3", "--b4", "--b5", "--b6", "--b7", "--b8", "--b8a", "--b9", "--b10", "--b11", "--b12"];
function fillStrip(el, anim) { el.innerHTML = BANDS.map((b, i) => `<i style="background:var(${b})${anim ? `;animation-delay:${0.25 + i * 0.13}s` : ""}"></i>`).join(""); }
fillStrip($("strip")); fillStrip($("splashStrip"), true); fillStrip($("prog"));
function stripProgress(p) {
  const b = $("build"); b.classList.add("busy");
  [...$("prog").children].forEach((c, i) => c.classList.toggle("on", i < Math.max(1, Math.round(p * 13))));
}
function stripBusy(on) { if (!on) { $("build").classList.remove("busy"); [...$("prog").children].forEach(c => c.classList.remove("on")); } }

/* ==================== colour ==================== */
function lab(r, g, b) {
  const f = c => (c /= 255) <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const R = f(r), G = f(g), B = f(b);
  let x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047, y = 0.2126 * R + 0.7152 * G + 0.0722 * B, z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const h = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  x = h(x); y = h(y); z = h(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const isWater = (L, a, b) => L < 22 || (b < -9 && L < 72);   // same rule as the packaging step
function pc(x) { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; }


/* ==================== library ==================== */
let LIB = null;
const SHEETS = new Map();
async function fetchIndex() {
  // gzip copy first (about a quarter of the size), plain JSON as fallback
  if ("DecompressionStream" in window) {
    try {
      const r = await fetch(BASE + "index.json.gz");
      if (r.ok) return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text());
    } catch (e) { /* fall through */ }
  }
  const res = await fetch(BASE + "index.json");
  if (!res.ok) throw new Error("index " + res.status);
  return res.json();
}
async function loadLibrary() {
  const idx = await fetchIndex();
  const F = {}; (idx.fields || ["id", "place", "family", "recipe", "date", "lat", "lon", "L", "a", "b", "g", "credit", "page"]).forEach((f, i) => F[f] = i);
  const n = idx.rows.length;
  const lib = { n, tc: idx.tc, hr: idx.hr || 256, hd: idx.hd || 0, ids: new Array(n), place: new Array(n), family: new Array(n), recipe: new Array(n), date: new Array(n),
    credit: new Array(n), page: new Array(n), lat: new Float32Array(n), lon: new Float32Array(n), L: new Float32Array(n), a: new Float32Array(n), b: new Float32Array(n),
    G: new Float32Array(n * 12), mpp: new Uint8Array(n), region: new Int8Array(n), parent: new Int32Array(n), year: new Int16Array(n),
    wlo: new Uint32Array(n), whi: new Uint32Array(n), hasWM: F.wm != null, wmReady: false };
  const pmap = new Map();
  idx.rows.forEach((r, i) => {
    const id = r[F.id]; lib.ids[i] = id; lib.place[i] = r[F.place]; lib.family[i] = r[F.family] || "landscape"; lib.recipe[i] = r[F.recipe] || "true";
    lib.date[i] = r[F.date] || ""; lib.credit[i] = (F.credit != null && r[F.credit]) || ""; lib.page[i] = (F.page != null && r[F.page]) || "";
    const la = r[F.lat], lo = r[F.lon]; lib.lat[i] = la == null ? NaN : la; lib.lon[i] = lo == null ? NaN : lo;
    lib.L[i] = r[F.L]; lib.a[i] = r[F.a]; lib.b[i] = r[F.b];
    const g = r[F.g]; for (let k = 0; k < 12; k++) lib.G[i * 12 + k] = g[k];
    lib.mpp[i] = F.mpp != null ? (r[F.mpp] || 0) : 0;
    lib.region[i] = regionOf(la, lo);
    lib.year[i] = parseInt(lib.date[i]) || 0;
    const p = id.startsWith("cm_") ? id.split("_").slice(0, 2).join("_") : id.split("_").slice(0, -3).join("_") || id;   // one scene, any date or band mix
    if (!pmap.has(p)) pmap.set(p, pmap.size); lib.parent[i] = pmap.get(p);
    if (lib.hasWM) { const h = r[F.wm] || "0000000000000000"; lib.whi[i] = parseInt(h.slice(0, 8), 16) >>> 0; lib.wlo[i] = parseInt(h.slice(8), 16) >>> 0; }
  });
  lib.wmReady = lib.hasWM;
  return lib;
}
const per = () => LIB.tc * LIB.tc;
const sheetOf = k => Math.floor(k / per());
function loadSheet(s) {
  if (SHEETS.has(s)) return SHEETS.get(s).ready;
  const img = new Image(); img.crossOrigin = "anonymous"; img.decoding = "async";
  const ready = new Promise((ok, bad) => { img.onload = () => ok(img); img.onerror = bad; });
  img.src = BASE + "thumbs/" + String(s).padStart(3, "0") + ".webp";
  SHEETS.set(s, { img, ready });
  return ready;
}
// large libraries keep the full views in folders of LIB.hd files (the hub allows 10,000 per folder)
const hiresURL = t => BASE + "hires/" + (LIB && LIB.hd ? String(Math.floor(t / LIB.hd)).padStart(2, "0") + "/" : "") + String(t).padStart(5, "0") + ".webp";

/* water masks for libraries packaged without them: measured from the thumbnails */
async function ensureWaterMasks() {
  if (LIB.wmReady) return;
  const sheets = Math.ceil(LIB.n / per());
  const c = document.createElement("canvas"); c.width = LIB.tc * TH; c.height = LIB.tc * TH;
  const g = c.getContext("2d", { willReadFrequently: true });
  for (let s = 0; s < sheets; s++) {
    status(`Reading shorelines ${s + 1} of ${sheets}`); stripProgress((s + 1) / sheets);
    const img = await loadSheet(s); g.clearRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width;
    for (let w = 0; w < per(); w++) {
      const t = s * per() + w; if (t >= LIB.n) break;
      const ox = (w % LIB.tc) * TH, oy = Math.floor(w / LIB.tc) * TH; let lo = 0, hi = 0;
      for (let k = 0; k < 64; k++) {
        const cx = ox + (k % 8) * 4, cy = oy + Math.floor(k / 8) * 4; let wet = 0;
        for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) {
          const p = ((cy + yy) * W + cx + xx) * 4, l = lab(d[p], d[p + 1], d[p + 2]); if (isWater(l[0], l[1], l[2])) wet++;
        }
        if (wet > 8) { if (k < 32) lo |= 1 << k; else hi |= 1 << (k - 32); }
      }
      LIB.wlo[t] = lo >>> 0; LIB.whi[t] = hi >>> 0;
    }
    await tick();
  }
  LIB.wmReady = true;
}

/* the 8 ways to turn and mirror a square: o = rotation * 1 + (mirror ? 4 : 0) */
const ORIENT = (() => {
  const maps = [];
  for (let o = 0; o < 8; o++) {
    const m = new Uint8Array(64);
    for (let k = 0; k < 64; k++) {
      let x = (k % 8) - 3.5, y = Math.floor(k / 8) - 3.5;
      if (o >= 4) x = -x;
      for (let r = 0; r < o % 4; r++) { const nx = -y, ny = x; x = nx; y = ny; }
      m[k] = Math.round(y + 3.5) * 8 + Math.round(x + 3.5);
    }
    maps.push(m);
  }
  return maps;
})();
function orientBits(lo, hi, o) {
  if (o === 0) return [lo, hi];
  const m = ORIENT[o]; let nlo = 0, nhi = 0;
  for (let k = 0; k < 64; k++) {
    const on = k < 32 ? (lo >>> k) & 1 : (hi >>> (k - 32)) & 1; if (!on) continue;
    const d = m[k]; if (d < 32) nlo |= 1 << d; else nhi |= 1 << (d - 32);
  }
  return [nlo >>> 0, nhi >>> 0];
}



/* ==================== state ==================== */
const S = {
  cols: 60, maxUse: 1, matchBy: "grid", apart: true,
  fam: new Set(), rec: new Set(REC_GROUPS.map(r => r[0])), dist: new Set(DISTS.map(d => d[0])), reg: new Set(REGIONS.map(r => r[0])),
  tint: 0.10, xfer: 0, grout: 0, groutCol: "#101317",
  shape: false, shapeIs: "land", thr: 0, invert: false, rotate: true, shapeColour: false
};
let SRC = null, SRCNAME = "Earth", ACTIVE = null, ACTIVE_N = 0, PLAN = null, SHOWN = null;
let view = { s: 1, x: 0, y: 0 };

/* ==================== targets ==================== */
/* the default picture is the real Earth, seen from the same point as the emblem, drawn from a land mask at build time */
const EARTH_IMG = new Image(); EARTH_IMG.src = "@asset(assets/earth.webp)";
function earthTarget() {
  if (EARTH_IMG.complete && EARTH_IMG.naturalWidth) {
    const c = document.createElement("canvas"); c.width = c.height = 800; const g = c.getContext("2d");
    const sky = g.createRadialGradient(400, 400, 330, 400, 400, 640); sky.addColorStop(0, "#10263c"); sky.addColorStop(1, "#070f19");
    g.fillStyle = sky; g.fillRect(0, 0, 800, 800);
    g.imageSmoothingQuality = "high"; g.drawImage(EARTH_IMG, 0, 0, 800, 800);
    const rim = g.createRadialGradient(400, 400, 350, 400, 400, 392); rim.addColorStop(0, "rgba(110,180,255,0)"); rim.addColorStop(.6, "rgba(110,180,255,.28)"); rim.addColorStop(1, "rgba(110,180,255,0)");
    g.fillStyle = rim; g.fillRect(0, 0, 800, 800);
    return c;
  }
  return earthDrawn();
}
function earthDrawn() {
  const c = document.createElement("canvas"); c.width = c.height = 800; const g = c.getContext("2d");
  const sky = g.createRadialGradient(400, 400, 300, 400, 400, 620); sky.addColorStop(0, "#123a5c"); sky.addColorStop(1, "#0a1f33");
  g.fillStyle = sky; g.fillRect(0, 0, 800, 800);
  const sea = g.createRadialGradient(300, 290, 30, 400, 400, 330);
  sea.addColorStop(0, "#69b4e0"); sea.addColorStop(.5, "#1f68a6"); sea.addColorStop(1, "#0a2444");
  g.save(); g.beginPath(); g.arc(400, 400, 320, 0, Math.PI * 2); g.fillStyle = sea; g.fill(); g.clip();
  [[300, 260, 110, 70, "#7f9e4c", .5], [470, 360, 80, 140, "#c9a467", .2], [350, 520, 100, 60, "#6c8c3c", -.3], [560, 230, 70, 45, "#b08d55", .6], [220, 420, 50, 90, "#8aa75a", .1]]
    .forEach(([x, y, rx, ry, col, r]) => { g.beginPath(); g.ellipse(x, y, rx, ry, r, 0, Math.PI * 2); g.fillStyle = col; g.fill(); });
  g.fillStyle = "rgba(245,250,255,.9)"; g.beginPath(); g.ellipse(400, 95, 200, 55, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgba(255,255,255,.35)"; [[260, 330, 90, 14], [480, 470, 120, 16], [380, 600, 110, 12]].forEach(([x, y, w, h]) => { g.beginPath(); g.ellipse(x, y, w, h, -.2, 0, Math.PI * 2); g.fill(); });
  const night = g.createLinearGradient(180, 0, 720, 0); night.addColorStop(0, "rgba(0,0,0,0)"); night.addColorStop(.7, "rgba(0,0,0,.3)"); night.addColorStop(1, "rgba(0,0,0,.85)");
  g.fillStyle = night; g.fillRect(0, 0, 800, 800); g.restore();
  const rim = g.createRadialGradient(400, 400, 300, 400, 400, 345); rim.addColorStop(0, "rgba(90,170,255,0)"); rim.addColorStop(.5, "rgba(90,170,255,.35)"); rim.addColorStop(1, "rgba(90,170,255,0)");
  g.fillStyle = rim; g.fillRect(0, 0, 800, 800);
  return c;
}
function spectrumTarget() {
  const c = document.createElement("canvas"); c.width = 900; c.height = 600; const g = c.getContext("2d");
  const cs = getComputedStyle(document.documentElement);
  const gr = g.createLinearGradient(0, 0, 900, 0);
  BANDS.forEach((b, i) => gr.addColorStop(i / (BANDS.length - 1), cs.getPropertyValue(b).trim()));
  g.fillStyle = gr; g.fillRect(0, 0, 900, 600);
  const v = g.createLinearGradient(0, 0, 0, 600); v.addColorStop(0, "rgba(255,255,255,.55)"); v.addColorStop(.5, "rgba(255,255,255,0)"); v.addColorStop(1, "rgba(0,0,0,.75)");
  g.fillStyle = v; g.fillRect(0, 0, 900, 600);
  return c;
}
function waveTarget() {
  const c = document.createElement("canvas"); c.width = 900; c.height = 600; const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, 600); sky.addColorStop(0, "#f6d8a8"); sky.addColorStop(.45, "#e98a5b"); sky.addColorStop(.46, "#2a6f97"); sky.addColorStop(1, "#06243b");
  g.fillStyle = sky; g.fillRect(0, 0, 900, 600);
  g.fillStyle = "#fff4d6"; g.beginPath(); g.arc(640, 240, 70, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 9; i++) {
    g.beginPath(); const y0 = 300 + i * 34;
    for (let x = 0; x <= 900; x += 10) g.lineTo(x, y0 + Math.sin(x / 60 + i) * (8 + i * 2));
    g.lineTo(900, 600); g.lineTo(0, 600); g.closePath();
    g.fillStyle = `rgba(${10 + i * 6},${70 + i * 8},${110 + i * 10},.35)`; g.fill();
  }
  return c;
}
function wordTarget(text) {
  const c = document.createElement("canvas"); const g = c.getContext("2d");
  const font = `800 300px "Big Shoulders Display", "Arial Narrow", sans-serif`;
  g.font = font; const w = Math.ceil(g.measureText(text).width);
  c.width = w + 160; c.height = 420;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height);
  g.font = font; g.fillStyle = "#0b2d4a"; g.textBaseline = "middle"; g.fillText(text, 80, 214);
  return c;
}
const SAMPLES = [["Earth", earthTarget], ["Spectrum", spectrumTarget], ["Sunset sea", waveTarget]];



let SRCKIND = "sample", SRCSTAMP = 0;
function setTarget(img, name, kind = "photo") {
  SRC = img; SRCNAME = name; SRCKIND = kind; SRCSTAMP++;
  const tc = $("railThumb"), g = tc.getContext("2d"), w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
  const s = Math.max(60 / w, 60 / h); g.fillStyle = "#000"; g.fillRect(0, 0, 60, 60); g.drawImage(img, (60 - w * s) / 2, (60 - h * s) / 2, w * s, h * s);
  $("vImage").textContent = name;
  updateLimits(); drawMaskPreview();
}

/* ==================== filters ==================== */
function applyFilters() {
  ACTIVE = new Uint8Array(LIB.n); ACTIVE_N = 0;
  for (let t = 0; t < LIB.n; t++) {
    if (!S.fam.has(LIB.family[t])) continue;
    if (!S.rec.has(REC_GROUP[LIB.recipe[t]] || "natural")) continue;
    const d = distOf(LIB.mpp[t]); if (d >= 0 && !S.dist.has(DISTS[d][0])) continue;
    const r = LIB.region[t]; if (r >= 0 && !S.reg.has(REGIONS[r][0])) continue;
    ACTIVE[t] = 1; ACTIVE_N++;
  }
  $("filterNote").innerHTML = `<b>${fmt(ACTIVE_N)}</b> of ${fmt(LIB.n)} views of Earth match these choices.`;
  $("vLib").textContent = ACTIVE_N === LIB.n ? `All ${fmt(LIB.n)}` : `${fmt(ACTIVE_N)} views`;
  updateLimits(); checkDirty();
}
function rowsFor(c) { const w = SRC.width || SRC.naturalWidth, h = SRC.height || SRC.naturalHeight; return Math.max(1, Math.round(c * h / w)); }
function maxCols() { const cap = ACTIVE_N * S.maxUse; let c = 160; while (c > 8 && c * rowsFor(c) > cap) c--; return c; }
function rulerFill(id) { const r = $(id), f = $(id + "Fill"); if (f) f.style.width = ((r.value - r.min) / (r.max - r.min) * 100) + "%"; }
function updateLimits() {
  if (!LIB || !SRC || !ACTIVE) return;
  const mx = maxCols(), sl = $("cols");
  sl.max = Math.max(8, mx); if (S.cols > mx) S.cols = Math.max(8, mx); sl.value = S.cols; rulerFill("cols");
  const rows = rowsFor(S.cols), cells = S.cols * rows;
  $("colsOut").textContent = `${S.cols} × ${rows}`; $("vGrid").textContent = `${S.cols} × ${rows}`;
  $("gridNote").innerHTML = mx < 8 ? "Too few views match. Open the library and switch on more themes or regions." :
    `<b>${fmt(cells)}</b> tiles, ${Math.round(cells / Math.max(1, ACTIVE_N) * 100)}% of the views available.` + (mx < 160 ? ` The most without repeats is ${mx} across.` : "");
  $("maxLbl").textContent = `${Math.min(mx, 160)} across`;
  $("gridPresets").querySelectorAll("button").forEach(b => { const v = b.dataset.cols === "max" ? Math.min(mx, 160) : +b.dataset.cols;
    b.disabled = v > mx; b.style.opacity = v > mx ? .4 : 1; b.setAttribute("aria-pressed", S.cols === v); });
}

/* ==================== measuring the photo ==================== */
function measure(img, cols) {
  const rows = rowsFor(cols), N = cols * rows;
  const c = document.createElement("canvas"); c.width = cols * 8; c.height = rows * 8;
  const g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, c.width, c.height);
  const px = g.getImageData(0, 0, c.width, c.height).data, W = c.width;
  const grid = new Float32Array(N * 12), mean = new Float32Array(N * 3), rgb = new Uint8Array(N * 3);
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const ci = r * cols + q; let mr = 0, mg = 0, mb = 0;
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      let R = 0, Gs = 0, B = 0;
      for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) {
        const p = ((r * 8 + sy * 4 + yy) * W + (q * 8 + sx * 4 + xx)) * 4; R += px[p]; Gs += px[p + 1]; B += px[p + 2];
      }
      R /= 16; Gs /= 16; B /= 16; mr += R; mg += Gs; mb += B;
      const l = lab(R, Gs, B), o = ci * 12 + (sy * 2 + sx) * 3; grid[o] = l[0]; grid[o + 1] = l[1]; grid[o + 2] = l[2];
    }
    mr /= 4; mg /= 4; mb /= 4; const l = lab(mr, mg, mb);
    mean[ci * 3] = l[0]; mean[ci * 3 + 1] = l[1]; mean[ci * 3 + 2] = l[2]; rgb[ci * 3] = mr; rgb[ci * 3 + 1] = mg; rgb[ci * 3 + 2] = mb;
  }
  return { cols, rows, N, grid, mean, rgb, px, W };
}
/* the shape: alpha if the image has transparency, otherwise a brightness threshold (Otsu when automatic) */
function shapeMask(T) {
  const n = T.cols * 8 * T.rows * 8, lum = new Uint8Array(n), alpha = new Uint8Array(n); let transparent = 0;
  for (let i = 0; i < n; i++) {
    const p = i * 4; lum[i] = (T.px[p] * 0.299 + T.px[p + 1] * 0.587 + T.px[p + 2] * 0.114) | 0; alpha[i] = T.px[p + 3];
    if (T.px[p + 3] < 200) transparent++;
  }
  const useAlpha = transparent > n * 0.03;
  let thr = S.thr;
  if (!useAlpha && !thr) {
    const hist = new Float64Array(256); lum.forEach(v => hist[v]++);
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0; thr = 128;
    for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += i * hist[i];
      const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; thr = i; } }
  }
  const bit = new Uint8Array(n); let on = 0;
  for (let i = 0; i < n; i++) { let v = useAlpha ? alpha[i] > 128 : lum[i] < thr; if (S.invert) v = !v; bit[i] = v; on += v; }
  // the shape should be the smaller part unless the user swaps it; a dark background would otherwise become the shape
  if (!useAlpha && on > n * 0.62) for (let i = 0; i < n; i++) bit[i] = 1 - bit[i];
  const lo = new Uint32Array(T.N), hi = new Uint32Array(T.N), cnt = new Uint8Array(T.N), W = T.cols * 8;
  for (let r = 0; r < T.rows; r++) for (let q = 0; q < T.cols; q++) {
    const c = r * T.cols + q; let a = 0, b = 0, k2 = 0;
    for (let k = 0; k < 64; k++) { if (bit[(r * 8 + (k >> 3)) * W + q * 8 + (k & 7)]) { if (k < 32) a |= 1 << k; else b |= 1 << (k - 32); k2++; } }
    lo[c] = a >>> 0; hi[c] = b >>> 0; cnt[c] = k2;
  }
  return { lo, hi, cnt, bit, W, H: T.rows * 8, thr: useAlpha ? "transparency" : thr };
}

const LAND_RGB = [196, 170, 118], SEA_RGB = [12, 38, 66];
function twoTone(T, M, land) {
  const L1 = lab(...LAND_RGB), L0 = lab(...SEA_RGB);
  for (let c = 0; c < T.N; c++) {
    const f = M.cnt[c] / 64, k = land ? f : 1 - f;      // share of the cell that is land
    const rgb = [0, 1, 2].map(i => Math.round(SEA_RGB[i] + (LAND_RGB[i] - SEA_RGB[i]) * k));
    const l = [0, 1, 2].map(i => L0[i] + (L1[i] - L0[i]) * k);
    for (let i = 0; i < 3; i++) { T.rgb[c * 3 + i] = rgb[i]; T.mean[c * 3 + i] = l[i]; }
    // the four patches follow the outline inside the cell
    for (let q = 0; q < 4; q++) {
      let on = 0; const sy = q >> 1, sx = q & 1;
      for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) { const kk = (sy * 4 + yy) * 8 + sx * 4 + xx; if (kk < 32 ? (M.lo[c] >>> kk) & 1 : (M.hi[c] >>> (kk - 32)) & 1) on++; }
      const kq = land ? on / 16 : 1 - on / 16;
      for (let i = 0; i < 3; i++) T.grid[c * 12 + q * 3 + i] = L0[i] + (L1[i] - L0[i]) * kq;
    }
  }
}
function drawMaskPreview() {
  if (!SRC) return;
  const T = measure(SRC, 60), M = shapeMask(T), cv = $("maskPrev");
  cv.width = M.W; cv.height = M.H; const g = cv.getContext("2d"), im = g.createImageData(M.W, M.H);
  for (let i = 0; i < M.bit.length; i++) { const on = M.bit[i], p = i * 4, land = S.shapeIs === "land" ? on : !on;
    im.data[p] = land ? 196 : 30; im.data[p + 1] = land ? 176 : 86; im.data[p + 2] = land ? 122 : 122; im.data[p + 3] = 255; }
  g.putImageData(im, 0, 0);
  $("thrOut").textContent = S.thr ? S.thr : (typeof M.thr === "string" ? "from transparency" : `automatic, ${M.thr}`);
}

/* ==================== matching ==================== */
const NL = 10, NA = 14, NB = 14;
const bin = (l, a, b) => [Math.min(NL - 1, Math.max(0, Math.floor(l / 10))), Math.min(NA - 1, Math.max(0, Math.floor((a + 70) / 10))), Math.min(NB - 1, Math.max(0, Math.floor((b + 70) / 10)))];
function neighbours(T, assign, c) {
  const r = Math.floor(c / T.cols), q = c % T.cols, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dq = -1; dq <= 1; dq++) {
    if (!dr && !dq) continue; const rr = r + dr, qq = q + dq;
    if (rr >= 0 && rr < T.rows && qq >= 0 && qq < T.cols) { const a = assign[rr * T.cols + qq]; if (a >= 0) out.push(LIB.parent[a]); }
  }
  return out;
}
function tileDist(T, c, t) {
  if (S.matchBy === "mean") { const dl = LIB.L[t] - T.mean[c * 3], da = LIB.a[t] - T.mean[c * 3 + 1], db = LIB.b[t] - T.mean[c * 3 + 2]; return dl * dl * 1.2 + da * da + db * db; }
  let d = 0; const go = t * 12, co = c * 12;
  for (let m = 0; m < 12; m++) { const e = LIB.G[go + m] - T.grid[co + m]; d += m % 3 === 0 ? e * e * 1.2 : e * e; }
  return d / 4;
}
/* colour matching for a set of cells, among allowed tiles, honouring repeat limits and keeping scenes apart */
async function colourMatch(T, cells, allow, used, assign, orient, natural) {
  const buckets = Array.from({ length: NL * NA * NB }, () => []);
  for (let t = 0; t < LIB.n; t++) if (allow[t]) { const [i, j, k] = bin(LIB.L[t], LIB.a[t], LIB.b[t]); buckets[(i * NA + j) * NB + k].push(t); }
  const rar = new Float32Array(T.N);
  for (const c of cells) { const [i, j, k] = bin(T.mean[c * 3], T.mean[c * 3 + 1], T.mean[c * 3 + 2]); rar[c] = buckets[(i * NA + j) * NB + k].length + Math.random(); }
  const order = natural ? [...cells].sort(() => Math.random() - .5) : [...cells].sort((p, q) => rar[p] - rar[q]);
  const pool = natural ? [...Array(LIB.n).keys()].filter(t => allow[t]).sort(() => Math.random() - .5) : null; let pi = 0;
  let n = 0;
  for (const c of order) {
    const near = S.apart ? neighbours(T, assign, c) : [];
    let best = -1;
    if (natural) {
      for (let tries = 0; tries < pool.length && best < 0; tries++) { const t = pool[(pi + tries) % pool.length]; if (used[t] < S.maxUse && !near.includes(LIB.parent[t])) { best = t; pi = (pi + tries + 1) % pool.length; } }
    } else {
      const [ci, cj, ck] = bin(T.mean[c * 3], T.mean[c * 3 + 1], T.mean[c * 3 + 2]); let bestD = Infinity, seen = 0;
      for (let rad = 0; rad < 14 && (seen < 60 || best < 0); rad++) {
        for (let i = ci - rad; i <= ci + rad; i++) for (let j = cj - rad; j <= cj + rad; j++) for (let k = ck - rad; k <= ck + rad; k++) {
          if (i < 0 || j < 0 || k < 0 || i >= NL || j >= NA || k >= NB) continue;
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj), Math.abs(k - ck)) !== rad) continue;
          const bk = buckets[(i * NA + j) * NB + k];
          for (let s = 0; s < bk.length; s++) {
            const t = bk[s]; if (used[t] >= S.maxUse || near.includes(LIB.parent[t])) continue;
            const d = tileDist(T, c, t) + used[t] * 400; seen++; if (d < bestD) { bestD = d; best = t; }
          }
        }
      }
    }
    if (best >= 0) { used[best]++; assign[c] = best; if (orient) orient[c] = natural && S.rotate ? (Math.random() * 8) | 0 : 0; }
    if (++n % 600 === 0) { stripProgress(0.15 + 0.7 * n / order.length); await tick(); if (CANCEL) throw new Error("cancel"); }
  }
}
async function matchPhoto(T) {
  const used = new Uint8Array(LIB.n), assign = new Int32Array(T.N).fill(-1), orient = new Uint8Array(T.N);
  await colourMatch(T, [...Array(T.N).keys()], ACTIVE, used, assign, orient, false);
  return { assign, orient };
}
/* coastline mode: edge cells take shorelines whose water map fits the outline; inside and outside cells take land or sea */
async function matchShape(T) {
  await ensureWaterMasks();
  status("Tracing the outline with shorelines");
  const M = shapeMask(T), land = S.shapeIs === "land";
  const n = LIB.n, frac = new Float32Array(n), FL = new Uint32Array(n * 8), FH = new Uint32Array(n * 8), nO = S.rotate ? 8 : 1;
  for (let t = 0; t < n; t++) {
    if (!ACTIVE[t]) continue;
    let lo = LIB.wlo[t], hi = LIB.whi[t];
    if (land) { lo = ~lo >>> 0; hi = ~hi >>> 0; }      // compare the shape with the land in each tile
    frac[t] = (pc(lo) + pc(hi)) / 64;
    for (let o = 0; o < nO; o++) { const [a, b] = orientBits(lo, hi, o); FL[t * 8 + o] = a; FH[t * 8 + o] = b; }
  }
  const used = new Uint8Array(n), assign = new Int32Array(T.N).fill(-1), orient = new Uint8Array(T.N);
  const edge = [], inside = [], outside = [];
  for (let c = 0; c < T.N; c++) { const k = M.cnt[c]; if (k >= 58) inside.push(c); else if (k <= 6) outside.push(c); else edge.push(c); }
  // without the photo's colours the shape is drawn in two tones, land against sea, so a word stays legible
  if (!S.shapeColour) twoTone(T, M, land);
  const edgeT = [], inT = new Uint8Array(n), outT = new Uint8Array(n);
  for (let t = 0; t < n; t++) { if (!ACTIVE[t]) continue; const f = frac[t];
    if (f > 0.08 && f < 0.92) edgeT.push(t);
    // the shape takes tiles that are mostly its own kind (land or water), or at least light or dark enough to read as it
    const wet = land ? 1 - f : f;
    if (f >= 0.6 || (land ? LIB.L[t] > 52 && wet < .5 : LIB.L[t] < 34)) inT[t] = 1;
    if (f <= 0.4 || (land ? LIB.L[t] < 34 : LIB.L[t] > 52 && wet < .5)) outT[t] = 1; }
  edge.sort(() => Math.random() - .5);
  let k = 0;
  for (const c of edge) {
    const cf = M.cnt[c] / 64, near = S.apart ? neighbours(T, assign, c) : [];
    let best = -1, bo = 0, bestD = Infinity;
    for (const t of edgeT) {
      if (used[t] >= S.maxUse || Math.abs(frac[t] - cf) > 0.3 || near.includes(LIB.parent[t])) continue;
      for (let o = 0; o < nO; o++) {
        const ham = pc(FL[t * 8 + o] ^ M.lo[c]) + pc(FH[t * 8 + o] ^ M.hi[c]);
        let d = ham * 10 + used[t] * 40;
        { const dl = LIB.L[t] - T.mean[c * 3], da = LIB.a[t] - T.mean[c * 3 + 1], db = LIB.b[t] - T.mean[c * 3 + 2]; d += Math.sqrt(dl * dl + da * da + db * db) * (S.shapeColour ? 0.8 : 0.45); }
        if (d < bestD) { bestD = d; best = t; bo = o; }
      }
    }
    if (best >= 0) { used[best]++; assign[c] = best; orient[c] = bo; }
    if (++k % 120 === 0) { stripProgress(0.1 + 0.5 * k / edge.length); status(`Tracing the outline, ${k} of ${edge.length} edge tiles`); await tick(); if (CANCEL) throw new Error("cancel"); }
  }
  status("Filling land and sea");
  await colourMatch(T, inside, inT, used, assign, orient, false);
  await colourMatch(T, outside, outT, used, assign, orient, false);
  const left = [...Array(T.N).keys()].filter(c => assign[c] < 0);
  if (left.length) await colourMatch(T, left, ACTIVE, used, assign, orient, false);
  return { assign, orient, edges: edge.length };
}



/* ==================== drawing ==================== */
const stage = $("stage"), lens = $("lens"), frame = $("frame"), viewEl = $("view"), orig = $("orig");
function drawOriented(g, img, sx, sy, sw, x, y, s, o) {
  if (!o) { g.drawImage(img, sx, sy, sw, sw, x, y, s, s); return; }
  g.save(); g.translate(x + s / 2, y + s / 2); if (o % 4) g.rotate((o % 4) * Math.PI / 2); if (o >= 4) g.scale(-1, 1);
  g.drawImage(img, sx, sy, sw, sw, -s / 2, -s / 2, s, s); g.restore();
}
function overlay(g, T, c, x, y, s) {
  const col = `rgb(${T.rgb[c * 3]},${T.rgb[c * 3 + 1]},${T.rgb[c * 3 + 2]})`;
  if (S.xfer > 0) { g.globalCompositeOperation = "color"; g.globalAlpha = S.xfer; g.fillStyle = col; g.fillRect(x, y, s, s); }
  if (S.tint > 0) { g.globalCompositeOperation = "source-over"; g.globalAlpha = S.tint; g.fillStyle = col; g.fillRect(x, y, s, s); }
  g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
}
let SCAN = -1;
async function render(P, canvas = stage, px = TH, srcOf = null, onProg = null, animate = false) {
  const T = P.T; canvas.width = T.cols * px; canvas.height = T.rows * px;
  const g = canvas.getContext("2d"); g.imageSmoothingQuality = "high";
  g.fillStyle = S.grout ? S.groutCol : "#000"; g.fillRect(0, 0, canvas.width, canvas.height);
  const gap = S.grout * px / TH, s = px - gap;
  if (srcOf) { await srcOf(g, px, gap, s); return; }
  const need = [...new Set(Array.from(P.assign).filter(a => a >= 0).map(sheetOf))], imgs = new Map(); let done = 0;
  await Promise.all(need.map(sh => loadSheet(sh).then(img => { imgs.set(sh, img); done++; if (onProg) onProg(done / need.length); }).catch(() => {})));
  const put = c => {
    const t = P.assign[c]; if (t < 0 || !imgs.has(sheetOf(t))) return;
    const w = t % per(), x = (c % T.cols) * px + gap / 2, y = Math.floor(c / T.cols) * px + gap / 2;
    drawOriented(g, imgs.get(sheetOf(t)), (w % LIB.tc) * TH, Math.floor(w / LIB.tc) * TH, TH, x, y, s, P.orient[c]);
    overlay(g, T, c, x, y, s);
  };
  if (animate && !REDUCE.matches) {
    // push-broom: like the satellite's scanner, a line sweeps down and the image appears behind it
    const frames = Math.min(48, Math.max(20, T.rows)), rowsPer = T.rows / frames;
    g.fillStyle = "#14181d"; g.fillRect(0, 0, canvas.width, canvas.height);
    let r0 = 0;
    for (let f = 1; f <= frames; f++) {
      const r1 = Math.min(T.rows, Math.round(f * rowsPer));
      for (let r = r0; r < r1; r++) for (let q = 0; q < T.cols; q++) put(r * T.cols + q);
      r0 = r1; SCAN = r1; drawFrame(); await nextFrame();
    }
    SCAN = -1; drawFrame();
  } else for (let c = 0; c < T.N; c++) put(c);
}
/* the space the mosaic may use: below the masthead, above the rail, left of the inspector */
let FITTED = true, INSP_ON = false;
const INSET = 400;
function toolsTop() { return document.querySelector(".tools").getBoundingClientRect().top; }
function pads() {
  if (PRESENT) return MQ.matches ? { l: 10, r: 10, t: 70, b: 70 } : { l: ATLAS_ON && innerWidth >= 1180 ? 276 : 48, r: 48 + (INSP_ON ? INSET : 0), t: 100, b: 84 };
  if (MQ.matches) return { l: 14, r: 14, t: 76, b: innerHeight - toolsTop() + 12 + 70 };   // 70 keeps room for the caption
  return { l: ATLAS_ON && innerWidth >= 1180 ? 276 : 56, r: 80 + (INSP_ON ? INSET : 0), t: 96, b: 66 + 18 + 70 };
}
function fitTarget() {
  const W = viewEl.clientWidth, H = viewEl.clientHeight, p = pads();
  const aw = Math.max(80, W - p.l - p.r), ah = Math.max(80, H - p.t - p.b);
  const s = Math.min(aw / stage.width, ah / stage.height);
  // on phones the free space sits mostly below, which reads as balanced under a masthead
  return { s, x: p.l + (aw - stage.width * s) / 2, y: p.t + (ah - stage.height * s) * (MQ.matches ? 0.36 : 0.5) };
}
function fitView() { if (!stage.width) return; Object.assign(view, fitTarget()); FITTED = true; applyView(); }
function animateView(to, ms = 340) {
  if (REDUCE.matches) { Object.assign(view, to); applyView(); return; }
  const from = { s: view.s, x: view.x, y: view.y }, t0 = performance.now();
  const step = now => { const e = Math.min(1, (now - t0) / ms), f = 1 - Math.pow(1 - e, 3);
    view.s = from.s * Math.pow(to.s / from.s, f); view.x = from.x + (to.x - from.x) * f; view.y = from.y + (to.y - from.y) * f; applyView();
    if (e < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
/* on wide screens the drawer and the dossier share one column on the right; the mosaic moves aside instead of hiding under it */
function syncInsp() {
  const on = !MQ.matches && (!$("drawer").hidden || !$("card").hidden);
  if (on === INSP_ON) return;
  INSP_ON = on; document.body.classList.toggle("insp", on);
  setTimeout(() => moveIndicator(document.querySelector('.sec[aria-expanded="true"]')), 360);
  if (!PLAN || !stage.width || (typeof TOUR !== "undefined" && TOUR.on)) return;
  if (FITTED) animateView(fitTarget()); else animateView({ s: view.s, x: view.x + (on ? -INSET / 2 : INSET / 2), y: view.y });
}
function applyView() {
  const tf = `translate(${view.x}px,${view.y}px) scale(${view.s})`;
  stage.style.transform = tf; orig.style.transform = tf;
  if (COMPARE) placeWipe(); drawFrame(); placeCaption(); scheduleLens();
}

/* the neatline: a map collar with numbered ticks every few tiles, the hover reticle and the scan line */
let HOVER = -1;
function drawFrame() {
  const W = viewEl.clientWidth, H = viewEl.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (frame.width !== Math.round(W * dpr) || frame.height !== Math.round(H * dpr)) { frame.width = W * dpr; frame.height = H * dpr; frame.style.width = W + "px"; frame.style.height = H + "px"; }
  const g = frame.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const T = (PLAN || SHOWN) && (PLAN || SHOWN).T; if (!T || !stage.width) return;
  const cell = TH * view.s, x0 = view.x, y0 = view.y, w = T.cols * cell, h = T.rows * cell, off = MQ.matches ? 6 : 12;
  // the plotting table: registration crosses on the mosaic's own grid, carried out across the whole screen
  if (!MQ.matches) {
    let k = 4; while (k * cell < 90) k *= 2;
    const sp = k * cell, a = 4;
    g.strokeStyle = "rgba(236,232,223,.09)"; g.lineWidth = 1; g.beginPath();
    for (let x = x0 - Math.ceil(x0 / sp) * sp; x < W; x += sp) for (let y = y0 - Math.ceil(y0 / sp) * sp; y < H; y += sp) {
      if (x > x0 - off - 2 && x < x0 + w + off + 2 && y > y0 - off - 2 && y < y0 + h + off + 2) continue;
      const X = Math.round(x) + .5, Y = Math.round(y) + .5; g.moveTo(X - a, Y); g.lineTo(X + a + 1, Y); g.moveTo(X, Y - a); g.lineTo(X, Y + a + 1);
    }
    g.stroke();
  }
  g.strokeStyle = "rgba(236,232,223,.32)"; g.lineWidth = 1;
  g.strokeRect(Math.round(x0 - off) + .5, Math.round(y0 - off) + .5, Math.round(w + off * 2), Math.round(h + off * 2));
  if (!MQ.matches) {
    let step = 1; for (const s of [1, 2, 4, 5, 8, 10, 16, 20, 32, 50, 64]) { step = s; if (s * cell >= 30) break; }
    g.fillStyle = "rgba(160,169,177,.9)"; g.font = "500 10px 'Hanken Grotesk', sans-serif"; g.textAlign = "center"; g.textBaseline = "bottom";
    const hq = HOVER >= 0 ? HOVER % T.cols : -1, hr = HOVER >= 0 ? Math.floor(HOVER / T.cols) : -1;
    for (let q = 0; q <= T.cols; q += step) {
      const x = Math.round(x0 + q * cell) + .5; if (x < -20 || x > W + 20) continue;
      g.beginPath(); g.moveTo(x, y0 - off); g.lineTo(x, y0 - off - 6); g.moveTo(x, y0 + h + off); g.lineTo(x, y0 + h + off + 4); g.stroke();
      if (q < T.cols && q % (step * 2) === 0 && y0 - off - 8 > 50) g.fillText(q + 1, x + cell / 2 * Math.min(1, step), y0 - off - 8);
    }
    g.textAlign = "right"; g.textBaseline = "middle";
    for (let r = 0; r <= T.rows; r += step) {
      const y = Math.round(y0 + r * cell) + .5; if (y < -20 || y > H + 20) continue;
      g.beginPath(); g.moveTo(x0 - off, y); g.lineTo(x0 - off - 6, y); g.moveTo(x0 + w + off, y); g.lineTo(x0 + w + off + 4, y); g.stroke();
      if (r < T.rows && r % (step * 2) === 0 && x0 - off - 10 > 4) g.fillText(r + 1, x0 - off - 10, y + cell / 2 * Math.min(1, step));
    }
    if (hq >= 0 && !TOUR.on) {
      const cx = x0 + hq * cell, cy = y0 + hr * cell;
      g.strokeStyle = "rgba(236,232,223,.22)"; g.setLineDash([2, 4]);
      g.beginPath(); g.moveTo(cx + cell / 2, y0 - off); g.lineTo(cx + cell / 2, cy); g.moveTo(x0 - off, cy + cell / 2); g.lineTo(cx, cy + cell / 2); g.stroke(); g.setLineDash([]);
      g.fillStyle = "#ECE8DF"; g.textAlign = "center"; g.textBaseline = "bottom"; g.font = "600 11px 'Hanken Grotesk', sans-serif";
      g.fillText(hq + 1, cx + cell / 2, y0 - off - 8); g.textAlign = "right"; g.textBaseline = "middle"; g.fillText(hr + 1, x0 - off - 10, cy + cell / 2);
      reticle(g, cx, cy, cell);
    }
  }
  if (TOUR.on && TOUR.cell >= 0) reticle(g, x0 + (TOUR.cell % T.cols) * cell, y0 + Math.floor(TOUR.cell / T.cols) * cell, cell);
  else if (SEL >= 0 && SEL < T.N) reticle(g, x0 + (SEL % T.cols) * cell, y0 + Math.floor(SEL / T.cols) * cell, cell);
  if (SCAN >= 0) {
    const y = y0 + SCAN * cell, gr = g.createLinearGradient(x0, 0, x0 + w, 0);
    BANDS.forEach((b, i) => gr.addColorStop(i / 12, getComputedStyle(document.documentElement).getPropertyValue(b).trim()));
    g.fillStyle = gr; g.fillRect(x0 - off, y - 1, w + off * 2, 2);
    g.fillStyle = "rgba(236,232,223,.07)"; g.fillRect(x0, y, w, Math.min(cell * 3, y0 + h - y));
  }
}
function reticle(g, x, y, s) {
  const k = Math.max(5, Math.min(12, s * .28)), o = 3;
  g.strokeStyle = "#ECE8DF"; g.lineWidth = 1.5; g.beginPath();
  [[x - o, y - o, 1, 1], [x + s + o, y - o, -1, 1], [x - o, y + s + o, 1, -1], [x + s + o, y + s + o, -1, -1]].forEach(([a, b, dx, dy]) => { g.moveTo(a + dx * k, b); g.lineTo(a, b); g.lineTo(a, b + dy * k); });
  g.stroke(); g.lineWidth = 1;
}
function placeCaption() {
  const c = $("caption"); if (!PLAN) { c.hidden = true; return; }
  const mob = MQ.matches, w = PLAN.T.cols * TH * view.s, bottom = view.y + PLAN.T.rows * TH * view.s + (mob ? 18 : 26);
  if (mob ? bottom + 58 > toolsTop() - 4 : bottom + 30 > viewEl.clientHeight - 92) { c.hidden = true; return; }
  c.hidden = false; c.style.top = bottom + "px";
  if (mob) { c.style.left = Math.max(14, view.x) + "px"; c.style.width = Math.min(w, viewEl.clientWidth - 28) + "px"; }
  else {
    const R = viewEl.clientWidth - (INSP_ON ? INSET : 0) - 80, cw = Math.min(R - 20, Math.max(560, w + 24));   // stop short of the zoom buttons
    c.style.width = cw + "px";
    const L0 = ATLAS_ON && !$("atlas").hidden ? 268 : 20;
    c.style.left = Math.max(L0, Math.min(R - cw, view.x + w / 2 - cw / 2)) + "px";
  }
}

/* network. Hugging Face serves 3,000 file requests per visitor every five minutes. When it says stop,
   wait for the window to reset (it tells us how long) instead of leaving tiles empty */
const NET = { waitUntil: 0, strikes: 0, lastOk: 0, base: 15e3, cap: 120e3, stall: 7 * 60e3 };
const BLANK = new Image();
const napMs = ms => new Promise(res => setTimeout(res, ms));
const clock = ms => { const s = Math.ceil(ms / 1000); return s < 60 ? s + " s" : Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
function throttle(hd) {
  const now = Date.now(); if (now < NET.waitUntil) return;
  const m = /;t=(\d+)/.exec((hd && hd.get("ratelimit")) || ""), ra = parseFloat(hd && hd.get("retry-after"));
  const d = m ? (+m[1] + 1) * 1000 : ra > 0 ? ra * 1000 : Math.min(NET.cap, NET.base * 2 ** NET.strikes);
  NET.strikes++; NET.waitUntil = now + Math.min(d, 310e3);
  setTimeout(scheduleLens, NET.waitUntil - now + 100);
}
async function fetchView(t) {
  for (let a = 0; a < 8 && !CANCEL; a++) {
    while (!CANCEL && Date.now() < NET.waitUntil) await napMs(250);
    if (CANCEL || Date.now() - NET.lastOk > NET.stall) return null;
    try {
      const r = await fetch(hiresURL(t));
      if (r.ok) { const b = await createImageBitmap(await r.blob()); NET.lastOk = Date.now(); NET.strikes = 0; return b; }
      if (r.status !== 429 && r.status < 500) return null;
      throttle(r.headers);
    } catch (e) { if (e && e.name === "InvalidStateError") return null; throttle(); }
  }
  return null;
}
function thumbAt(t) { const w = t % per(); return [(w % LIB.tc) * TH, Math.floor(w / LIB.tc) * TH]; }
async function drawThumb(g, t, x, y, s, o) {
  try { const sh = await loadSheet(sheetOf(t)), [sx, sy] = thumbAt(t); drawOriented(g, sh, sx, sy, TH, x, y, s, o); } catch (e) {}
}
async function thumbURL(t) {
  try {
    const sh = await loadSheet(sheetOf(t)), [sx, sy] = thumbAt(t), cv = document.createElement("canvas");
    cv.width = cv.height = TH; cv.getContext("2d").drawImage(sh, sx, sy, TH, TH, 0, 0, TH, TH);
    return cv.toDataURL();
  } catch (e) { return ""; }
}
function posterTime(P) {
  let n = 0; for (let i = 0; i < P.assign.length; i++) if (P.assign[i] >= 0) n++;
  const m = Math.max(1, Math.round((n <= 2900 ? n / 25 : (Math.ceil(n / 2900) - 1) * 300 + 120) / 60));
  return m === 1 ? "about a minute" : `about ${m} minutes`;
}
/* full detail lens */
const HIRES = new Map(); let lensTimer = 0;
function scheduleLens() { clearTimeout(lensTimer); lensTimer = setTimeout(drawLens, 90); }
function hires(t) {
  let img = HIRES.get(t);
  // a view that failed is tried again later, once Hugging Face accepts requests again
  if (img && img.failed && Date.now() >= NET.waitUntil && Date.now() - img.failed > 10e3) { HIRES.delete(t); img = null; }
  if (img) return img;
  if (Date.now() < NET.waitUntil) return BLANK;
  img = new Image(); img.crossOrigin = "anonymous";
  img.onload = () => { NET.lastOk = Date.now(); NET.strikes = 0; scheduleLens(); };
  img.onerror = () => { img.failed = Date.now(); throttle(); };
  img.src = hiresURL(t); HIRES.set(t, img);
  if (HIRES.size > 700) HIRES.delete(HIRES.keys().next().value);
  return img;
}
function drawLens() {
  const W = viewEl.clientWidth, H = viewEl.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  lens.width = W * dpr; lens.height = H * dpr; lens.style.width = W + "px"; lens.style.height = H + "px";
  const g = lens.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  if (!PLAN) return;
  const cell = TH * view.s; if (cell < 44) return;
  const T = PLAN.T;
  const q0 = Math.max(0, Math.floor(-view.x / cell)), q1 = Math.min(T.cols - 1, Math.floor((W - view.x) / cell));
  const r0 = Math.max(0, Math.floor(-view.y / cell)), r1 = Math.min(T.rows - 1, Math.floor((H - view.y) / cell));
  if ((q1 - q0 + 1) * (r1 - r0 + 1) > 500) return;
  const gap = S.grout * cell / TH, s = cell - gap;
  for (let r = r0; r <= r1; r++) for (let q = q0; q <= q1; q++) {
    const c = r * T.cols + q, t = PLAN.assign[c]; if (t < 0) continue;
    const img = hires(t); if (!img.complete || !img.naturalWidth) continue;
    const x = view.x + q * cell + gap / 2, y = view.y + r * cell + gap / 2;
    drawOriented(g, img, 0, 0, img.naturalWidth, x, y, s, PLAN.orient[c]); overlay(g, T, c, x, y, s);
  }
}

/* ==================== build ==================== */
let BUILDING = false, CANCEL = false, statusTimer = 0;
function status(msg, cancellable = false, ttl = 0) {
  clearTimeout(statusTimer); const s = $("status"); s.hidden = !msg; $("statusMsg").textContent = msg || ""; $("statusBtn").hidden = !cancellable;
  if (msg && ttl) statusTimer = setTimeout(() => status(""), ttl);
}
$("statusBtn").addEventListener("click", () => { CANCEL = true; });
async function build() {
  if (!LIB || !SRC || BUILDING) return;
  if (S.cols * rowsFor(S.cols) > ACTIVE_N * S.maxUse) { status("Not enough views match. Use fewer tiles across or open more of the library.", false, 4500); return; }
  BUILDING = true; CANCEL = false; $("build").disabled = true; closeCard(); stopTour(); if (MQ.matches) closeDrawer(); setCompare(false); hideCoach();
  status("Measuring your image", true); stripProgress(0.05); await tick();
  const t0 = performance.now();
  try {
    const T = measure(SRC, S.cols);
    const R = S.shape ? await matchShape(T) : await matchPhoto(T);
    const secs = (performance.now() - t0) / 1000;
    const P = { T, assign: R.assign, orient: R.orient, secs, shape: S.shape, edges: R.edges || 0 };
    status("");
    PLAN = null; SHOWN = P; HOVER = -1; drawLens();
    stage.width = T.cols * TH; stage.height = T.rows * TH; fitView();
    await render(P, stage, TH, null, p => stripProgress(0.85 + 0.15 * p), true);
    PLAN = P; drawOrig(); fitView(); report(P); BUILT_KEY = stateKey(); checkDirty(); drawAtlas(); maybeCoach();
  } catch (e) {
    if (e.message !== "cancel") { console.error(e); status("Matching stopped on an error. Try fewer tiles across.", false, 5000); } else status("");
  }
  stripBusy(false); BUILDING = false; $("build").disabled = false;
}
async function rerender() { if (!PLAN || BUILDING) return; await render(PLAN); drawLens(); }

/* ==================== report ==================== */
let WORLD_BASE = null;
function worldBase(w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
  g.fillStyle = "#1B2026"; g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(160,169,177,.12)"; g.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 30) { const x = Math.round((lon + 180) / 360 * w) + .5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let lat = -60; lat <= 60; lat += 30) { const y = Math.round((90 - lat) / 180 * h) + .5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.fillStyle = "rgba(160,169,177,.32)";
  for (let t = 0; t < LIB.n; t++) { if (Number.isNaN(LIB.lat[t])) continue; g.fillRect((LIB.lon[t] + 180) / 360 * w, (90 - LIB.lat[t]) / 180 * h, 1.4, 1.4); }
  return c;
}
function countUp(el, to, suffix = "") {
  if (REDUCE.matches || typeof to !== "number") { el.textContent = typeof to === "number" ? fmt(to) + suffix : to; return; }
  const t0 = performance.now(), d = 700;
  const step = now => { const k = Math.min(1, (now - t0) / d), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(Math.round(to * e)) + suffix; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
let LAST_REPORT = null;
function report(P) {
  const used = Array.from(P.assign).filter(a => a >= 0), T = P.T;
  const places = new Set(used.map(t => LIB.place[t])), regs = new Set(used.map(t => LIB.region[t]).filter(r => r >= 0));
  const years = used.map(t => LIB.year[t]).filter(Boolean);
  let close = 0, cnt = 0;
  for (let c = 0; c < T.N; c++) { const t = P.assign[c]; if (t < 0) continue; cnt++;
    const dl = LIB.L[t] - T.mean[c * 3], da = LIB.a[t] - T.mean[c * 3 + 1], db = LIB.b[t] - T.mean[c * 3 + 2]; if (Math.sqrt(dl * dl + da * da + db * db) < 12) close++; }
  const fid = P.shape && !S.shapeColour ? null : Math.round(close / Math.max(1, cnt) * 100);
  LAST_REPORT = [["Tiles placed", used.length], ["Different places", places.size], ["World regions", regs.size],
    ["Years of images", years.length ? `${Math.min(...years)} to ${Math.max(...years)}` : "–"],
    ["Tiles close to the photo's colour", fid == null ? "not measured" : fid, "%"], ["Seconds to match", P.secs.toFixed(1)]];
  const fam = {}; used.forEach(t => fam[LIB.family[t]] = (fam[LIB.family[t]] || 0) + 1);
  const bar = $("famBar"), leg = $("legend"); bar.textContent = ""; leg.textContent = "";
  Object.entries(fam).sort((a, b) => b[1] - a[1]).forEach(([f, k]) => {
    const s = document.createElement("span"); s.style.flex = k; s.style.background = famCol(f); bar.append(s);
    const l = document.createElement("span"); l.innerHTML = `<i style="background:${famCol(f)}"></i>`; l.append(famName(f)); const b = document.createElement("b"); b.textContent = Math.round(k / used.length * 100) + "%"; l.append(b); leg.append(l);
  });
  // regions, years and the ends of the mosaic
  const rc = {}; used.forEach(t => { const r = LIB.region[t]; if (r >= 0) rc[r] = (rc[r] || 0) + 1; });
  const rmax = Math.max(1, ...Object.values(rc));
  $("regBars").innerHTML = Object.entries(rc).sort((a, b) => b[1] - a[1]).map(([r, k]) => `<div><span>${REGIONS[r][1]}</span><i style="width:${k / rmax * 100}%"></i><b>${Math.round(k / used.length * 100)}%</b></div>`).join("");
  const yc = {}; years.forEach(y => yc[y] = (yc[y] || 0) + 1); const ys = Object.keys(yc).map(Number).sort(), ymax = Math.max(1, ...Object.values(yc));
  $("yearBars").innerHTML = ys.length ? ys.map(y => `<div title="${fmt(yc[y])} views from ${y}"><i style="height:${yc[y] / ymax * 100}%"></i><span>${String(y).slice(2)}</span></div>`).join("") : "";
  const pos = used.filter(t => !Number.isNaN(LIB.lat[t])), pick = f => pos.reduce((a, t) => f(t, a) ? t : a, pos[0]);
  const ends = $("ends"); ends.textContent = "";
  if (pos.length) [["Northernmost", pick((t, a) => LIB.lat[t] > LIB.lat[a])], ["Southernmost", pick((t, a) => LIB.lat[t] < LIB.lat[a])],
    ["Easternmost", pick((t, a) => LIB.lon[t] > LIB.lon[a])], ["Westernmost", pick((t, a) => LIB.lon[t] < LIB.lon[a])]].forEach(([k, t]) => {
    const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dd.textContent = LIB.place[t].replace(/ · /g, ", ");
    const sm = document.createElement("small"); sm.textContent = fmtPos(LIB.lat[t], LIB.lon[t]); dd.append(sm); ends.append(dt, dd); });
  const uniq = new Set(used).size === used.length;
  $("uniqNote").textContent = (uniq ? "Every tile in this mosaic is used once." : `${fmt(used.length - new Set(used).size)} tiles are repeats, as you allowed.`) +
    (P.shape ? ` ${fmt(P.edges)} tiles trace the outline with real shorelines.` : "");
  const wc = $("worldUsed"), g = wc.getContext("2d"); if (!WORLD_BASE) WORLD_BASE = worldBase(720, 360);
  g.drawImage(WORLD_BASE, 0, 0);
  used.forEach(t => { if (Number.isNaN(LIB.lat[t])) return; g.fillStyle = famCol(LIB.family[t]); g.fillRect((LIB.lon[t] + 180) * 2 - 1.5, (90 - LIB.lat[t]) * 2 - 1.5, 3, 3); });
  $("capTitle").textContent = SRCNAME;
  $("capFacts").innerHTML = `<b>${fmt(used.length)}</b> Sentinel-2 views from <b>${fmt(places.size)}</b> places` + (P.shape ? `, outline drawn with <b>${fmt(P.edges)}</b> shorelines` : "");
  if (DRAWER === "report") fillSheet();
}
function fillSheet() {
  const dl = $("sheet"); dl.textContent = ""; if (!LAST_REPORT) { dl.innerHTML = "<dt>Build a mosaic to see its report</dt><dd></dd>"; return; }
  LAST_REPORT.forEach(([k, v, suf]) => { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dl.append(dt, dd);
    if (typeof v === "number") countUp(dd, v, suf || ""); else { dd.textContent = v; if (!/^\d/.test(v)) dd.className = "w"; } });
}

/* ==================== dossier ==================== */
function fmtPos(lat, lon) { return `${Math.abs(lat).toFixed(3)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(3)}° ${lon >= 0 ? "E" : "W"}`; }
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function fmtDate(d) { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ""); return m ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : d; }
const ARROW = '<svg class="i"><use href="#i-out"/></svg>';
function openCard(c, from) {
  const t = PLAN.assign[c]; if (t < 0) return;
  if (typeof DRAWER !== "undefined" && DRAWER) closeDrawer();
  $("capHint").hidden = true;
  const lat = LIB.lat[t], lon = LIB.lon[t], hasPos = !Number.isNaN(lat);
  const img = $("cardImg"); img.alt = "Sentinel-2 view of " + LIB.place[t];
  // if the full view cannot load, show the thumbnail instead of a broken image
  const toThumb = () => { img.onerror = null; thumbURL(t).then(u => { if (u && SEL === c) img.src = u; }); };
  if (Date.now() < NET.waitUntil) toThumb(); else { img.onerror = () => { throttle(); toThumb(); }; img.src = hiresURL(t); }
  img.parentElement.style.background = `rgb(${PLAN.T.rgb[c * 3]},${PLAN.T.rgb[c * 3 + 1]},${PLAN.T.rgb[c * 3 + 2]})`;
  $("cardTitle").textContent = LIB.place[t].replace(/ · /g, ", ");
  $("cardTurned").hidden = !PLAN.orient[c];
  $("collarL").textContent = hasPos ? fmtPos(lat, lon) : ""; $("collarR").textContent = LIB.mpp[t] ? `${(LIB.mpp[t] * LIB.hr / 1000).toFixed(1)} km across` : "";
  SEL = c; drawFrame(); drawAtlas();
  $("cardFam").innerHTML = `<i style="background:${famCol(LIB.family[t])}"></i>`; $("cardFam").append(famName(LIB.family[t]));
  $("cardRec").textContent = RECIPE_TXT[LIB.recipe[t]] || LIB.recipe[t];
  const rows = [];
  if (LIB.date[t]) rows.push(["Seen on", fmtDate(LIB.date[t]) + (hasPos && seasonOf(lat, LIB.date[t]) ? `, ${seasonOf(lat, LIB.date[t])}` : "")]);
  if (hasPos) rows.push(["Where", (LIB.region[t] >= 0 ? REGIONS[LIB.region[t]][1] + ", " : "") + (lat >= 0 ? "northern" : "southern") + " hemisphere" + (Math.abs(lat) < 23.44 ? ", in the tropics" : Math.abs(lat) > 66.56 ? ", inside the polar circle" : "")]);
  if (hasPos) rows.push(["Coordinates", fmtPos(lat, lon), true]);
  if (LIB.mpp[t]) { const km = LIB.mpp[t] * LIB.hr / 1000; rows.push(["Area shown", `${km.toFixed(1)} by ${km.toFixed(1)} km, ${fmt(Math.round(km * km))} km²`]);
    rows.push(["Detail", `${LIB.mpp[t]} m per pixel` + (LIB.mpp[t] > 10 ? `, reduced from 10 m` : "")]); }
  if (!LIB.credit[t]) rows.push(["Pass", "About 10:30 local solar time, like every Sentinel-2 orbit"]);
  if (LIB.credit[t]) rows.push(["Image", LIB.credit[t]]);
  rows.push(["In the mosaic", `row ${Math.floor(c / PLAN.T.cols) + 1}, column ${c % PLAN.T.cols + 1}`]);
  const dl = $("cardMeta"); dl.textContent = "";
  rows.forEach(([k, v, cp]) => { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dd.textContent = v;
    if (cp) { const b = document.createElement("button"); b.type = "button"; b.className = "cp"; b.title = "Copy coordinates"; b.innerHTML = '<svg class="i"><use href="#i-copy"/></svg>';
      b.addEventListener("click", () => copyText(`${lat.toFixed(5)}, ${lon.toFixed(5)}`, "Coordinates copied")); dd.append(b); }
    dl.append(dt, dd); });
  $("walkPos").textContent = `Row ${Math.floor(c / PLAN.T.cols) + 1}, column ${c % PLAN.T.cols + 1}`;
  const bm = BANDMAP[LIB.recipe[t]], bx = $("cardBands");
  bx.innerHTML = `<h4>${RECIPE_TXT[LIB.recipe[t]] || LIB.recipe[t]}</h4>` + (bm ? bm.map(([v, n, what, nm], i) =>
    `<div class="band"><i style="background:var(${v})"></i><span><b>${["Red", "Green", "Blue"][i]}</b> shows band ${n}, ${what} at ${nm}</span></div>`).join("") :
    `<div class="band"><i style="background:linear-gradient(90deg,var(--b4),var(--b3),var(--b2))"></i><span>A hand-made composite shared on Wikimedia Commons.</span></div>`);
  const wc = $("worldOne"); wc.hidden = !hasPos;
  if (hasPos) { const g = wc.getContext("2d"); if (!WORLD_BASE) WORLD_BASE = worldBase(720, 360); g.drawImage(WORLD_BASE, 0, 0, 640, 320);
    const x = (lon + 180) / 360 * 640, y = (90 - lat) / 180 * 320;
    g.strokeStyle = "rgba(236,232,223,.45)"; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 320); g.moveTo(0, y); g.lineTo(640, y); g.stroke(); g.setLineDash([]);
    g.fillStyle = "#ECE8DF"; g.fillRect(x - 5, y - 5, 10, 10); g.strokeStyle = "#1B2026"; g.lineWidth = 2; g.strokeRect(x - 5, y - 5, 10, 10); g.lineWidth = 1; }
  const zl = $("zoomLoc"); zl.hidden = !hasPos; $("nearNote").textContent = "";
  if (hasPos) {
    const g2 = zl.getContext("2d"), Z = 240, span = 24;           // 24 degrees of longitude around the place
    g2.fillStyle = "#1B2026"; g2.fillRect(0, 0, Z, Z);
    g2.strokeStyle = "rgba(160,169,177,.12)"; for (let k = 0; k <= 4; k++) { g2.beginPath(); g2.moveTo(k * Z / 4 + .5, 0); g2.lineTo(k * Z / 4 + .5, Z); g2.moveTo(0, k * Z / 4 + .5); g2.lineTo(Z, k * Z / 4 + .5); g2.stroke(); }
    let near = 0; const cl = Math.cos(lat * Math.PI / 180);
    for (let u = 0; u < LIB.n; u++) { const la = LIB.lat[u], lo = LIB.lon[u]; if (Number.isNaN(la)) continue;
      const dx = (lo - lon) / span * Z * cl, dy = -(la - lat) / span * Z;
      if (Math.abs(dx) < Z / 2 && Math.abs(dy) < Z / 2) { g2.fillStyle = famCol(LIB.family[u]) + "bb"; g2.fillRect(Z / 2 + dx - 1.5, Z / 2 + dy - 1.5, 3, 3); }
      const km = Math.hypot((lo - lon) * 111.32 * cl, (la - lat) * 110.57); if (km < 300 && u !== t) near++; }
    g2.strokeStyle = "#ECE8DF"; g2.lineWidth = 2; g2.strokeRect(Z / 2 - 8, Z / 2 - 8, 16, 16); g2.lineWidth = 1;
    g2.fillStyle = "#A0A9B1"; g2.font = "500 11px 'Hanken Grotesk', sans-serif"; g2.fillText(`${fmt(Math.round(span * 111.32 * cl / 100) * 100)} km across`, 8, Z - 8);
    $("nearNote").textContent = near ? `The library holds ${fmt(near)} other ${near === 1 ? "view" : "views"} within 300 km of this place.` : "No other view in the library lies within 300 km of this place.";
  }
  const L = $("cardLinks"); L.textContent = "";
  const link = (href, txt) => { const a = document.createElement("a"); a.href = href; a.target = "_blank"; a.rel = "noopener"; a.innerHTML = `<span></span>${ARROW}`; a.firstChild.textContent = txt; L.append(a); };
  if (LIB.page[t]) link(LIB.page[t], "Original on Wikimedia Commons");
  if (hasPos) { link(`https://browser.dataspace.copernicus.eu/?zoom=12&lat=${lat}&lng=${lon}&datasetId=S2_L2A_CDAS${LIB.date[t] ? "&fromTime=" + LIB.date[t] + "T00:00:00.000Z&toTime=" + LIB.date[t] + "T23:59:59.999Z" : ""}`, "Open this day in Copernicus Browser");
    link(`https://www.google.com/maps/@${lat},${lon},12z/data=!3m1!1e3`, "See the place on a map"); }
  const card = $("card"), wasHidden = card.hidden; card.hidden = false; card.scrollTop = 0; syncInsp();
  // the tile grows out of the mosaic into the dossier
  if (from && !REDUCE.matches && img.animate) {
    const to = img.getBoundingClientRect(), sc = from.w / to.width;
    img.animate([{ transform: `translate(${from.x - to.left}px, ${from.y - to.top}px) scale(${sc})` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.7,.1,1)" });
    if (wasHidden) card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
  }
}
function closeCard() { if ($("card").hidden) return; $("card").hidden = true; SEL = -1; drawFrame(); drawAtlas(); syncInsp(); }
$("cardX").addEventListener("click", e => { e.stopPropagation(); closeCard(); });

/* ==================== pan, zoom, tap, hover ==================== */
let drag = null, moved = false, lastTap = 0;
function zoomAt(mx, my, k) { FITTED = false; const ns = Math.min(Math.max(view.s * k, 0.03), 14); view.x = mx - (mx - view.x) * ns / view.s; view.y = my - (my - view.y) * ns / view.s; view.s = ns; applyView(); }
function zoomSmooth(k) {
  const W = viewEl.clientWidth / 2, H = viewEl.clientHeight / 2, from = view.s, t0 = performance.now();
  if (REDUCE.matches) { zoomAt(W, H, k); return; }
  const step = now => { const e = Math.min(1, (now - t0) / 220), f = 1 - Math.pow(1 - e, 3), target = from * Math.pow(k, f); zoomAt(W, H, target / view.s); if (e < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
viewEl.addEventListener("wheel", e => { e.preventDefault(); const r = viewEl.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
const pts = new Map(); let pinch = null;
viewEl.addEventListener("pointerdown", e => {
  if (e.target.closest(".wipe, .caption")) return;
  if (TOUR.on) stopTour();
  viewEl.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = false;
  if (COMPARE && pts.size === 1 && cellAt(e.clientX, e.clientY) >= 0) { WIPING = true; wipeTo(e.clientX); viewEl.classList.add("drag"); return; }
  if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: view.s, x: view.x, y: view.y, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2 }; }
  viewEl.classList.add("drag"); hideHover();
});
viewEl.addEventListener("pointermove", e => {
  if (!pts.has(e.pointerId)) { if (e.pointerType === "mouse") hoverAt(e); return; }
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (WIPING && pts.size === 1) { wipeTo(e.clientX); return; }
  if (pinch && pts.size === 2) {
    const [a, b] = [...pts.values()], r = viewEl.getBoundingClientRect();
    const ns = Math.min(Math.max(pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, 0.03), 14), cx = pinch.cx - r.left, cy = pinch.cy - r.top;
    view.x = cx - (cx - pinch.x) * ns / pinch.s; view.y = cy - (cy - pinch.y) * ns / pinch.s; view.s = ns; moved = true; FITTED = false; applyView();
  } else if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 5) { moved = true; FITTED = false; } view.x = drag.vx + dx; view.y = drag.vy + dy; applyView(); }
});
viewEl.addEventListener("pointerleave", hideHover);
let WIPING = false;
function endPointer(e) {
  pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
  if (WIPING) { if (!pts.size) { WIPING = false; drag = null; viewEl.classList.remove("drag"); } return; }
  if (pts.size === 0) {
    viewEl.classList.remove("drag");
    if (!moved && drag) {
      const now = performance.now();
      if (now - lastTap < 300) { const r = viewEl.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 2.2); lastTap = 0; }
      else { lastTap = now; const c = cellAt(e.clientX, e.clientY); if (c >= 0) { closeDrawer(); openCard(c, cellRect(c)); } else { closeCard(); closeDrawer(); } }
    }
    drag = null;
  }
}
viewEl.addEventListener("pointerup", endPointer); viewEl.addEventListener("pointercancel", endPointer);
function cellAt(cx, cy) {
  if (!PLAN) return -1; const r = viewEl.getBoundingClientRect(), cell = TH * view.s;
  const q = Math.floor((cx - r.left - view.x) / cell), w = Math.floor((cy - r.top - view.y) / cell);
  if (q < 0 || w < 0 || q >= PLAN.T.cols || w >= PLAN.T.rows) return -1;
  return w * PLAN.T.cols + q;
}
function cellRect(c) { const cell = TH * view.s, r = viewEl.getBoundingClientRect(); return { x: r.left + view.x + (c % PLAN.T.cols) * cell, y: r.top + view.y + Math.floor(c / PLAN.T.cols) * cell, w: cell }; }
let hoverRaf = 0;
function hoverAt(e) {
  if (COMPARE) { hideHover(); return; }
  const c = cellAt(e.clientX, e.clientY), tag = $("hoverTag");
  if (c !== HOVER) { HOVER = c; cancelAnimationFrame(hoverRaf); hoverRaf = requestAnimationFrame(() => { drawFrame(); drawAtlas(); }); }
  if (c < 0 || !PLAN) { tag.hidden = true; return; }
  const t = PLAN.assign[c]; if (t < 0) { tag.hidden = true; return; }
  if (tag.dataset.t != t) {
    tag.dataset.t = t; const lat = LIB.lat[t], lon = LIB.lon[t];
    tag.innerHTML = "<b></b><span></span><span></span>"; tag.firstChild.textContent = LIB.place[t].replace(/ · /g, ", ");
    tag.children[1].textContent = `${famName(LIB.family[t])}, ${(RECIPE_TXT[LIB.recipe[t]] || "").toLowerCase()}`;
    tag.children[2].textContent = Number.isNaN(lat) ? "" : fmtPos(lat, lon);
  }
  tag.hidden = false;
  const W = innerWidth, x = e.clientX + 18, y = e.clientY + 18, tw = tag.offsetWidth, th = tag.offsetHeight;
  tag.style.left = (x + tw > W - 10 ? e.clientX - tw - 14 : x) + "px"; tag.style.top = (y + th > innerHeight - 90 ? e.clientY - th - 14 : y) + "px";
}
function hideHover() { $("hoverTag").hidden = true; if (HOVER !== -1) { HOVER = -1; drawFrame(); drawAtlas(); } }

/* ==================== compare ==================== */
let COMPARE = false, wipeX = 0.5;
function drawOrig() { if (!PLAN) return; orig.width = stage.width; orig.height = stage.height; orig.getContext("2d").drawImage(SRC, 0, 0, orig.width, orig.height); }
/* the wipe lives on the mosaic: wipeX is a share of the mosaic's width, so it stays put while you pan and zoom */
function placeWipe() {
  if (!PLAN) return;
  const w = PLAN.T.cols * TH * view.s, h = PLAN.T.rows * TH * view.s, W = viewEl.clientWidth, H = viewEl.clientHeight;
  const x = Math.round(view.x + w * wipeX), top = Math.max(0, view.y), bot = Math.min(H, view.y + h);
  const el = $("wipe"); el.style.left = x + "px"; el.style.top = top + "px"; el.style.height = Math.max(0, bot - top) + "px";
  el.hidden = !COMPARE || x < -30 || x > W + 30;
  orig.style.clipPath = `inset(0 0 0 ${Math.max(0, w * wipeX / view.s)}px)`;
  ["tagL", "tagR"].forEach(id => $(id).style.top = (top + 12) + "px");
  $("tagL").style.left = (x - 12 - $("tagL").offsetWidth) + "px"; $("tagR").style.left = (x + 12) + "px";
  el.setAttribute("aria-valuenow", Math.round(wipeX * 100));
}
function wipeTo(clientX) { if (!PLAN) return; const r = viewEl.getBoundingClientRect(), w = PLAN.T.cols * TH * view.s;
  wipeX = Math.min(1, Math.max(0, (clientX - r.left - view.x) / w)); placeWipe(); }
function setCompare(on) {
  COMPARE = on && !!PLAN; $("btnCompare").setAttribute("aria-pressed", COMPARE);
  ["orig", "wipe", "tagL", "tagR"].forEach(id => $(id).hidden = !COMPARE);
  if (COMPARE) { closeCard(); closeDrawer(); hideHover(); drawOrig(); wipeX = 0.5; placeWipe();
    if (!REDUCE.matches) { const t0 = performance.now(); const sw = now => { const k = Math.min(1, (now - t0) / 900); wipeX = 0.5 + 0.18 * Math.sin(k * Math.PI * 2) * (1 - k); placeWipe(); if (k < 1 && COMPARE) requestAnimationFrame(sw); }; requestAnimationFrame(sw); } }
  $("view").classList.toggle("comparing", COMPARE);
}
$("btnCompare").addEventListener("click", () => setCompare(!COMPARE));
(() => {
  const w = $("wipe"); let on = false;
  w.addEventListener("pointerdown", e => { on = true; w.setPointerCapture(e.pointerId); e.stopPropagation(); });
  w.addEventListener("pointermove", e => { if (on) wipeTo(e.clientX); });
  w.addEventListener("pointerup", () => on = false);
  w.addEventListener("keydown", e => { if (e.key === "ArrowLeft") wipeX = Math.max(0, wipeX - .03); if (e.key === "ArrowRight") wipeX = Math.min(1, wipeX + .03); placeWipe(); e.stopPropagation(); });
})();

/* ==================== tour ==================== */
const TOUR = { on: false, paused: false, list: [], i: 0, cell: -1, timer: 0, anim: 0 };
function pickTour() {
  const T = PLAN.T, picks = [], seenFam = new Map(), seenPlace = new Set();
  for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) {
    const cand = [];
    for (let r = Math.floor(a * T.rows / 3); r < Math.floor((a + 1) * T.rows / 3); r++)
      for (let q = Math.floor(b * T.cols / 4); q < Math.floor((b + 1) * T.cols / 4); q++) { const c = r * T.cols + q, t = PLAN.assign[c]; if (t >= 0 && !seenPlace.has(LIB.place[t])) cand.push(c); }
    if (!cand.length) continue;
    cand.sort((x, y) => (seenFam.get(LIB.family[PLAN.assign[x]]) || 0) - (seenFam.get(LIB.family[PLAN.assign[y]]) || 0) || Math.random() - .5);
    const c = cand[0], t = PLAN.assign[c]; picks.push(c); seenPlace.add(LIB.place[t]); seenFam.set(LIB.family[t], (seenFam.get(LIB.family[t]) || 0) + 1);
  }
  // visit in reading order, snaking, so the camera travels short distances
  return picks.map((c, i) => ({ c, k: Math.floor(i / 4) * 10 + (Math.floor(i / 4) % 2 ? 3 - i % 4 : i % 4) })).sort((a, b) => a.k - b.k).map(o => o.c);
}
function flyTo(c, ms = 1700) {
  FITTED = false;
  return new Promise(res => {
    const T = PLAN.T, W = viewEl.clientWidth, H = viewEl.clientHeight, mob = MQ.matches;
    const areaW = mob ? W : W - 400, areaH = mob ? H * 0.42 : H - 180, cxS = mob ? W / 2 : areaW / 2 + 20, cyS = mob ? 74 + areaH / 2 : 96 + areaH / 2;
    const s1 = Math.min(areaW, areaH) * 0.5 / TH, cx = (c % T.cols + .5) * TH, cy = (Math.floor(c / T.cols) + .5) * TH;
    const a = { s: view.s, cx: (cxS - view.x) / view.s, cy: (cyS - view.y) / view.s }, t0 = performance.now();
    const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    cancelAnimationFrame(TOUR.anim);
    const step = now => {
      const k = REDUCE.matches ? 1 : Math.min(1, (now - t0) / ms), e = ease(k);
      const dip = Math.sin(Math.PI * e) * Math.min(1.1, Math.hypot(cx - a.cx, cy - a.cy) / (TH * 12));   // pull back on long hops
      const s = Math.exp(Math.log(a.s) + (Math.log(s1) - Math.log(a.s)) * e - dip);
      const px = a.cx + (cx - a.cx) * e, py = a.cy + (cy - a.cy) * e;
      view.s = s; view.x = cxS - px * s; view.y = cyS - py * s; applyView();
      if (k < 1) TOUR.anim = requestAnimationFrame(step); else res();
    };
    TOUR.anim = requestAnimationFrame(step);
  });
}
function tourTicks() { $("tourTicks").innerHTML = TOUR.list.map((_, i) => `<i class="${i <= TOUR.i ? "on" : ""}"></i>`).join(""); }
async function tourStep() {
  if (!TOUR.on) return;
  const c = TOUR.list[TOUR.i]; TOUR.cell = c; tourTicks();
  if (MQ.matches) closeCard(); await flyTo(c); if (!TOUR.on) return; openCard(c, cellRect(c)); drawLens();
  clearTimeout(TOUR.timer);
  if (!TOUR.paused) TOUR.timer = setTimeout(() => { TOUR.i = (TOUR.i + 1) % TOUR.list.length; tourStep(); }, 5600);
}
function startTour() {
  if (!PLAN) return; setCompare(false); closeDrawer();
  TOUR.on = true; TOUR.paused = false; TOUR.list = pickTour(); TOUR.i = 0; $("tourbar").hidden = false; $("tourPause").textContent = "Pause"; $("presentbar").hidden = true;
  $("btnTour").setAttribute("aria-pressed", "true"); tourStep();
}
function stopTour() {
  if (!TOUR.on) return; TOUR.on = false; TOUR.cell = -1; clearTimeout(TOUR.timer); cancelAnimationFrame(TOUR.anim);
  $("tourbar").hidden = true; $("btnTour").setAttribute("aria-pressed", "false"); $("presentbar").hidden = !PRESENT; drawFrame();
}
$("btnTour").addEventListener("click", () => TOUR.on ? stopTour() : startTour());
$("tourStop").addEventListener("click", () => { stopTour(); closeCard(); fitView(); });
$("tourNext").addEventListener("click", () => { TOUR.i = (TOUR.i + 1) % TOUR.list.length; tourStep(); });
$("tourPause").addEventListener("click", () => { TOUR.paused = !TOUR.paused; $("tourPause").textContent = TOUR.paused ? "Play" : "Pause"; if (!TOUR.paused) tourStep(); else clearTimeout(TOUR.timer); });

/* ==================== save ==================== */
function download(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
const slug = s => (s || "mosaic").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mosaic";
/* the poster draws every tile from its full 256 pixel view; only mosaics too big for the browser's canvas are scaled down, as little as needed */
function posterPx(T) {
  const small = MQ.matches || /iPhone|iPad|iPod/.test(navigator.userAgent);
  const maxArea = small ? 16e6 : 150e6, maxSide = small ? 4096 : 16000;
  const fromArea = Math.floor(Math.sqrt(maxArea / (T.cols * T.rows * 1.15))), fromSide = Math.floor(maxSide / Math.max(T.cols, T.rows));
  return Math.max(32, Math.min(LIB.hr || 256, fromArea, fromSide));
}
const toBlobP = (cv, type, q) => new Promise(res => { try { cv.toBlob(b => res(b), type, q); } catch (e) { res(null); } });
async function savePoster() {
  const T = PLAN.T, px = posterPx(T);
  const c = document.createElement("canvas"); CANCEL = false;
  const cells = [...Array(T.N).keys()].filter(k => PLAN.assign[k] >= 0);
  let done = 0, thumbs = 0;
  const say = () => { if (CANCEL) return; const w = NET.waitUntil - Date.now(); status(`Gathering full views, ${fmt(done)} of ${fmt(cells.length)}` + (w > 0 ? `. Hugging Face limits downloads, going on in ${clock(w)}` : ""), true); };
  say(); const tick = setInterval(say, 1000); NET.lastOk = Date.now();
  try {
    await render(PLAN, c, px, async (g, px2, gap, s) => {
      let next = 0;
      const worker = async () => {
        while (next < cells.length && !CANCEL) {
          const k = cells[next++], t = PLAN.assign[k];
          const x = (k % T.cols) * px2 + gap / 2, y = Math.floor(k / T.cols) * px2 + gap / 2;
          const bmp = await fetchView(t);
          if (CANCEL) { if (bmp) bmp.close(); return; }
          // a view that will not load falls back to its thumbnail, so the poster never has empty tiles
          if (bmp) { drawOriented(g, bmp, 0, 0, bmp.width, x, y, s, PLAN.orient[k]); bmp.close(); }
          else { thumbs++; await drawThumb(g, t, x, y, s, PLAN.orient[k]); }
          overlay(g, T, k, x, y, s);
          if (++done % 25 === 0) stripProgress(done / cells.length);
        }
      };
      await Promise.all(Array.from({ length: 10 }, worker));
    });
    clearInterval(tick);
    if (CANCEL) { status(""); stripBusy(false); return; }
    status(`Writing the poster, ${fmt(c.width)} by ${fmt(c.height)} pixels`);
    // if the browser cannot encode a canvas this large, step down in size without fetching the views again
    let src = c, blob = null;
    for (let k = 0; k < 4 && !blob; k++) {
      blob = await toBlobP(cartouche(src), "image/jpeg", 0.92);
      if (!blob) { const sm = document.createElement("canvas"); sm.width = Math.round(src.width * .75); sm.height = Math.round(src.height * .75);
        const g2 = sm.getContext("2d"); g2.imageSmoothingQuality = "high"; g2.drawImage(src, 0, 0, sm.width, sm.height); src = sm; }
    }
    if (!blob) throw new Error("encode");
    download(blob, `copernicus-mosaic-${slug(SRCNAME)}-poster.jpg`);
    const ppt = src === c ? px : Math.round(px * src.width / c.width);
    status(`Poster saved, ${ppt} pixels per tile` + (thumbs ? `. ${fmt(thumbs)} of ${fmt(cells.length)} tiles use the small preview because their full view did not load` : ""), false, thumbs ? 9000 : 3500);
    stripBusy(false);
  } catch (e) { clearInterval(tick); console.error(e); status("The poster is too large for this browser. Use fewer tiles across.", false, 5000); stripBusy(false); }
}
function saveCSV() {
  const T = PLAN.T, q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = ["row,column,place,theme,light,date,latitude,longitude,metres_per_pixel,copernicus_browser"];
  for (let c = 0; c < T.N; c++) { const t = PLAN.assign[c]; if (t < 0) continue; const la = LIB.lat[t], lo = LIB.lon[t], ok = !Number.isNaN(la);
    lines.push([Math.floor(c / T.cols) + 1, c % T.cols + 1, q(LIB.place[t]), q(famName(LIB.family[t])), q(RECIPE_TXT[LIB.recipe[t]] || LIB.recipe[t]), LIB.date[t],
      ok ? la.toFixed(5) : "", ok ? lo.toFixed(5) : "", LIB.mpp[t] || "", ok ? q(`https://browser.dataspace.copernicus.eu/?zoom=12&lat=${la}&lng=${lo}`) : ""].join(",")); }
  download(new Blob([lines.join("\n")], { type: "text/csv" }), `copernicus-mosaic-${slug(SRCNAME)}-places.csv`);
}
$("btnSave").addEventListener("click", e => { e.stopPropagation(); const m = $("saveMenu"); m.hidden = !m.hidden; $("btnSave").setAttribute("aria-expanded", !m.hidden);
  if (PLAN && !m.hidden) { const px = posterPx(PLAN.T); $("posterNote").textContent = `${fmt(PLAN.T.cols * px)} by ${fmt(PLAN.T.rows * px)} pixels, ${px === (LIB.hr || 256) ? "every tile at full detail" : px + " pixels per tile"}, ${posterTime(PLAN)}`; }
  if (!m.hidden && !REDUCE.matches) m.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 160, easing: "cubic-bezier(.2,.7,.1,1)" }); });
document.addEventListener("click", e => { if (!e.target.closest(".rel")) { $("saveMenu").hidden = true; $("btnSave").setAttribute("aria-expanded", "false"); } });
$("saveMenu").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b || !PLAN) return; $("saveMenu").hidden = true; $("btnSave").setAttribute("aria-expanded", "false");
  if (b.dataset.x === "quick") cartouche(stage).toBlob(bl => { download(bl, `copernicus-mosaic-${slug(SRCNAME)}.png`); status("Image saved", false, 2500); }, "image/png");
  if (b.dataset.x === "link") openShare();
  if (b.dataset.x === "poster") savePoster();
  if (b.dataset.x === "csv") { saveCSV(); status("List of places saved", false, 2500); }
});
$("btnAbout").addEventListener("click", () => $("about").showModal());

/* ==================== drawers ==================== */
let DRAWER = null;
const TITLES = { image: "Image", grid: "Grid", library: "Library", finish: "Finish", coast: "Coastlines", report: "Report" };
function moveIndicator(btn) {
  const ind = $("indicator");
  if (!btn) { ind.style.opacity = 0; return; }
  const p = $("sections").getBoundingClientRect(), r = btn.getBoundingClientRect();
  ind.style.opacity = 1; ind.style.width = (r.width - 32) + "px"; ind.style.transform = `translateX(${r.left - p.left + 16 + $("sections").scrollLeft}px)`;
}
function openDrawer(name) {
  if (DRAWER === name) { closeDrawer(); return; }
  hideCoach();
  const d = $("drawer"), wasOpen = !d.hidden; DRAWER = name; closeCard();
  document.querySelectorAll(".sec").forEach(b => b.setAttribute("aria-expanded", b.dataset.d === name));
  $("btnReport").setAttribute("aria-pressed", name === "report");
  document.querySelectorAll(".pane").forEach(p => p.hidden = p.dataset.pane !== name);
  $("drawerTitle").textContent = TITLES[name]; d.hidden = false; d.querySelector(".body").scrollTop = 0;
  const btn = document.querySelector(`.sec[data-d="${name}"]`); moveIndicator(btn);
  if (!wasOpen) { d.classList.remove("opening"); void d.offsetWidth; d.classList.add("opening"); }
  syncInsp();
  if (name === "coast") drawMaskPreview();
  if (name === "report") fillSheet();
  if (name === "grid") requestAnimationFrame(() => ["repeats", "matchBy"].forEach(placeKnob));
  if (name === "finish") requestAnimationFrame(() => placeKnob("groutCol"));
  if (name === "coast") requestAnimationFrame(() => placeKnob("shapeIs"));
}
function closeDrawer() {
  if (!DRAWER) return; DRAWER = null; $("drawer").hidden = true; moveIndicator(null);
  document.querySelectorAll(".sec").forEach(b => b.setAttribute("aria-expanded", "false")); $("btnReport").setAttribute("aria-pressed", "false");
  syncInsp();
}
document.querySelectorAll(".sec").forEach(b => b.addEventListener("click", () => openDrawer(b.dataset.d)));
$("btnReport").addEventListener("click", () => openDrawer("report"));
$("capReport").addEventListener("click", () => openDrawer("report"));
$("drawerX").addEventListener("click", closeDrawer);
(() => {   // swipe the sheet down to close it on phones
  const g = $("grabber"), d = $("drawer"); let y0 = 0, on = false;
  g.addEventListener("pointerdown", e => { on = true; y0 = e.clientY; g.setPointerCapture(e.pointerId); });
  g.addEventListener("pointermove", e => { if (on) d.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  const end = e => { if (!on) return; on = false; const dy = e.clientY - y0; d.style.transform = ""; if (dy > 70) closeDrawer(); };
  g.addEventListener("pointerup", end); g.addEventListener("pointercancel", end);
})();

/* ==================== input: file, drop anywhere, paste ==================== */
function useFile(f) {
  if (!f || !f.type.startsWith("image/")) { status("That file is not an image. Use a JPG, PNG, WebP or GIF.", false, 3500); return; }
  const img = new Image();
  img.onload = () => { setTarget(img, f.name.replace(/\.[^.]+$/, "")); S.shapeColour = true; $("shapeColour").checked = true; build(); };
  img.onerror = () => status("That image could not be read. Try another file.", false, 3500);
  img.src = URL.createObjectURL(f);
}
$("file").addEventListener("change", e => useFile(e.target.files[0]));
$("drop").addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } });
let dragDepth = 0;
window.addEventListener("dragenter", e => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); dragDepth++; $("dropzone").hidden = false; } });
window.addEventListener("dragover", e => e.preventDefault());
window.addEventListener("dragleave", () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $("dropzone").hidden = true; });
window.addEventListener("drop", e => { e.preventDefault(); dragDepth = 0; $("dropzone").hidden = true; const f = e.dataTransfer?.files?.[0]; if (f) useFile(f); });
window.addEventListener("paste", e => { const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith("image/")); if (it) useFile(it.getAsFile()); });
async function useWord() {
  const w = $("wordIn").value.trim() || "Copernicus";
  try { await document.fonts.load('800 300px "Big Shoulders Display"'); } catch (e) {}
  setTarget(wordTarget(w), w, "word");
  S.shape = true; $("shapeOn").checked = true; S.shapeColour = false; $("shapeColour").checked = false; updateRail(); build();
}
$("wordGo").addEventListener("click", useWord);
$("wordIn").addEventListener("keydown", e => { if (e.key === "Enter") useWord(); });

/* ==================== controls ==================== */
function placeKnob(id) {
  const el = $(id), b = el.querySelector("button[aria-pressed=true]"), k = el.querySelector(".knob"); if (!b || !k) return;
  k.style.width = b.offsetWidth + "px"; k.style.transform = `translateX(${b.offsetLeft}px)`;
}
function seg(id, key, attr, after) {
  $(id).addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    $(id).querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); placeKnob(id);
    const v = b.dataset[attr]; S[key] = isNaN(+v) || v.startsWith("#") ? v : +v; after && after(); updateRail();
  });
}
seg("repeats", "maxUse", "k", () => updateLimits());
seg("matchBy", "matchBy", "m");
seg("groutCol", "groutCol", "g", rerender);
seg("shapeIs", "shapeIs", "s", drawMaskPreview);
$("apart").addEventListener("change", e => S.apart = e.target.checked);
$("cols").addEventListener("input", e => { S.cols = +e.target.value; updateLimits(); });
$("cols").addEventListener("change", build);
const live = (id, key, out, scale, fmtv) => {
  $(id).addEventListener("input", e => { S[key] = e.target.value * scale; $(out).textContent = fmtv(e.target.value); rulerFill(id); updateRail(); });
  $(id).addEventListener("change", rerender);
};
live("tint", "tint", "tintOut", 0.01, v => v + "%");
live("xfer", "xfer", "xferOut", 0.01, v => v + "%");
live("grout", "grout", "groutOut", 1, v => +v ? `${v} of 32` : "None");
$("thr").addEventListener("input", e => { S.thr = +e.target.value; rulerFill("thr"); drawMaskPreview(); });
$("invert").addEventListener("change", e => { S.invert = e.target.checked; drawMaskPreview(); });
$("rotate").addEventListener("change", e => S.rotate = e.target.checked);
$("shapeColour").addEventListener("change", e => S.shapeColour = e.target.checked);
$("shapeOn").addEventListener("change", e => { S.shape = e.target.checked; updateRail(); });
$("build").addEventListener("click", build);
function updateRail() {
  checkDirty();
  $("vFinish").textContent = S.xfer > 0 ? `Hues ${Math.round(S.xfer * 100)}%` : S.tint > 0 ? `Wash ${Math.round(S.tint * 100)}%` : "Pure";
  $("vCoast").innerHTML = S.shape ? `On<span class="dot"></span>` : "Off";
}
function listSet(box, items, set, counts, colour) {
  const el = $(box); el.textContent = ""; const max = Math.max(1, ...items.map(([k]) => counts[k] || 0));
  items.forEach(([key, label]) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "row"; b.dataset.k = key; b.setAttribute("aria-pressed", set.has(key));
    b.innerHTML = `<span class="ck"></span><span class="sw" style="background:${colour ? colour(key) : "transparent"}"></span><span class="nm"></span><span class="hist"><i style="width:${Math.max(3, (counts[key] || 0) / max * 100)}%"></i></span><span class="n">${fmt(counts[key] || 0)}</span>`;
    b.querySelector(".nm").textContent = label;
    b.addEventListener("click", () => { if (set.has(key)) { if (set.size > 1) set.delete(key); } else set.add(key); b.setAttribute("aria-pressed", set.has(key)); applyFilters(); markLook(); });
    el.append(b);
  });
}
function buildLists() {
  const famCount = {}, recCount = {}, distCount = {}, regCount = {};
  for (let t = 0; t < LIB.n; t++) {
    famCount[LIB.family[t]] = (famCount[LIB.family[t]] || 0) + 1;
    const g = REC_GROUP[LIB.recipe[t]] || "natural"; recCount[g] = (recCount[g] || 0) + 1;
    const d = distOf(LIB.mpp[t]); if (d >= 0) distCount[DISTS[d][0]] = (distCount[DISTS[d][0]] || 0) + 1;
    const r = LIB.region[t]; if (r >= 0) regCount[REGIONS[r][0]] = (regCount[REGIONS[r][0]] || 0) + 1;
  }
  const fams = Object.keys(famCount).sort((a, b) => famCount[b] - famCount[a]); fams.forEach(f => S.fam.add(f)); ALL.fam = fams;
  ALL.rec = REC_GROUPS.map(r => r[0]).filter(k => recCount[k]); ALL.dist = DISTS.map(d => d[0]).filter(k => distCount[k]); ALL.reg = REGIONS.map(r => r[0]).filter(k => regCount[k]);
  listSet("famList", fams.map(f => [f, famName(f)]), S.fam, famCount, famCol);
  listSet("recList", REC_GROUPS.filter(([k]) => recCount[k]), S.rec, recCount, k => ({ natural: "linear-gradient(90deg,var(--b4),var(--b3),var(--b2))", infrared: "linear-gradient(90deg,var(--b8),var(--b4),var(--b3))", swir: "linear-gradient(90deg,var(--b12),var(--b8a),var(--b4))", urban: "linear-gradient(90deg,var(--b12),var(--b11),var(--b4))" })[k]);
  $("distField").hidden = !Object.keys(distCount).length;
  listSet("distList", DISTS.filter(([k]) => distCount[k]), S.dist, distCount);
  listSet("regList", REGIONS.filter(([k]) => regCount[k]), S.reg, regCount);
}
$("famAll").addEventListener("click", () => { new Set(LIB.family).forEach(f => S.fam.add(f)); $("famList").querySelectorAll(".row").forEach(c => c.setAttribute("aria-pressed", "true")); applyFilters(); markLook(); });

/* keyboard */
document.addEventListener("keydown", e => {
  if (e.target.matches("input, textarea") || document.querySelector("dialog[open]")) return;
  if (e.key.startsWith("Arrow") && !$("card").hidden && PLAN) { e.preventDefault();
    walk(e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0, e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0); return; }
  if (e.key === " " && !e.repeat && PLAN && !e.target.closest("button")) { e.preventDefault(); peek(true); return; }
  if (e.key === "?") { $("keys").showModal(); return; }
  if (e.key.toLowerCase() === "p") { setPresent(!PRESENT); return; }
  if (e.key.toLowerCase() === "b") { build(); return; }
  if (e.key === "+" || e.key === "=") zoomSmooth(1.5);
  else if (e.key === "-") zoomSmooth(1 / 1.5);
  else if (e.key === "0") fitView();
  else if (e.key.toLowerCase() === "c") setCompare(!COMPARE);
  else if (e.key.toLowerCase() === "t") TOUR.on ? stopTour() : startTour();
  else if (e.key === "Escape") { stopTour(); closeCard(); closeDrawer(); setCompare(false); if (PRESENT) setPresent(false); }
});
document.addEventListener("keyup", e => { if (e.key === " ") peek(false); });
$("zIn").addEventListener("click", () => zoomSmooth(1.5)); $("zOut").addEventListener("click", () => zoomSmooth(1 / 1.5)); $("zFit").addEventListener("click", fitView);
let rz = 0; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (PLAN) fitView(); if (DRAWER) { const n = DRAWER; DRAWER = null; openDrawer(n); } }, 120); });
MQ.addEventListener("change", () => { syncInsp(); PLAN && fitView(); });

/* samples */
(() => {
  const box = $("samples");
  SAMPLES.forEach(([name, fn]) => {
    const img = fn(), b = document.createElement("button"); b.type = "button"; b.className = "sample";
    const cv = document.createElement("canvas"); cv.width = cv.height = 120; const g = cv.getContext("2d");
    const s = Math.max(120 / img.width, 120 / img.height); g.drawImage(img, (120 - img.width * s) / 2, (120 - img.height * s) / 2, img.width * s, img.height * s);
    b.append(cv, name); b.addEventListener("click", () => { setTarget(img, name, "sample"); S.shape = false; $("shapeOn").checked = false; S.shapeColour = true; $("shapeColour").checked = true; updateRail(); build(); });
    box.append(b);
  });
})();

/* ==================== looks, grid presets, rebuild state ==================== */
const ALL = { fam: [], rec: [], dist: [], reg: [] };
const LOOKS = [
  ["all", "All of Earth", {}], ["natural", "Natural colour", { rec: ["natural"] }], ["glow", "Infrared glow", { rec: ["infrared", "swir", "urban"] }],
  ["water", "Water and ice", { fam: ["coasts", "deltas", "ice"] }], ["dry", "Dry lands", { fam: ["deserts", "mountains", "landscape"] }], ["people", "Where people live", { fam: ["cities", "agriculture"] }]
];
let LOOK = "all";
function setLook(k) {
  const L = (LOOKS.find(x => x[0] === k) || LOOKS[0])[2];
  for (const key of ["fam", "rec", "dist", "reg"]) { const want = (L[key] || ALL[key]).filter(v => ALL[key].includes(v)); S[key].clear(); (want.length ? want : ALL[key]).forEach(v => S[key].add(v)); }
  ["famList", "recList", "distList", "regList"].forEach((id, i) => $(id).querySelectorAll(".row").forEach(r => r.setAttribute("aria-pressed", S[["fam", "rec", "dist", "reg"][i]].has(r.dataset.k))));
  LOOK = k; applyFilters(); markLook(k);
}
function markLook(k = null) { LOOK = k; $("looks").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.k === LOOK)); }
async function buildLooks() {
  const box = $("looks"); box.textContent = "";
  let img = null; try { img = await loadSheet(0); } catch (e) {}
  const inSheet = Math.min(per(), LIB.n);
  LOOKS.forEach(([k, name, L]) => {
    const b = document.createElement("button"); b.type = "button"; b.dataset.k = k; b.setAttribute("aria-pressed", k === LOOK);
    const cv = document.createElement("canvas"); cv.width = 240; cv.height = 40; const g = cv.getContext("2d"); g.fillStyle = "#14181d"; g.fillRect(0, 0, 240, 40);
    if (img) { let n = 0; for (let t = 0; t < inSheet && n < 6; t++) {
      if (L.fam && !L.fam.includes(LIB.family[t])) continue; if (L.rec && !L.rec.includes(REC_GROUP[LIB.recipe[t]] || "natural")) continue;
      if (t % 7 !== (k.length % 7) && n < 6 && t < inSheet - 60) continue;          // spread the picks through the sheet
      const w = t % per(); g.drawImage(img, (w % LIB.tc) * TH, Math.floor(w / LIB.tc) * TH, TH, TH, n * 40, 0, 40, 40); n++; } }
    b.append(cv); const nb = document.createElement("b"); nb.textContent = name; b.append(nb);
    b.addEventListener("click", () => setLook(k)); box.append(b);
  });
}
$("gridPresets").addEventListener("click", e => { const b = e.target.closest("button"); if (!b || b.disabled) return;
  S.cols = b.dataset.cols === "max" ? Math.min(160, maxCols()) : +b.dataset.cols; updateLimits(); build(); });
let BUILT_KEY = "";
function stateKey() { return JSON.stringify([SRCSTAMP, S.cols, S.maxUse, S.matchBy, S.apart, [...S.fam].sort(), [...S.rec].sort(), [...S.dist].sort(), [...S.reg].sort(),
  S.shape, S.shapeIs, S.thr, S.invert, S.rotate, S.shapeColour]); }
function checkDirty() {
  const st = !!PLAN && !BUILDING && stateKey() !== BUILT_KEY, b = $("build"); if (!b) return;
  b.classList.toggle("stale", st); b.querySelector(".lbl").textContent = st ? "Rebuild mosaic" : "Build mosaic";
  b.title = st ? "Your changes apply when you build again (B)" : "Build the mosaic (B)";
}
$("drawer").addEventListener("change", () => setTimeout(checkDirty)); $("drawer").addEventListener("click", () => setTimeout(checkDirty));

/* ==================== walking the mosaic ==================== */
let SEL = -1;
function walk(dr, dq) {
  if (SEL < 0 || !PLAN) return; const T = PLAN.T;
  let r = Math.floor(SEL / T.cols) + dr, q = SEL % T.cols + dq;
  if (q < 0) { q = T.cols - 1; r--; } if (q >= T.cols) { q = 0; r++; }
  r = (r + T.rows) % T.rows;
  const c = r * T.cols + q; openCard(c, null); ensureVisible(c);
  const img = $("cardImg"); if (!REDUCE.matches && img.animate) img.animate([{ opacity: .35 }, { opacity: 1 }], { duration: 220 });
}
function ensureVisible(c) {
  const cell = TH * view.s, x = view.x + (c % PLAN.T.cols) * cell, y = view.y + Math.floor(c / PLAN.T.cols) * cell, p = pads();
  const W = viewEl.clientWidth - (INSP_ON ? INSET : 0), H = viewEl.clientHeight;
  if (x >= p.l - 4 && x + cell <= W - 24 && y >= p.t - 4 && y + cell <= H - p.b + 40) return;
  animateView({ s: view.s, x: view.x + ((p.l + W - 80) / 2 - (x + cell / 2)), y: view.y + ((p.t + H - p.b) / 2 - (y + cell / 2)) }, 300); FITTED = false;
}
$("walkPrev").addEventListener("click", () => walk(0, -1)); $("walkNext").addEventListener("click", () => walk(0, 1));
(() => {   // swipe the picture sideways to move to the next tile
  const pic = document.querySelector(".dossier .pic"); let x0 = null;
  pic.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; x0 = e.clientX; });
  pic.addEventListener("pointerup", e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 50) walk(0, dx < 0 ? 1 : -1); });
})();
function seasonOf(lat, date) {
  const m = parseInt((date || "").slice(5, 7)); if (!m || Number.isNaN(lat)) return "";
  if (Math.abs(lat) < 23.44) return "";
  const north = ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"][m - 1];
  const flip = { winter: "summer", summer: "winter", spring: "autumn", autumn: "spring" };
  return (lat >= 0 ? north : flip[north]) + " there";
}

/* ==================== the atlas: where every tile comes from ==================== */
let ATLAS_ON = true, ATLAS_LAYER = null;
function drawAtlas() {
  const fig = $("atlas"); if (!PLAN || !LIB) { fig.hidden = true; $("atlasShow").hidden = true; return; }
  fig.hidden = !ATLAS_ON; $("atlasShow").hidden = ATLAS_ON || MQ.matches; if (!ATLAS_ON) return;
  const cv = $("atlasMap"), g = cv.getContext("2d"), W = cv.width, H = cv.height;
  if (!ATLAS_LAYER || ATLAS_LAYER.plan !== PLAN) {
    const c = document.createElement("canvas"); c.width = W; c.height = H; const q = c.getContext("2d");
    if (!WORLD_BASE) WORLD_BASE = worldBase(720, 360); q.drawImage(WORLD_BASE, 0, 0, W, H);
    for (let k = 0; k < PLAN.T.N; k++) { const t = PLAN.assign[k]; if (t < 0 || Number.isNaN(LIB.lat[t])) continue;
      q.fillStyle = famCol(LIB.family[t]); q.fillRect((LIB.lon[t] + 180) / 360 * W - 1.5, (90 - LIB.lat[t]) / 180 * H - 1.5, 3, 3); }
    ATLAS_LAYER = { plan: PLAN, c };
    const used = Array.from(PLAN.assign).filter(a => a >= 0);
    $("atlasCap").innerHTML = `<b>${fmt(new Set(used.map(t => LIB.place[t])).size)}</b> places, <b>${new Set(used.map(t => LIB.region[t]).filter(r => r >= 0)).size}</b> regions`;
  }
  g.drawImage(ATLAS_LAYER.c, 0, 0);
  const c = HOVER >= 0 ? HOVER : SEL >= 0 ? SEL : TOUR.on ? TOUR.cell : -1, t = c >= 0 ? PLAN.assign[c] : -1;
  if (t >= 0 && !Number.isNaN(LIB.lat[t])) {
    const x = (LIB.lon[t] + 180) / 360 * W, y = (90 - LIB.lat[t]) / 180 * H;
    g.fillStyle = "rgba(27,32,38,.45)"; g.fillRect(0, 0, W, H); g.drawImage(ATLAS_LAYER.c, x - 40, y - 20, 80, 40, x - 40, y - 20, 80, 40);
    g.strokeStyle = "rgba(236,232,223,.55)"; g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.setLineDash([]);
    g.strokeStyle = "#ECE8DF"; g.lineWidth = 2; g.strokeRect(x - 7, y - 7, 14, 14); g.fillStyle = "#ECE8DF"; g.fillRect(x - 2, y - 2, 4, 4);
  }
}
$("atlasX").addEventListener("click", () => { ATLAS_ON = false; try { localStorage.setItem("cm_atlas", "0"); } catch (e) {} drawAtlas(); if (FITTED) fitView(); });
$("atlasShow").addEventListener("click", () => { ATLAS_ON = true; try { localStorage.setItem("cm_atlas", "1"); } catch (e) {} drawAtlas(); if (FITTED) fitView(); });
$("atlasMap").addEventListener("click", () => openDrawer("report"));
try { if (localStorage.getItem("cm_atlas") === "0") ATLAS_ON = false; } catch (e) {}

/* ==================== saved images carry a caption, the numbers and the map ==================== */
function cartouche(src) {
  if (!$("cartOn").checked || !PLAN) return src;
  const W = src.width, band = Math.max(180, Math.round(W * 0.13)), pad = Math.round(band * 0.16);
  const c = document.createElement("canvas"); c.width = W; c.height = src.height + band; const g = c.getContext("2d");
  g.fillStyle = "#1B2026"; g.fillRect(0, 0, W, c.height); g.drawImage(src, 0, 0);
  const y0 = src.height, mapH = band - pad * 2, mapW = mapH * 2, mx = W - pad - mapW, textW = mx - pad * 2;
  const used = Array.from(PLAN.assign).filter(a => a >= 0), places = new Set(used.map(t => LIB.place[t])).size;
  const fit = (txt, size, weight, family) => { let z = size; do { g.font = `${weight} ${z}px ${family}`; z--; } while (g.measureText(txt).width > textW && z > 8); };
  g.textBaseline = "alphabetic"; g.fillStyle = "#ECE8DF";
  fit(SRCNAME, Math.round(band * 0.3), 800, '"Big Shoulders Display", "Arial Narrow", sans-serif'); g.fillText(SRCNAME, pad, y0 + band * 0.4);
  const cs = getComputedStyle(document.documentElement), sw = Math.min(textW, band * 1.5), sh = Math.max(3, band * 0.022);
  BANDS.forEach((b, i) => { g.fillStyle = cs.getPropertyValue(b).trim(); g.fillRect(pad + i * sw / 13, y0 + band * 0.48, sw / 13 - Math.max(1, sh * .4), sh); });
  const facts = `${fmt(used.length)} Sentinel-2 views of ${fmt(places)} places on Earth`;
  g.fillStyle = "#ECE8DF"; fit(facts, Math.round(band * 0.1), 500, '"Hanken Grotesk", sans-serif'); g.fillText(facts, pad, y0 + band * 0.66);
  const cred = "Contains modified Copernicus Sentinel data. Made with Copernicus Mosaic.";
  g.fillStyle = "#A0A9B1"; fit(cred, Math.round(band * 0.07), 400, '"Hanken Grotesk", sans-serif'); g.fillText(cred, pad, y0 + band * 0.84);
  if (ATLAS_LAYER && ATLAS_LAYER.plan === PLAN) { g.drawImage(ATLAS_LAYER.c, mx, y0 + pad, mapW, mapH); }
  g.strokeStyle = "rgba(236,232,223,.3)"; g.lineWidth = Math.max(1, band / 150); g.strokeRect(mx + .5, y0 + pad + .5, mapW, mapH);
  return c;
}

/* ==================== present ==================== */
let PRESENT = false, idleTimer = 0;
function setPresent(on) {
  if (on && !PLAN) return; PRESENT = on;
  document.body.classList.toggle("present", on); $("presentbar").hidden = !on || TOUR.on; $("btnPresent").setAttribute("aria-pressed", on);
  if (on) { closeDrawer(); closeCard(); hideHover(); hideCoach(); const el = document.documentElement;
    if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {}); wake(); }
  else { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); document.body.classList.remove("idle-cursor"); }
  setTimeout(() => { syncInsp(); fitView(); }, 160);
}
function wake() { if (!PRESENT) return; $("presentbar").classList.remove("idle"); document.body.classList.remove("idle-cursor"); clearTimeout(idleTimer);
  idleTimer = setTimeout(() => { $("presentbar").classList.add("idle"); document.body.classList.add("idle-cursor"); }, 2600); }
document.addEventListener("pointermove", wake);
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && PRESENT) setPresent(false); else setTimeout(fitView, 120); });
$("btnPresent").addEventListener("click", () => setPresent(!PRESENT));
$("pbTour").addEventListener("click", () => startTour()); $("pbCompare").addEventListener("click", () => setCompare(!COMPARE)); $("pbExit").addEventListener("click", () => setPresent(false));

/* ==================== hold space to see the photo ==================== */
let PEEK = false;
function peek(on) {
  if (on === PEEK || !PLAN) return; PEEK = on;
  if (on) { drawOrig(); orig.hidden = false; orig.style.clipPath = "none"; $("peekTag").hidden = false; if (!REDUCE.matches) orig.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 }); }
  else { $("peekTag").hidden = true; if (COMPARE) placeWipe(); else orig.hidden = true; }
}
window.addEventListener("blur", () => peek(false));

/* ==================== first visit ==================== */
let COACHED = false;
function hideCoach() { $("coach").hidden = true; }
function maybeCoach() {
  let seen = COACHED; try { seen = seen || localStorage.getItem("cm_coach") === "1"; } catch (e) {}
  if (seen || PRESENT || QS.get("nocoach") || QS.has("embed")) return; COACHED = true;
  const r = document.querySelector('.sec[data-d="image"]').getBoundingClientRect(), co = $("coach");
  if (!MQ.matches) co.style.left = Math.max(20, r.left) + "px"; else co.style.left = "";
  co.hidden = false; if (!REDUCE.matches) co.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.2,.7,.1,1)" });
}
function coachDone() { hideCoach(); try { localStorage.setItem("cm_coach", "1"); } catch (e) {} }
$("coachPick").addEventListener("click", () => { coachDone(); $("file").click(); });
$("coachLater").addEventListener("click", coachDone);

/* ==================== links ==================== */
function copyText(txt, ok) {
  const done = () => status(ok, false, 2200);
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => fallbackCopy(txt, done)); else fallbackCopy(txt, done);
}
function fallbackCopy(txt, done) { const i = document.createElement("textarea"); i.value = txt; i.style.position = "fixed"; i.style.opacity = 0; document.body.append(i); i.select();
  try { document.execCommand("copy"); done(); } catch (e) { status("Select the text and copy it", false, 2500); } i.remove(); }
function shareURL() {
  const q = new URLSearchParams();
  if (SRCKIND === "word") q.set("w", SRCNAME); else if (SRCKIND === "sample") q.set("s", SRCNAME);
  q.set("c", S.cols); if (S.maxUse > 1) q.set("r", S.maxUse); if (S.matchBy !== "grid") q.set("m", S.matchBy); if (!S.apart) q.set("a", "0");
  for (const k of ["fam", "rec", "dist", "reg"]) if (S[k].size < ALL[k].length) q.set(k, [...S[k]].join("."));
  if (Math.round(S.tint * 100) !== 10) q.set("tint", Math.round(S.tint * 100)); if (S.xfer) q.set("hue", Math.round(S.xfer * 100));
  if (S.grout) { q.set("gap", S.grout); if (S.groutCol !== "#101317") q.set("gc", "paper"); }
  if (S.shape && SRCKIND !== "word") { q.set("coast", S.shapeIs); if (S.invert) q.set("inv", 1); if (S.thr) q.set("thr", S.thr); if (S.shapeColour) q.set("sc", 1); }
  if (S.shape && SRCKIND === "word" && S.shapeIs !== "land") q.set("coast", S.shapeIs);
  if (!S.rotate) q.set("rot", 0); if (QS.get("base")) q.set("base", QS.get("base"));
  const base = /\.hf\.space$/.test(location.hostname) ? "https://huggingface.co/spaces/MCbrallo/copernicus-mosaic" : location.origin + location.pathname;
  return base + "?" + q.toString();
}
function openShare() {
  const u = shareURL(); $("shareURL").value = u;
  $("shareNote").textContent = SRCKIND === "photo" ? "Your own photo never leaves your device, so the link opens these settings with the Earth sample. Words and samples travel with the link." : "The link opens the same image and settings.";
  $("share").showModal(); $("shareURL").select();
}
$("shareCopy").addEventListener("click", () => { copyText($("shareURL").value, "Link copied"); $("share").close(); });
async function readLink() {
  const q = QS; if (![...q.keys()].some(k => k !== "base" && k !== "v" && k !== "nocoach" && k !== "embed")) return;
  const list = k => (q.get(k) || "").split(".").filter(Boolean);
  for (const k of ["fam", "rec", "dist", "reg"]) if (q.get(k)) { const v = list(k).filter(x => ALL[k].includes(x)); if (v.length) { S[k].clear(); v.forEach(x => S[k].add(x)); } }
  ["famList", "recList", "distList", "regList"].forEach((id, i) => $(id).querySelectorAll(".row").forEach(r => r.setAttribute("aria-pressed", S[["fam", "rec", "dist", "reg"][i]].has(r.dataset.k))));
  if (q.get("r")) S.maxUse = +q.get("r") || 1; if (q.get("m")) S.matchBy = q.get("m"); if (q.get("a") === "0") S.apart = false;
  if (q.get("tint")) S.tint = +q.get("tint") / 100; if (q.get("hue")) S.xfer = +q.get("hue") / 100; if (q.get("gap")) S.grout = +q.get("gap"); if (q.get("gc") === "paper") S.groutCol = "#ECE8DF";
  if (q.get("rot") === "0") S.rotate = false;
  if (q.get("w")) { try { await document.fonts.load('800 300px "Big Shoulders Display"'); } catch (e) {} setTarget(wordTarget(q.get("w")), q.get("w"), "word"); S.shape = true; S.shapeColour = false; $("wordIn").value = q.get("w"); }
  else if (q.get("s")) { const smp = SAMPLES.find(x => x[0] === q.get("s")); if (smp) setTarget(smp[1](), smp[0], "sample"); }
  if (q.get("coast")) { S.shape = true; S.shapeIs = q.get("coast") === "water" ? "water" : "land"; }
  if (q.get("inv")) S.invert = true; if (q.get("thr")) S.thr = +q.get("thr"); if (q.get("sc")) S.shapeColour = true;
  syncControls(); applyFilters();
  if (q.get("c")) { S.cols = Math.max(8, Math.min(+q.get("c") || S.cols, maxCols())); }
  updateLimits(); updateRail();
}
function syncControls() {
  const press = (id, attr, v) => $(id).querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset[attr]) === String(v)));
  press("repeats", "k", S.maxUse); press("matchBy", "m", S.matchBy); press("groutCol", "g", S.groutCol); press("shapeIs", "s", S.shapeIs);
  $("apart").checked = S.apart; $("rotate").checked = S.rotate; $("invert").checked = S.invert; $("shapeOn").checked = S.shape; $("shapeColour").checked = S.shapeColour;
  for (const [id, v, out, f] of [["tint", S.tint * 100, "tintOut", x => x + "%"], ["xfer", S.xfer * 100, "xferOut", x => x + "%"], ["grout", S.grout, "groutOut", x => +x ? `${x} of 32` : "None"], ["thr", S.thr, null, null]]) {
    $(id).value = Math.round(v); rulerFill(id); if (out) $(out).textContent = f(Math.round(v)); }
}

/* ==================== start ==================== */
(async () => {
  const t0 = performance.now();
  try {
    LIB = await loadLibrary();
    $("splashMsg").textContent = `${fmt(LIB.n)} views of Earth acquired`;
    $("aboutN").textContent = fmt(LIB.n);
    try { await EARTH_IMG.decode(); } catch (e) {}
    buildLists(); setTarget(earthTarget(), "Earth", "sample"); applyFilters(); updateRail();
    S.cols = Math.min(64, maxCols()); updateLimits();
    await readLink(); buildLooks();
    const wait = Math.max(0, 2300 - (performance.now() - t0));   // let the acquisition finish once
    await new Promise(r => setTimeout(r, REDUCE.matches ? 0 : wait));
    $("splash").classList.add("gone"); setTimeout(() => $("splash").remove(), 700);
    await build();
  } catch (err) {
    console.error(err);
    $("splashMsg").textContent = "The tile library could not be reached. Check the connection and try again."; $("splashRetry").hidden = false;
  }
})();

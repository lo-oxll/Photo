/* ===== 1) قص أدق: كشف الحواف ثم ملء الخلفية من الإطار ===== */
function edgeCorners(gray, W, H) {
  const N = W * H, mag = new Float32Array(N);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const gx = gray[i - W + 1] + 2 * gray[i + 1] + gray[i + W + 1] - gray[i - W - 1] - 2 * gray[i - 1] - gray[i + W - 1];
    const gy = gray[i + W - 1] + 2 * gray[i + W] + gray[i + W + 1] - gray[i - W - 1] - 2 * gray[i - W] - gray[i - W + 1];
    mag[i] = Math.hypot(gx, gy);
  }
  const t = Math.max(30, Float32Array.from(mag).sort()[N * .9 | 0] * .6);
  const wall = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (mag[i] > t)
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const j = i + dy * W + dx; if (j >= 0 && j < N) wall[j] = 1;
    }
  const near = p => [p % W ? p - 1 : -1, p % W < W - 1 ? p + 1 : -1, p - W, p + W].filter(q => q >= 0 && q < N);
  const out = new Uint8Array(N), stack = [];
  const visit = p => { if (!out[p] && !wall[p]) { out[p] = 1; stack.push(p); } };
  for (let x = 0; x < W; x++) { visit(x); visit(N - 1 - x); }
  for (let y = 0; y < H; y++) { visit(y * W); visit(y * W + W - 1); }
  while (stack.length) near(stack.pop()).forEach(visit);
  const seen = new Uint8Array(N); let best = [];
  for (let i = 0; i < N; i++) {
    if (out[i] || seen[i]) continue;
    const part = [i]; seen[i] = 1;
    for (let n = 0; n < part.length; n++)
      for (const q of near(part[n])) if (!out[q] && !seen[q]) { seen[q] = 1; part.push(q); }
    if (part.length > best.length) best = part;
  }
  if (best.length < N * .1 || best.length > N * .93) return null;
  const xy = best.map(p => [p % W, Math.floor(p / W)]);
  const far = f => xy.reduce((a, b) => f(b) > f(a) ? b : a);
  const q = [far(p => -p[0] - p[1]), far(p => p[0] - p[1]), far(p => p[0] + p[1]), far(p => p[1] - p[0])];
  // إزالة سماكة الحافة المضافة
  return q.map(([x, y], i) => [x + (i === 0 || i === 3 ? 2 : -2), y + (i < 2 ? 2 : -2)]);
}
const detectColor = detect;
detect = function (c, s) {
  const k = 400 / Math.max(c.width, c.height);
  const t = canvas(Math.round(c.width * k), Math.round(c.height * k)), g = t.getContext('2d');
  g.drawImage(c, 0, 0, t.width, t.height);
  const d = g.getImageData(0, 0, t.width, t.height).data;
  const gray = new Float32Array(t.width * t.height).map((_, i) => .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]);
  const q = edgeCorners(gray, t.width, t.height);
  return q ? q.map(p => [p[0] / k * s, p[1] / k * s]) : detectColor(c, s);
};

/* ===== 4) خلط قياسات الصور وخطوط الرأس ===== */
let tray = [];
const oneLayout = layout;
layout = function () {
  if (mode !== 'P' || !tray.length) return oneLayout();
  const [pw, ph] = size('paper');
  const pages = pack(tray.flatMap(t => Array(t.n).fill(t)), pw, ph, true)
    .map(g => g.map(({ d, r, ...c }) => ({ ...c, img: d.img, rot: r ? 1 : 0 })));
  return { pages, pw, ph, note: 'ورقة مختلطة: ' + tray.map(t => `${t.n} × ${t.w / 10}×${t.h / 10}`).join('، ') };
};
$('toTray').onclick = () => {
  if (!base) return;
  const [w, h] = size('psize');
  tray.push({ img: result, w, h, n: Math.max(1, +$('count').value || 1) });
  show();
};
$('clearTray').onclick = () => { tray = []; show(); };
$('guides').onchange = e => $('overlay').style.display = e.target.checked ? '' : 'none';

/* ===== 2) حفظ العمل ===== */
const db = new Promise((ok, no) => {
  const r = indexedDB.open('studio', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('s');
  r.onsuccess = () => ok(r.result); r.onerror = no;
});
const store = async (mode_, fn) => {
  const s = (await db).transaction('s', mode_).objectStore('s');
  return new Promise((ok, no) => { const r = fn(s); r.onsuccess = () => ok(r.result); r.onerror = no; });
};
let restored = false, timer;
const pack_ = s => s && { data: s.data || (s.data = s.src.toDataURL('image/jpeg', .9)), q: s.q, flip: s.flip };
function save() {
  if (!restored) return;
  clearTimeout(timer);
  timer = setTimeout(() => store('readwrite', s => s.put(
    { tray, docs: docs.map(d => ({ ...d, front: pack_(d.front), back: pack_(d.back) })) }, 'job')), 600);
}
const plainShow = show;
show = async function () { await plainShow(); save(); };
async function open_(s) {
  const i = await toImg(s.data), c = canvas(i.width, i.height);
  c.getContext('2d').drawImage(i, 0, 0);
  return { ...s, src: c };
}
(async () => {
  try {
    const job = await store('readonly', s => s.get('job'));
    if (job) {
      tray = job.tray || [];
      for (const d of job.docs) {
        d.front = await open_(d.front); apply(d, 'front');
        if (d.back) { d.back = await open_(d.back); apply(d, 'back'); }
        docs.push(d);
      }
    }
  } catch {}
  restored = true; renderDocs();
})();

function wipe() {
  docs.length = 0; tray = []; base = orig = result = null;
  $('editor').hidden = true; draw(); renderDocs();
  // حفظ فوري حتى لا تبقى صور الزبون إذا أُغلق البرنامج
  clearTimeout(timer);
  store('readwrite', s => s.delete('job')).catch(() => alert('تعذر حذف الصور المحفوظة'));
}
$('wipe').onclick = () => { if (confirm('حذف كل صور الزبون؟')) wipe(); };

/* ===== 3) طباعة مباشرة ===== */
$('print').onclick = async () => {
  const { pages, pw, ph } = layout();
  if (!pages.length) return;
  await ready(pages);
  const area = $('printArea');
  $('pageStyle').textContent = `@page{size:${pw}mm ${ph}mm;margin:0}`;
  area.replaceChildren(...pages.map(cells => {
    const page = document.createElement('div'); page.style.cssText = `width:${pw}mm;height:${ph - .5}mm`;
    cells.forEach(c => {
      const i = new Image(); i.src = c.img;
      i.style.cssText = `left:${c.x}mm;top:${c.y}mm;width:${c.w}mm;height:${c.h}mm`;
      page.append(i);
    });
    return page;
  }));
  await Promise.all([...area.querySelectorAll('img')].map(i => i.decode()));
  print();
  area.replaceChildren();
  if (confirm('هل تمت الطباعة؟ موافق = حذف صور الزبون')) wipe();
};

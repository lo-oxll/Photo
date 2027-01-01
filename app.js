const $ = id => document.getElementById(id);
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const size = id => $(id).value.split(',').map(Number);
const toImg = url => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
async function load(file) {
  const url = URL.createObjectURL(file);
  try {
    const i = await toImg(url), k = Math.min(1, 1800 / Math.max(i.width, i.height));
    const c = canvas(i.width * k, i.height * k);
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    return c;
  } catch { alert('تعذر فتح الصورة'); }
  finally { URL.revokeObjectURL(url); }
}

let mode = 'P', base = null, orig = null, ox = 0, oy = 0, last = null, result = null;
const docs = [];
let chosen = 0, pick = null;

/* ===== صور المعاملات ===== */
const cv = $('cv'), ctx = cv.getContext('2d', { willReadFrequently: true });
let matrix, gain = [1, 1, 1];

let pending = 0;
// رسم واحد لكل إطار حتى لا يتقطع السحب
function draw() { if (!pending) pending = requestAnimationFrame(() => { pending = 0; paint(); }); }
function paint() {
  const [w, h] = size('psize');
  cv.width = Math.round(w / 25.4 * 300); cv.height = Math.round(h / 25.4 * 300);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  if (!base) return update();
  const s = Math.max(cv.width / base.width, cv.height / base.height) * $('zoom').value;
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  ctx.translate(cv.width / 2 + ox, cv.height / 2 + oy);
  ctx.rotate($('tilt').value * Math.PI / 180);
  ctx.scale(s, s);
  ctx.translate(-base.width / 2, -base.height / 2);
  matrix = ctx.getTransform();
  ctx.drawImage(base, 0, 0);
  ctx.restore();
  const d = ctx.getImageData(0, 0, cv.width, cv.height), p = d.data;
  const b = +$('light').value, c = +$('contrast').value, t = +($('warm')?.value || 0);
  const add = [t, 0, -t];
  for (let i = 0; i < p.length; i += 4) for (let j = 0; j < 3; j++) {
    if (p[i] > 250 && p[i + 1] > 250 && p[i + 2] > 250) break; // يبقى الأبيض أبيض
    p[i + j] = (p[i + j] * gain[j] - 128) * c + 128 + b + add[j];
  }
  window.sharpen?.(p, cv.width, cv.height, +($('sharp')?.value || 0));
  ctx.putImageData(d, 0, 0);
  drawSuit(ctx, cv.width, cv.height);
  result = cv.toDataURL('image/jpeg', .95);
  update();
}

$('photo').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const c = await load(f);
  if (!c) return;
  base = c; orig = canvas(c.width, c.height); orig.getContext('2d').drawImage(c, 0, 0); ox = oy = 0;
  $('zoom').value = 1; $('tilt').value = 0; $('light').value = 0; $('contrast').value = 1;
  resetSuit(); gain = [1, 1, 1];
  $('editor').hidden = false; draw();
};
['zoom', 'tilt', 'light', 'contrast'].forEach(id => $(id).oninput = draw);

function move(e) {
  const r = cv.getBoundingClientRect(), k = cv.width / r.width;
  const x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k;
  const tool = $('tool').value;
  if (tool !== 'move') {
    const q = matrix.inverse().transformPoint({ x, y }), g = base.getContext('2d');
    g.save(); g.beginPath();
    g.arc(q.x, q.y, cv.width * .04 / Math.hypot(matrix.a, matrix.b), 0, 7);
    if (tool === 'erase') { g.fillStyle = '#fff'; g.fill(); }
    else { g.clip(); g.drawImage(orig, 0, 0); }
    g.restore();
  } else if (last) { ox += x - last[0]; oy += y - last[1]; }
  last = [x, y]; draw();
}
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); last = null; move(e); };
cv.onpointermove = e => { if (cv.hasPointerCapture(e.pointerId)) move(e); };

$('white').onclick = async () => {
  const btn = $('white'), src = base, owner = orig;
  if (!src) return;
  btn.disabled = true; btn.textContent = 'جاري العزل…';
  try {
    const seg = new SelfieSegmentation({ locateFile: f => 'lib/seg/' + f });
    seg.setOptions({ modelSelection: 0 });
    let mask;
    seg.onResults(r => mask = r.segmentationMask);
    await seg.send({ image: src });
    const cut = canvas(src.width, src.height), g = cut.getContext('2d');
    g.drawImage(mask, 0, 0, cut.width, cut.height);
    // تنعيم الحواف
    const md = g.getImageData(0, 0, cut.width, cut.height);
    for (let i = 3; i < md.data.length; i += 4) {
      const t = Math.max(0, Math.min(1, (md.data[i] / 255 - .25) / .5));
      md.data[i] = 255 * t * t * (3 - 2 * t);
    }
    g.putImageData(md, 0, 0);
    g.globalCompositeOperation = 'source-in'; g.drawImage(src, 0, 0);
    g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, cut.width, cut.height);
    g.globalCompositeOperation = 'source-over';
    seg.close();
    if (owner === orig) { base = cut; draw(); } // تجاهل النتيجة إذا تغيرت الصورة
  } catch { alert('تعذر عزل الخلفية. شغّل الأداة من start.bat'); }
  btn.disabled = false; btn.textContent = 'خلفية بيضاء';
};


/* ===== المستمسكات ===== */
const SIZES = {
  id: ['البطاقة الوطنية / التموينية الإلكترونية', 85.6, 54], house: ['بطاقة السكن', 105, 75],
  ration: ['التموينية الورقية', 280, 100], pass: ['جواز مغلق', 125, 88], passOpen: ['جواز مفتوح', 125, 176],
  a4: ['وثيقة A4', 210, 297], custom: ['قياس خاص', 100, 70]
};
try { Object.assign(SIZES, JSON.parse(localStorage.getItem('sizes')) || {}); } catch {}
const keep = () => { try { localStorage.setItem('sizes', JSON.stringify(Object.fromEntries(Object.entries(SIZES).filter(([k]) => k.startsWith('u_'))))); } catch {} };
$('addSize').onclick = () => {
  const name = (prompt('اسم المستمسك، مثل: بطاقة السكن') || '').trim();
  if (!name) return;
  const [w, h] = (prompt('العرض×الارتفاع بالمليمتر (قِسه بالمسطرة)') || '').split(/[x×*]/).map(Number);
  if (!(w > 0 && h > 0)) return alert('اكتب القياس هكذا: 100x70');
  SIZES['u_' + name] = [name, w, h]; keep(); renderDocs();
};
$('delSize').onclick = () => {
  const name = (prompt('اسم القياس المراد حذفه') || '').trim();
  if (!SIZES['u_' + name]) return alert('لا يوجد قياس محفوظ بهذا الاسم');
  delete SIZES['u_' + name]; docs.forEach(d => { if (d.type === 'u_' + name) d.type = 'custom'; }); keep(); renderDocs();
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const full = c => [[0, 0], [c.width, 0], [c.width, c.height], [0, c.height]];
const guess = r => r > 2.2 || r < .45 ? 'ration' : r > 1.5 || (r > .53 && r < .66) ? 'id' : r >= 1 ? 'house' : 'a4';

// قص وتعديل منظور ثم تبييض كأنه ماسح ضوئي
function scan(src, q, mw, mh) {
  const look = $('scanmode').value;
  const k = Math.min(300 / 25.4, 2000 / Math.max(mw, mh)), W = Math.round(mw * k), H = Math.round(mh * k);
  const h = homography(q, W, H), sd = src.getContext('2d').getImageData(0, 0, src.width, src.height).data;
  const out = canvas(W, H), g = out.getContext('2d'), od = g.createImageData(W, H), hist = Array(256).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = h[6] * x + h[7] * y + 1;
    const u = Math.max(0, Math.min(src.width - 1, Math.round((h[0] * x + h[1] * y + h[2]) / z)));
    const v = Math.max(0, Math.min(src.height - 1, Math.round((h[3] * x + h[4] * y + h[5]) / z)));
    const s = (v * src.width + u) * 4, i = (y * W + x) * 4;
    od.data.set(sd.subarray(s, s + 4), i);
    hist[(sd[s] + sd[s + 1] + sd[s + 2]) / 3 | 0]++;
  }
  const level = f => { let n = 0, v = 0; while (v < 255 && (n += hist[v]) < W * H * f) v++; return v; };
  const lo = level(.01), hi = Math.max(lo + 80, level(.93));
  for (let i = 0; i < od.data.length; i += 4)
    for (let c = 0; c < 3; c++) od.data[i + c] = (od.data[i + c] - lo) * 255 / (hi - lo);
  if (look !== 'color') for (let i = 0; i < od.data.length; i += 4) {
    const p = od.data;
    let v = .299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2];
    if (look === 'bw') v = v > 150 ? 255 : 0;
    p[i] = p[i + 1] = p[i + 2] = v;
  }
  g.putImageData(od, 0, 0);
  return out.toDataURL('image/jpeg', .92);
}
function apply(d, side) {
  const s = d[side];
  let q = [...s.q];
  if ((dist(q[0], q[3]) > dist(q[0], q[1])) !== d.h > d.w) q = [q[3], q[0], q[1], q[2]];
  if (s.flip) q = [q[2], q[3], q[0], q[1]];
  s.url = scan(s.src, q, d.w, d.h);
}
function setType(d, type, w, h) {
  const q = d.front.q, tall = dist(q[0], q[3]) > dist(q[0], q[1]);
  let [, a, b] = SIZES[type];
  if (type === 'custom') { a = w || a; b = h || b; }
  else if (tall !== b > a) [a, b] = [b, a];
  Object.assign(d, { type, w: a, h: b });
  apply(d, 'front'); if (d.back) apply(d, 'back');
}
async function addBatch(files, side) {
  const list = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  for (let n = 0; n < list.length; n++) {
    $('info').textContent = `جاري القص ${n + 1} من ${list.length}…`;
    const src = await load(list[n]);
    if (!src) continue;
    await new Promise(r => setTimeout(r));
    const q = detect(src, 1) || full(src);
    if (side === 'front') {
      const d = { copies: 1, front: { src, q } };
      const w = dist(q[0], q[1]), h = dist(q[0], q[3]);
      setType(d, guess(w / h));
      docs.push(d);
    } else {
      const d = docs.find(x => !x.back);
      if (!d) { alert('عدد الظهور أكثر من الوجوه'); break; }
      d.back = { src, q }; apply(d, 'back');
    }
  }
  renderDocs();
}
['front', 'back'].forEach(side => $(side + 's').onchange = async e => {
  const f = [...e.target.files]; e.target.value = ''; await addBatch(f, side);
});
$('scanmode').onchange = () => { docs.forEach(d => { apply(d, 'front'); if (d.back) apply(d, 'back'); }); renderDocs(); };
$('clear').onclick = () => { docs.length = 0; renderDocs(); };

function renderDocs() {
  pick = null;
  $('docs').replaceChildren(...docs.map((d, n) => {
    const row = document.createElement('div'); row.className = 'doc';
    ['front', 'back'].forEach(side => {
      const b = document.createElement('button'); b.className = 'slot';
      if (d[side]) {
        const i = new Image(); i.src = d[side].url; i.alt = 'تعديل القص'; b.append(i);
        b.onclick = () => openCrop(d, side);
      } else b.textContent = 'بلا ظهر';
      if (side === 'back') {
        if (moving === d) b.classList.add('moving');
        if (moving && moving !== d) b.onclick = () => { swapBacks(moving, d); moving = null; renderDocs(); };
      }
      if (side === 'back') {
        b.draggable = !!d.back;
        b.ondragstart = e => e.dataTransfer.setData('text/plain', 'back:' + n);
        b.ondragover = e => e.preventDefault();
        b.ondrop = e => {
          e.preventDefault();
          const [tag, from] = e.dataTransfer.getData('text/plain').split(':');
          const o = tag === 'back' && docs[from];
          if (!o || o === d) return;
          swapBacks(o, d); moving = null; renderDocs();
        };
      }
      row.append(b);
    });
    const sel = document.createElement('select');
    for (const k in SIZES) sel.add(new Option(SIZES[k][0], k, false, k === d.type));
    sel.onchange = () => {
      let w, h;
      if (sel.value === 'custom') [w, h] = (prompt('العرض×الارتفاع بالمليمتر', d.w + 'x' + d.h) || '').split(/[x×*]/).map(Number);
      setType(d, sel.value, w, h); renderDocs();
    };
    const num = document.createElement('input');
    Object.assign(num, { type: 'number', min: 1, max: 100, value: d.copies, title: 'عدد النسخ' });
    num.onchange = () => { d.copies = Math.min(100, Math.max(1, +num.value || 1)); update(); };
    const btn = (t, fn) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = t; b.onclick = () => { fn(); renderDocs(); }; return b; };
    row.append(sel, num,
      btn(moving === d ? 'إلغاء النقل' : 'انقل الظهر', () => { moving = moving === d ? null : d; }),
      btn('الظهر للأعلى ↑', () => swapBacks(d, docs[n - 1])),
      btn('الظهر للأسفل ↓', () => swapBacks(d, docs[n + 1])),
      btn('حذف', () => docs.splice(n, 1)),
      btn('تدوير 90°', () => { [d.w, d.h] = [d.h, d.w]; apply(d, 'front'); if (d.back) apply(d, 'back'); }),
      btn('اقلب الوجه 180°', () => { d.front.flip = !d.front.flip; apply(d, 'front'); }),
      btn('اقلب الظهر 180°', () => { if (d.back) { d.back.flip = !d.back.flip; apply(d, 'back'); } }));
    return row;
  }));
  update();
}

/* ===== تعديل القص يدوياً ===== */
const ccv = $('ccv'), cc = ccv.getContext('2d');
let src, pts, drag, editing, k, moving = null;
// تبديل ظهر مستمسكين
function swapBacks(a, b) {
  if (!a || !b || a === b) return;
  [a.back, b.back] = [b.back, a.back];
  [a, b].forEach(x => x.back && apply(x, 'back'));
}
function openCrop(d, side) {
  editing = [d, side]; src = d[side].src;
  k = Math.min(1, innerWidth * .82 / src.width, innerHeight * .6 / src.height);
  ccv.width = src.width * k; ccv.height = src.height * k;
  pts = d[side].q.map(p => [p[0] * k, p[1] * k]);
  $('crop').showModal(); drawCrop();
}
function drawCrop() {
  cc.drawImage(src, 0, 0, ccv.width, ccv.height);
  cc.strokeStyle = cc.fillStyle = '#1d4ed8'; cc.lineWidth = 2;
  cc.beginPath(); pts.forEach(p => cc.lineTo(...p)); cc.closePath(); cc.stroke();
  pts.forEach(p => { cc.beginPath(); cc.arc(...p, 9, 0, 7); cc.fill(); });
}
const at = e => {
  const r = ccv.getBoundingClientRect();
  return [(e.clientX - r.left) * ccv.width / r.width, (e.clientY - r.top) * ccv.height / r.height];
};
ccv.onpointerdown = e => {
  const [x, y] = at(e), d = pts.map(p => Math.hypot(p[0] - x, p[1] - y));
  drag = d.indexOf(Math.min(...d)); ccv.setPointerCapture(e.pointerId);
};
ccv.onpointermove = e => { if (ccv.hasPointerCapture(e.pointerId)) { pts[drag] = at(e); drawCrop(); } };

function homography(q, W, H) {
  const m = [];
  [[0, 0], [W, 0], [W, H], [0, H]].forEach(([x, y], i) => {
    const [u, v] = q[i];
    m.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  });
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 8; r++) if (r !== c) {
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[8] / row[i]);
}
// قص تلقائي: أكبر جسم يختلف لونه عن حواف الصورة
function detect(c, s) {
  const k = 300 / Math.max(c.width, c.height);
  const t = canvas(Math.round(c.width * k), Math.round(c.height * k)), g = t.getContext('2d');
  g.drawImage(c, 0, 0, t.width, t.height);
  const W = t.width, H = t.height, d = g.getImageData(0, 0, W, H).data;
  const edge = [[], [], []];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (x < 3 || y < 3 || x >= W - 3 || y >= H - 3) edge.forEach((a, n) => a.push(d[(y * W + x) * 4 + n]));
  const bg = edge.map(a => a.sort((p, q) => p - q)[a.length >> 1]);
  const on = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++)
    on[i] = Math.hypot(d[i * 4] - bg[0], d[i * 4 + 1] - bg[1], d[i * 4 + 2] - bg[2]) > 38;
  let best = [];
  for (let i = 0; i < W * H; i++) {
    if (!on[i]) continue;
    const part = [i]; on[i] = 0;
    for (let n = 0; n < part.length; n++) {
      const p = part[n], x = p % W;
      for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W])
        if (q >= 0 && q < W * H && on[q]) { on[q] = 0; part.push(q); }
    }
    if (part.length > best.length) best = part;
  }
  if (best.length < W * H * .1 || best.length > W * H * .95) return null;
  const xy = best.map(p => [p % W, Math.floor(p / W)]);
  const far = f => xy.reduce((a, b) => f(b) > f(a) ? b : a);
  return [far(p => -p[0] - p[1]), far(p => p[0] - p[1]), far(p => p[0] + p[1]), far(p => p[1] - p[0])]
    .map(p => [p[0] / k * s, p[1] / k * s]);
}

$('ok').onclick = () => {
  const [d, side] = editing;
  d[side].q = pts.map(p => [p[0] / k, p[1] / k]);
  apply(d, side); $('crop').close(); renderDocs();
};
$('cancel').onclick = () => $('crop').close();

/* ===== الترتيب التلقائي ===== */
// يملأ المساحات الفارغة (مستطيلات حرة) مع إمكانية التدوير
function pack(items, pw, ph, rotate) {
  const M = 4, G = 2, pages = [];
  for (const it of items) {
    // وثيقة بحجم الورقة كاملة: صفحة مستقلة بدون تصغير
    if (Math.abs(Math.min(it.w, it.h) - Math.min(pw, ph)) < 1 && Math.abs(Math.max(it.w, it.h) - Math.max(pw, ph)) < 1) {
      const r = (it.w > it.h) !== (pw > ph) ? 1 : 0;
      pages.push({ free: [], cells: [{ x: 0, y: 0, w: pw, h: ph, r, d: it }] });
      continue;
    }
    // يُسمح بالتدوير دائماً إذا لم يدخل المستمسك بوضعه الأصلي
    const turnable = rotate || it.w > pw - 2 * M || it.h > ph - 2 * M;
    const s = Math.min(1, Math.max(Math.min((pw - 2 * M) / it.w, (ph - 2 * M) / it.h),
      turnable ? Math.min((pw - 2 * M) / it.h, (ph - 2 * M) / it.w) : 0));
    const w = it.w * s, h = it.h * s;
    const find = page => {
      for (const f of page.free.sort((a, b) => a.y - b.y || b.x - a.x))
        for (const r of turnable ? [0, 1] : [0]) {
          const cw = r ? h : w, ch = r ? w : h;
          if (cw <= f.w + .01 && ch <= f.h + .01) return { f, cw, ch, r };
        }
    };
    let page = pages.find(find);
    if (!page) { page = { cells: [], free: [{ x: M, y: M, w: pw - 2 * M + .02, h: ph - 2 * M + .02 }] }; pages.push(page); }
    const hit = find(page);
    if (!hit) continue;
    const { f, cw, ch, r } = hit, box = { x: f.x + f.w - cw, y: f.y, w: cw, h: ch };
    page.cells.push({ ...box, r, d: it, small: s < .995 });
    page.free = page.free.flatMap(a => {
      const bx = box.x - G, by = box.y - G, br = box.x + cw + G, bb = box.y + ch + G;
      if (bx >= a.x + a.w || br <= a.x || by >= a.y + a.h || bb <= a.y) return [a];
      const out = [];
      if (bx > a.x) out.push({ x: a.x, y: a.y, w: bx - a.x, h: a.h });
      if (br < a.x + a.w) out.push({ x: br, y: a.y, w: a.x + a.w - br, h: a.h });
      if (by > a.y) out.push({ x: a.x, y: a.y, w: a.w, h: by - a.y });
      if (bb < a.y + a.h) out.push({ x: a.x, y: bb, w: a.w, h: a.y + a.h - bb });
      return out;
    });
  }
  return pages.map(p => p.cells);
}
let cache = null;
function arrangements() {
  const [pw, ph] = size('paper'), all = docs.flatMap(d => Array(d.copies).fill(d));
  const by = f => [...all].sort((a, b) => f(b) - f(a));
  return [
    ['الأوفر للورق', pack(by(d => d.w * d.h), pw, ph, true)],
    ['بدون تدوير', pack(by(d => d.h * 1000 + d.w), pw, ph, false)],
    ['حسب ترتيب الرفع', pack(all, pw, ph, false)]
  ];
}
function turn(url, img, r) {
  if (!r) return url;
  const c = canvas(img.height, img.width), g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2); g.rotate(r * Math.PI / 2);
  g.drawImage(img, -img.width / 2, -img.height / 2);
  return c.toDataURL('image/jpeg', .92);
}
const imgs = new Map();

function layout() {
  const [pw, ph] = size('paper'), pages = [];
  if (mode === 'P') {
    const [w, h] = size('psize'), cols = Math.floor((pw - 6) / (w + 2)), rows = Math.floor((ph - 6) / (h + 2)), per = cols * rows;
    const n = Math.min(200, Math.max(0, +$('count').value || 0));
    if (base && per) for (let i = 0; i < n; i += per)
      pages.push(Array.from({ length: Math.min(per, n - i) }, (_, m) => ({
        img: result, w, h, x: (pw - cols * (w + 2) + 2) / 2 + (cols - 1 - m % cols) * (w + 2), y: (ph - rows * (h + 2) + 2) / 2 + Math.floor(m / cols) * (h + 2)
      })));
    return { pages, pw, ph, note: `الورقة تتسع ${per} صورة` };
  }
  const opts = cache || (cache = arrangements()), cells = opts[chosen][1];
  const ox = +$('offx').value || 0, oy = +$('offy').value || 0;
  cells.forEach(group => {
    pages.push(group.map(c => ({ ...c, img: c.d.front.url, rot: c.r ? 1 : 0 })));
    if (docs.some(d => d.back))
      pages.push(group.filter(c => c.d.back).map(c => ({ ...c, img: c.d.back.url, rot: c.r ? 3 : 0, x: pw - c.x - c.w + ox, y: c.y + oy })));
  });
  const small = cells.flat().some(c => c.small);
  return { pages, pw, ph, opts, note: cells.map((g, i) => `ورقة ${i + 1}: ${g.length} مستمسك`).join('، ') + (small ? ' (تنبيه: بعضها صُغّر ليدخل في الورقة)' : '') };
}
async function ready(pages) {
  for (const c of pages.flat()) if (c.rot) {
    const key = c.rot + c.img;
    if (!imgs.has(key)) imgs.set(key, turn(c.img, await toImg(c.img), c.rot));
    c.img = imgs.get(key);
  }
}
let ticket = 0;
async function update() {
  cache = null; imgs.clear(); show();
}
async function show() {
  const t = ++ticket, { pages, pw, ph, opts, note } = layout();
  await ready(pages);
  if (t !== ticket) return;
  $('info').textContent = pages.length ? note : '';
    const qty = mode === 'P' ? pages.flat().length : docs.reduce((n, d) => n + d.copies, 0);
  const price = mode === 'P' ? 0 : +$('sheetPrice').value || 0;
  $('total').textContent = qty && price ? `المبلغ: ${qty} × ${price.toLocaleString('en')} = ${(qty * price).toLocaleString('en')} دينار` : '';
  $('pdf').disabled = !pages.length;
  $('options').replaceChildren(...(mode === 'D' && docs.length ? opts : []).map(([name, p], i) => {
    const b = document.createElement('button');
    b.className = 'btn' + (i === chosen ? ' main' : ''); b.textContent = `${name} (${p.length} ورقة)`;
    b.onclick = () => { chosen = i; pick = null; show(); };
    return b;
  }));
  $('preview').replaceChildren(...pages.map(cells => {
    const s = document.createElement('div'); s.className = 'sheet'; s.style.aspectRatio = pw + '/' + ph;
    cells.forEach(c => {
      const i = new Image(); i.src = c.img; i.alt = '';
      Object.assign(i.style, { left: c.x / pw * 100 + '%', top: c.y / ph * 100 + '%', width: c.w / pw * 100 + '%', height: c.h / ph * 100 + '%' });
      if (c.d) {
        if (c.d === pick) i.className = 'picked';
        i.onclick = () => swap(c.d);
      }
      s.append(i);
    });
    return s;
  }));
}
// تبديل مكاني مستمسكين بنفس القياس
function swap(d) {
  if (!pick || pick === d) pick = pick ? null : d;
  else if (pick.w === d.w && pick.h === d.h) {
    cache[chosen][1].flat().forEach(c => c.d = c.d === d ? pick : c.d === pick ? d : c.d);
    pick = null;
  } else { alert('التبديل بين المستمسكات بنفس القياس فقط'); pick = null; }
  show();
}

$('pdf').onclick = async () => {
  if (!window.jspdf) return alert('مكتبة PDF غير موجودة في مجلد lib');
  const { pages, pw, ph } = layout();
  await ready(pages);
  const doc = new jspdf.jsPDF({ unit: 'mm', format: [pw, ph] });
  pages.forEach((cells, n) => {
    if (n) doc.addPage([pw, ph]);
    cells.forEach(c => doc.addImage(c.img, 'JPEG', c.x, c.y, c.w, c.h));
  });
  const name = mode === 'P' ? 'photos.pdf' : 'documents.pdf';
  if (!window.showSaveFilePicker) return doc.save(name);
  try {
    const w = await (await showSaveFilePicker({ suggestedName: name })).createWritable();
    await w.write(doc.output('blob')); await w.close();
  } catch (e) { if (e.name !== 'AbortError') doc.save(name); }
};
function setMode(m) {
  mode = m;
  $('photoBox').hidden = m !== 'P'; $('docBox').hidden = m !== 'D';
  $('tabP').className = m === 'P' ? 'on' : ''; $('tabD').className = m === 'D' ? 'on' : '';
  update();
}
$('tabP').onclick = () => setMode('P');
$('tabD').onclick = () => setMode('D');
$('paper').onchange = $('count').oninput = update;
$('psize').onchange = draw;
['offx', 'offy'].forEach(id => {
  try { $(id).value = localStorage.getItem(id) || 0; } catch {}
  $(id).oninput = () => { try { localStorage.setItem(id, $(id).value); } catch {} show(); };
});
renderDocs();
['sheetPrice'].forEach(id => {
  try { $(id).value = localStorage.getItem(id) || ''; } catch {}
  $(id).oninput = () => { try { localStorage.setItem(id, $(id).value); } catch {} show(); };
});
show();

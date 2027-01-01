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

/* ===== صور المعاملات ===== */
const cv = $('cv'), ctx = cv.getContext('2d', { willReadFrequently: true });
let matrix;

function draw() {
  const [w, h] = size('psize');
  cv.width = Math.round(w / 25.4 * 300); cv.height = Math.round(h / 25.4 * 300);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  if (!base) return update();
  const s = Math.max(cv.width / base.width, cv.height / base.height) * $('zoom').value;
  ctx.save();
  ctx.translate(cv.width / 2 + ox, cv.height / 2 + oy);
  ctx.rotate($('tilt').value * Math.PI / 180);
  ctx.scale(s, s);
  ctx.translate(-base.width / 2, -base.height / 2);
  matrix = ctx.getTransform();
  ctx.drawImage(base, 0, 0);
  ctx.restore();
  const d = ctx.getImageData(0, 0, cv.width, cv.height), p = d.data;
  const b = +$('light').value, c = +$('contrast').value;
  for (let i = 0; i < p.length; i += 4) for (let j = 0; j < 3; j++) {
    if (p[i] > 250 && p[i + 1] > 250 && p[i + 2] > 250) break; // يبقى الأبيض أبيض
    p[i + j] = (p[i + j] - 128) * c + 128 + b;
  }
  ctx.putImageData(d, 0, 0);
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
  const btn = $('white'), src = orig;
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
    base = cut; seg.close(); draw();
  } catch { alert('تعذر عزل الخلفية. شغّل الأداة من start.bat'); }
  btn.disabled = false; btn.textContent = 'خلفية بيضاء';
};

/* ===== المستمسكات ===== */
function renderDocs() {
  $('docs').replaceChildren(...docs.map((d, n) => {
    const row = document.createElement('div'); row.className = 'doc';
    ['front', 'back'].forEach(side => {
      const l = document.createElement('label'); l.className = 'slot';
      l.innerHTML = (d[side] ? `<img src="${d[side]}" alt="">` : (side === 'front' ? 'الوجه' : 'الظهر')) + '<input type="file" accept="image/*" hidden>';
      l.querySelector('input').onchange = async e => {
        const c = e.target.files[0] && await load(e.target.files[0]);
        if (c) openCrop(c, url => { d[side] = url; renderDocs(); });
      };
      row.append(l);
    });
    const num = document.createElement('label');
    num.innerHTML = `عدد النسخ<input type="number" min="1" max="100" value="${d.copies}">`;
    num.querySelector('input').oninput = e => { d.copies = Math.min(100, Math.max(1, +e.target.value || 1)); update(); };
    const del = document.createElement('button'); del.className = 'btn'; del.textContent = 'حذف';
    del.onclick = () => { docs.splice(n, 1); renderDocs(); };
    row.append(num, del);
    return row;
  }));
  update();
}
$('addDoc').onclick = () => { docs.push({ copies: 1 }); renderDocs(); };

/* ===== القص وتعديل الميلان ===== */
const ccv = $('ccv'), cc = ccv.getContext('2d');
let src, pts, drag, done;
function openCrop(c, cb) {
  src = c; done = cb;
  const s = Math.min(1, innerWidth * .82 / c.width, innerHeight * .6 / c.height);
  ccv.width = c.width * s; ccv.height = c.height * s;
  const a = ccv.width * .08, b = ccv.height * .08, X = ccv.width - a, Y = ccv.height - b;
  pts = detect(c, ccv.width / c.width) || [[a, b], [X, b], [X, Y], [a, Y]];
  $('crop').showModal(); drawCrop();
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
function drawCrop() {
  cc.drawImage(src, 0, 0, ccv.width, ccv.height);
  cc.strokeStyle = cc.fillStyle = '#ffd54a'; cc.lineWidth = 2;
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
$('ok').onclick = () => {
  const [mw, mh] = size('dsize'), W = Math.round(mw / 25.4 * 300), H = Math.round(mh / 25.4 * 300);
  const s = src.width / ccv.width, h = homography(pts.map(p => [p[0] * s, p[1] * s]), W, H);
  const sd = src.getContext('2d').getImageData(0, 0, src.width, src.height).data;
  const out = canvas(W, H), g = out.getContext('2d'), od = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = h[6] * x + h[7] * y + 1;
    const u = Math.max(0, Math.min(src.width - 1, Math.round((h[0] * x + h[1] * y + h[2]) / z)));
    const v = Math.max(0, Math.min(src.height - 1, Math.round((h[3] * x + h[4] * y + h[5]) / z)));
    const i = (v * src.width + u) * 4;
    od.data.set(sd.subarray(i, i + 4), (y * W + x) * 4);
  }
  g.putImageData(od, 0, 0);
  $('crop').close(); done(out.toDataURL('image/jpeg', .92));
};
$('cancel').onclick = () => $('crop').close();

/* ===== ترتيب الورقة ===== */
function layout() {
  const [pw, ph] = size('paper'), [w, h] = size(mode === 'P' ? 'psize' : 'dsize'), m = 4, g = 2;
  const cols = Math.floor((pw - 2 * m + g) / (w + g)), rows = Math.floor((ph - 2 * m + g) / (h + g));
  const left = (pw - cols * (w + g) + g) / 2, top = (ph - rows * (h + g) + g) / 2;
  const per = cols * rows, pages = [];
  const pos = i => ({ x: left + (cols - 1 - i % cols) * (w + g), y: top + Math.floor(i / cols) * (h + g) });
  if (!per) return { per, pages, pw, ph, w, h };
  if (mode === 'P') {
    const n = Math.min(200, Math.max(0, +$('count').value || 0));
    if (base) for (let i = 0; i < n; i += per)
      pages.push(Array.from({ length: Math.min(per, n - i) }, (_, j) => ({ img: result, ...pos(j) })));
  } else {
    const all = docs.filter(d => d.front).flatMap(d => Array(d.copies).fill(d));
    for (let i = 0; i < all.length; i += per) {
      const group = all.slice(i, i + per);
      pages.push(group.map((d, j) => ({ img: d.front, ...pos(j) })));
      // صفحة الظهر معكوسة أفقياً حتى يقع كل ظهر خلف وجهه
      if (all.some(d => d.back))
        pages.push(group.map((d, j) => ({ img: d.back, x: pw - pos(j).x - w + (+$('offx').value || 0), y: pos(j).y + (+$('offy').value || 0) })).filter(c => c.img));
    }
  }
  return { per, pages, pw, ph, w, h };
}

function update() {
  const { per, pages, pw, ph, w, h } = layout();
  $('info').textContent = per ? `الورقة تتسع ${per} ${mode === 'P' ? 'صورة' : 'مستمسك'}، عدد الصفحات ${pages.length}` : 'القياس أكبر من الورقة، اختر ورقة أكبر.';
  $('pdf').disabled = !pages.length;
  $('preview').replaceChildren(...pages.slice(0, 4).map(cells => {
    const s = document.createElement('div'); s.className = 'sheet'; s.style.aspectRatio = pw + '/' + ph;
    cells.forEach(c => {
      const i = new Image(); i.src = c.img; i.alt = '';
      Object.assign(i.style, { left: c.x / pw * 100 + '%', top: c.y / ph * 100 + '%', width: w / pw * 100 + '%', height: h / ph * 100 + '%' });
      s.append(i);
    });
    return s;
  }));
}

$('pdf').onclick = () => {
  if (!window.jspdf) return alert('مكتبة PDF غير موجودة في مجلد lib');
  const { pages, pw, ph, w, h } = layout();
  const doc = new jspdf.jsPDF({ unit: 'mm', format: [pw, ph] });
  pages.forEach((cells, n) => {
    if (n) doc.addPage([pw, ph]);
    cells.forEach(c => doc.addImage(c.img, 'JPEG', c.x, c.y, w, h));
  });
  doc.save(mode === 'P' ? 'photos.pdf' : 'documents.pdf');
};

function setMode(m) {
  mode = m;
  $('photoBox').hidden = m !== 'P'; $('docBox').hidden = m !== 'D';
  $('tabP').className = m === 'P' ? 'on' : ''; $('tabD').className = m === 'D' ? 'on' : '';
  update();
}
$('tabP').onclick = () => setMode('P');
$('tabD').onclick = () => setMode('D');
$('paper').onchange = $('count').oninput = $('dsize').onchange = update;
$('psize').onchange = draw;
['offx', 'offy'].forEach(id => {
  try { $(id).value = localStorage.getItem(id) || 0; } catch {}
  $(id).oninput = () => { try { localStorage.setItem(id, $(id).value); } catch {} update(); };
});
docs.push({ copies: 1 }); renderDocs();

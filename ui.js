/* ===== واجهة التبويبات: الصورة ثابتة والإعدادات تحتها ===== */
const ed = $('editor');
const mk = (tag, cls, ...kids) => { const e = Object.assign(document.createElement(tag), { className: cls }); e.append(...kids); return e; };
const lab = id => $(id).closest('label');
const button = (text, fn) => Object.assign(mk('button', 'btn', text), { type: 'button', onclick: fn });
const slider = (id, text, min, max, step, value) => {
  const i = Object.assign(document.createElement('input'), { id, type: 'range', min, max, step, value, oninput: () => draw() });
  return mk('label', '', text, i);
};
const resetEdit = button('استرجاع الأصل', () => {
  if (!orig) return;
  base = canvas(orig.width, orig.height); base.getContext('2d').drawImage(orig, 0, 0); draw();
});
$('zoom').min = .5;
const groups = {
  'الصورة': [mk('div', 'bar', button('ضبط الرأس تلقائياً', autoFace), $('white'), resetEdit), lab('zoom'), lab('tilt'), lab('tool'), lab('guides')],
  'البدلة': [lab('suit'), $('suitList'), lab('suitSize'), lab('suitX'), lab('suitY')],
  'الألوان': [mk('div', 'bar', button('تنسيق مع البدلة', matchSuit), button('إعادة الألوان', resetColors)), lab('light'), lab('contrast'), slider('warm', 'دفء اللون', -30, 30, 1, 0), slider('sharp', 'الحدّة', 0, 1, .05, 0)],
  'الورقة': [lab('psize'), lab('count'), mk('div', 'bar', $('toTray'), $('clearTray'))]
};
const tabs = mk('div', 'tabs'), panels = mk('div', 'panels');
Object.entries(groups).forEach(([name, kids], n) => {
  const panel = mk('div', 'panel', ...kids);
  const tab = button(name, () => {
    [...panels.children].forEach(p => p.hidden = p !== panel);
    [...tabs.children].forEach(t => t.setAttribute('aria-pressed', t === tab));
  });
  tab.className = ''; tab.setAttribute('aria-pressed', !n); panel.hidden = !!n;
  tabs.append(tab); panels.append(panel);
});
ed.replaceChildren(mk('div', 'stage', $('frame'), tabs), panels);

/* ===== اصبع للتحريك، اصبعان للتكبير ===== */
const touches = new Map();
let pinch = null, start = null, moved = false;
const two = () => {
  const [a, b] = [...touches.values()];
  return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
};
cv.onpointerdown = e => {
  cv.setPointerCapture(e.pointerId); touches.set(e.pointerId, e);
  if (touches.size === 1) { start = e; moved = false; last = null; }
  if (touches.size === 2) { pinch = { ...two(), z: +$('zoom').value }; moved = true; }
};
cv.onpointermove = e => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, e);
  if (touches.size > 1) {
    const now = two(), k = cv.width / cv.getBoundingClientRect().width;
    $('zoom').value = pinch.z * now.d / pinch.d;
    ox += (now.x - pinch.x) * k; oy += (now.y - pinch.y) * k;
    pinch.x = now.x; pinch.y = now.y; draw();
  } else if (!pinch && (moved || Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 6)) {
    if (!moved && $('tool').value === 'move') move(start);
    moved = true; move(e);
  }
};
cv.onpointerup = cv.onpointercancel = e => {
  if (e.type === 'pointerup' && !moved && $('tool').value !== 'move') move(e);
  touches.delete(e.pointerId);
  if (!touches.size) pinch = null;
};
cv.tabIndex = 0;
cv.onkeydown = e => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (d) { e.preventDefault(); ox += d[0]; oy += d[1]; draw(); }
};

/* ===== لصق وسحب ===== */
const take = list => {
  const f = [...list || []].find(f => f.type.startsWith('image/'));
  if (f && mode === 'P') $('photo').onchange({ target: { files: [f], value: '' } });
};
addEventListener('paste', e => take(e.clipboardData.files));
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); take(e.dataTransfer.files); });

/* ===== ضبط الرأس ===== */
let faces, found;
async function autoFace() {
  if (!base) return;
  const src = base;
  try {
    if (!faces) {
      faces = new FaceDetection({ locateFile: f => 'lib/face/' + f });
      faces.setOptions({ model: 'short', minDetectionConfidence: .5 });
      faces.onResults(r => found = r.detections[0]);
    }
    found = null; await faces.send({ image: src });
    if (src !== base) return;
    if (!found) return alert('لم يتم العثور على وجه');
    const b = found.boundingBox, [r, l] = found.landmarks, W = src.width, H = src.height;
    const a = -Math.atan2((l.y - r.y) * H, (l.x - r.x) * W);
    $('tilt').value = a * 180 / Math.PI;
    const cover = Math.max(cv.width / W, cv.height / H);
    $('zoom').value = .42 * cv.height / (b.height * H * cover);
    const t = +$('tilt').value * Math.PI / 180, s = cover * $('zoom').value;
    const x = (b.xCenter - .5) * W * s, y = (b.yCenter - .5) * H * s;
    ox = -(x * Math.cos(t) - y * Math.sin(t));
    oy = -(x * Math.sin(t) + y * Math.cos(t)) - .05 * cv.height;
    draw();
  } catch { faces = null; alert('تعذر تشغيل كشف الوجه'); }
}

/* ===== تنسيق الألوان: مطابقة أبيض الصورة مع أبيض قميص البدلة ===== */
function whiteOf(img) {
  const c = canvas(150, 200), g = c.getContext('2d');
  g.drawImage(img, 0, 0, 150, 200);
  const d = g.getImageData(0, 0, 150, 200).data, px = [];
  for (let i = 0; i < d.length; i += 4)
    if (d[i + 3] > 250 && Math.min(d[i], d[i + 1], d[i + 2]) < 248) px.push([d[i], d[i + 1], d[i + 2]]);
  px.sort((a, b) => b[0] + b[1] + b[2] - a[0] - a[1] - a[2]);
  const top = px.slice(0, Math.max(1, px.length * .05 | 0));
  return [0, 1, 2].map(j => top.reduce((s, p) => s + p[j], 0) / top.length);
}
function matchSuit() {
  const suit = suitCache[$('suit').value];
  if (!base || !suit?.naturalWidth) return alert('اختر الصورة والبدلة أولاً');
  const a = whiteOf(suit), b = whiteOf(base);
  gain = a.map((v, j) => Math.max(.85, Math.min(1.15, v / (b[j] || 1))));
  draw();
}
function resetColors() {
  gain = [1, 1, 1]; $('light').value = 0; $('contrast').value = 1; $('warm').value = 0; $('sharp').value = 0; draw();
}

function sharpen(data, W, H, amount) {
  if (!amount) return;
  const s = data.slice();
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) for (let c = 0; c < 3; c++) {
    const i = (y * W + x) * 4 + c;
    data[i] = s[i] + amount * (s[i] - (s[i - 4] + s[i + 4] + s[i - W * 4] + s[i + W * 4]) / 4);
  }
}

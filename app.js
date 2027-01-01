const $ = id => document.getElementById(id);
const W = 1011, H = 638; // 85.6×54mm بدقة 300dpi
const cards = [], queue = [];
const cv = $('cv'), ctx = cv.getContext('2d');
let src = null, pts = [], drag = -1;

$('files').onchange = e => {
  queue.push(...e.target.files);
  e.target.value = '';
  if (!$('crop').open) next();
};

function next() {
  const file = queue.shift();
  if (!file) return $('crop').close();
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1800 / Math.max(img.width, img.height));
    src = document.createElement('canvas');
    src.width = img.width * k; src.height = img.height * k;
    src.getContext('2d').drawImage(img, 0, 0, src.width, src.height);
    URL.revokeObjectURL(img.src);
    const s = Math.min(1, Math.min(innerWidth * .88, 700) / src.width, innerHeight * .62 / src.height);
    cv.width = src.width * s; cv.height = src.height * s;
    const a = cv.width * .08, b = cv.height * .08;
    pts = [[a, b], [cv.width - a, b], [cv.width - a, cv.height - b], [a, cv.height - b]];
    if (!$('crop').open) $('crop').showModal();
    draw();
  };
  img.onerror = () => { alert('تعذر فتح الصورة: ' + file.name); next(); };
  img.src = URL.createObjectURL(file);
}

function draw() {
  ctx.drawImage(src, 0, 0, cv.width, cv.height);
  ctx.strokeStyle = ctx.fillStyle = '#ffd54a';
  ctx.lineWidth = 2;
  ctx.beginPath(); pts.forEach(p => ctx.lineTo(...p)); ctx.closePath(); ctx.stroke();
  pts.forEach(p => { ctx.beginPath(); ctx.arc(...p, 9, 0, 7); ctx.fill(); });
}

const pos = e => {
  const r = cv.getBoundingClientRect();
  return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height];
};
cv.onpointerdown = e => {
  const [x, y] = pos(e);
  const d = pts.map(p => Math.hypot(p[0] - x, p[1] - y));
  drag = d.indexOf(Math.min(...d));
  cv.setPointerCapture(e.pointerId);
};
cv.onpointermove = e => {
  if (drag < 0) return;
  const [x, y] = pos(e);
  pts[drag] = [Math.max(0, Math.min(cv.width, x)), Math.max(0, Math.min(cv.height, y))];
  draw();
};
cv.onpointerup = cv.onpointercancel = () => drag = -1;

// تصحيح المنظور: مصفوفة تحويل من مستطيل الناتج إلى الزوايا المحددة
function homography(q) {
  const from = [[0, 0], [W, 0], [W, H], [0, H]], m = [];
  from.forEach(([x, y], i) => {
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

function warp() {
  const s = src.width / cv.width;
  const h = homography(pts.map(p => [p[0] * s, p[1] * s]));
  const sd = src.getContext('2d').getImageData(0, 0, src.width, src.height);
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const oc = out.getContext('2d'), od = oc.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = h[6] * x + h[7] * y + 1;
    const u = Math.max(0, Math.min(src.width - 1, Math.round((h[0] * x + h[1] * y + h[2]) / z)));
    const v = Math.max(0, Math.min(src.height - 1, Math.round((h[3] * x + h[4] * y + h[5]) / z)));
    const i = (v * src.width + u) * 4;
    od.data.set(sd.data.subarray(i, i + 4), (y * W + x) * 4);
  }
  oc.putImageData(od, 0, 0);
  return out.toDataURL('image/jpeg', .92);
}

$('ok').onclick = () => { cards.push(warp()); render(); next(); };
$('skip').onclick = next;
$('crop').oncancel = () => queue.length = 0;

function flip(url, done) {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.translate(W, H); x.rotate(Math.PI); x.drawImage(img, 0, 0);
    done(c.toDataURL('image/jpeg', .92));
  };
  img.src = url;
}

function render() {
  $('cards').replaceChildren(...cards.map((url, i) => {
    const li = document.createElement('li'), img = new Image(), bar = document.createElement('div');
    img.src = url; img.alt = 'بطاقة ' + (i + 1);
    const add = (text, fn) => {
      const b = document.createElement('button');
      b.textContent = text; b.onclick = fn; bar.append(b);
    };
    add('قدّم', () => { if (i) { [cards[i - 1], cards[i]] = [cards[i], cards[i - 1]]; render(); } });
    add('اقلب', () => flip(url, u => { cards[i] = u; render(); }));
    add('حذف', () => { cards.splice(i, 1); render(); });
    li.append(img, bar);
    return li;
  }));
  const sheets = [];
  for (let p = 0; p < cards.length; p += 10) {
    const page = document.createElement('section');
    page.className = 'sheet';
    cards.slice(p, p + 10).forEach((url, i) => {
      const img = new Image(); img.src = url; img.alt = '';
      // الأولى يمين (الوجه) والثانية يسارها (الظهر)
      img.style.left = (i % 2 ? 16.4 : 108) / 210 * 100 + '%';
      img.style.top = (8 + Math.floor(i / 2) * 57) / 297 * 100 + '%';
      page.append(img);
    });
    sheets.push(page);
  }
  $('sheets').replaceChildren(...sheets);
  $('print').disabled = $('word').disabled = !cards.length;
}

$('print').onclick = () => print();

$('word').onclick = async () => {
  if (!window.docx) return alert('مكتبة الوورد لم تُحمّل، تأكد من الإنترنت.');
  const { Document, Packer, Paragraph, ImageRun, TextRun, AlignmentType } = docx;
  const pic = url => new ImageRun({
    data: Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0)),
    transformation: { width: 323.5, height: 204.1 }
  });
  const rows = [];
  for (let i = 0; i < cards.length; i += 2) {
    const runs = cards[i + 1]
      ? [pic(cards[i + 1]), new TextRun('     '), pic(cards[i])]
      : [pic(cards[i])];
    rows.push(new Paragraph({
      children: runs, alignment: AlignmentType.CENTER,
      spacing: { after: 110 }, pageBreakBefore: i > 0 && i % 10 === 0
    }));
  }
  const m = 340;
  const doc = new Document({ sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: m, bottom: m, left: m, right: m } } },
    children: rows
  }] });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await Packer.toBlob(doc));
  a.download = 'id-sheet.docx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

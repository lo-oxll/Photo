/* ===== البدلات المدنية (صور شفافة من مجلد suits) ===== */
const WOMEN = [56, 57, 59, 79];
const SUIT_IDS = Array.from({ length: 80 }, (_, i) => i + 1).filter(n => n !== 74 && n !== 77);
const suitCache = {};
const suitSrc = n => `suits/s${String(n).padStart(2, '0')}.webp`;

// البدلة تُحمَّل عند أول اختيار ثم يُعاد الرسم
function drawSuit(g, W, H) {
  const n = $('suit').value;
  if (!n) return;
  let img = suitCache[n];
  if (!img) {
    img = suitCache[n] = new Image();
    img.onload = draw;
    img.onerror = () => { delete suitCache[n]; alert('تعذر تحميل البدلة'); };
    img.src = suitSrc(n);
  }
  if (!img.complete || !img.naturalWidth) return;
  const u = W / 100, w = W * 1.15 * $('suitSize').value, h = w * img.naturalHeight / img.naturalWidth;
  g.drawImage(img, (W - w) / 2 + $('suitX').value * u, H * .72 + $('suitY').value * u, w, h);
}

function markSuit() {
  $('suitList').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.value === $('suit').value));
}
function resetSuit() {
  $('suit').value = ''; $('suitSize').value = 1; $('suitX').value = 0; $('suitY').value = 0;
  markSuit();
}

[['رجالي', false], ['نسائي', true]].forEach(([title, women]) => {
  const group = Object.assign(document.createElement('optgroup'), { label: title });
  SUIT_IDS.filter(n => WOMEN.includes(n) === women).sort((a, b) => (b === 80) - (a === 80)).forEach((n, i) => {
    const name = `${title} ${i + 1}`;
    group.append(new Option(name, n));
    const b = Object.assign(document.createElement('button'), { type: 'button', value: n, title: name });
    b.append(Object.assign(new Image(), { src: suitSrc(n), alt: name, loading: 'lazy' }));
    b.onclick = () => { $('suit').value = n; markSuit(); draw(); };
    $('suitList').append(b);
  });
  $('suit').append(group);
});
markSuit();
$('suit').oninput = () => { markSuit(); draw(); };
['suitSize', 'suitX', 'suitY'].forEach(id => $(id).oninput = draw);

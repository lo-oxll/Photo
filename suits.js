/* ===== البدلات الرسمية (رسم متجهي فوق الصورة) ===== */
const SUITS = {
  black: { jacket: '#17181b', lapel: '#24262b', shirt: '#fff', tie: '#101114' },
  navy: { jacket: '#1b2a4a', lapel: '#26395f', shirt: '#fff', tie: '#7a1f2b' },
  gray: { jacket: '#4a4e55', lapel: '#5b6068', shirt: '#eef2f8', tie: '#1d2b4f' },
  womanBlack: { jacket: '#17181b', lapel: '#26282d', shirt: '#fff' },
  womanNavy: { jacket: '#1b2a4a', lapel: '#293d66', shirt: '#fff' }
};

// الإحداثيات بوحدة 1% من عرض الصورة، ونقطة الأصل منتصف الياقة
function drawSuit(g, W, H) {
  const s = SUITS[$('suit').value];
  if (!s) return;
  const u = W / 100, k = +$('suitSize').value;
  const shape = (d, fill) => {
    const p = new Path2D(d);
    g.fillStyle = fill; g.fill(p);
    g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = .5; g.stroke(p);
  };
  const both = (d, fill) => { shape(d, fill); g.save(); g.scale(-1, 1); shape(d, fill); g.restore(); };
  g.save();
  g.translate(W / 2 + $('suitX').value * u, H * .73 + $('suitY').value * u);
  g.scale(u * k, u * k);
  // الجسم والكتفان
  shape('M-13 0 C-19 1 -34 4 -47 11 C-57 17 -61 34 -64 90 L64 90 C61 34 57 17 47 11 C34 4 19 1 13 0 L0 36 Z', s.jacket);
  // القميص
  shape('M-13 0 Q0 7 13 0 L0 37 Z', s.shirt);
  if (s.tie) {
    both('M-13 -1 L-1 9 L-7 16 L-15 4 Z', s.shirt); // ياقة القميص
    shape('M-3.5 9 L3.5 9 L2.4 14 L-2.4 14 Z', s.tie);
    shape('M-2.4 14 L2.4 14 L4 31 L0 37 L-4 31 Z', s.tie);
    both('M-13 1 L-22 8 L-17 14 L-21 17 L0 45 L0 37 Z', s.lapel);
  } else {
    both('M-13 0 L-23 10 L0 47 L0 36 Z', s.lapel);
  }
  shape('M0 44 L.01 90', s.jacket); // خط الإغلاق
  g.restore();
}

function resetSuit() {
  $('suit').value = ''; $('suitSize').value = 1; $('suitX').value = 0; $('suitY').value = 0;
}
['suit', 'suitSize', 'suitX', 'suitY'].forEach(id => $(id).oninput = draw);

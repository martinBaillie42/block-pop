// Draws the app icons with a headless browser. Run: node tools/make-icons.cjs
// (needs Playwright; only used when the icon design changes).
const { chromium } = require('playwright');
const path = require('path');

const html = (size, safe) => `<!doctype html><html><body style="margin:0">
<canvas id="c" width="${size}" height="${size}"></canvas>
<script>
const s = ${size}, ctx = document.getElementById('c').getContext('2d');
// Plain mid blue, matching the game background (style.css --bg).
ctx.fillStyle = '#2563d9'; ctx.fillRect(0, 0, s, s);
function mix(a, b, t) { const pa=parseInt(a.slice(1),16), pb=parseInt(b.slice(1),16); const m=(sh)=>Math.round(((pa>>sh)&255)+(((pb>>sh)&255)-((pa>>sh)&255))*t); return 'rgb('+m(16)+','+m(8)+','+m(0)+')'; }
// Same four-sided bevelled block as the game (js/main.js bevelSquare),
// with a slightly thicker outline so it reads at home-screen size.
function block(x, y, bs, c) {
  const ow = bs * 0.05; ctx.fillStyle = mix(c, '#000000', 0.62); ctx.fillRect(x, y, bs, bs);
  const x0 = x + ow, y0 = y + ow, x1 = x + bs - ow, y1 = y + bs - ow, b = (bs - ow * 2) * 0.13;
  const side = (col, p) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.closePath(); ctx.fill(); };
  side(mix(c, '#ffffff', 0.5), [x0, y0, x1, y0, x1 - b, y0 + b, x0 + b, y0 + b]);
  side(mix(c, '#000000', 0.34), [x0, y1, x1, y1, x1 - b, y1 - b, x0 + b, y1 - b]);
  side(mix(c, '#ffffff', 0.18), [x0, y0, x0 + b, y0 + b, x0 + b, y1 - b, x0, y1]);
  side(mix(c, '#000000', 0.16), [x1, y0, x1, y1, x1 - b, y1 - b, x1 - b, y0 + b]);
  ctx.fillStyle = c; ctx.fillRect(x0 + b, y0 + b, x1 - x0 - b * 2, y1 - y0 - b * 2);
}
// A 3x3 dark blue board (darker blue outline) with a T of blocks and one block blasting off the corner.
const area = s * ${safe};
const cell = area / 3, pad = cell * 0.04, off = (s - area) / 2;
ctx.fillStyle = '#0a2260'; ctx.fillRect(off - cell * 0.05, off - cell * 0.05, area + cell * 0.1, area + cell * 0.1);
ctx.fillStyle = '#123a8c'; ctx.fillRect(off, off, area, area);
ctx.fillStyle = '#1f4fae';
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) ctx.fillRect(off + c*cell + cell*0.05, off + r*cell + cell*0.05, cell*0.9, cell*0.9);
const cells = [[0,0,'#ff1f2d'],[0,1,'#ffe100'],[0,2,'#1f6bff'],[1,1,'#00c43a'],[2,1,'#a426ff'],[2,0,'#ff7a00']];
for (const [r, c, col] of cells) block(off + c*cell + pad, off + r*cell + pad, cell - 2*pad, col);
ctx.save(); ctx.translate(off + 2.55*cell, off + 2.35*cell); ctx.rotate(0.35);
block(-cell*0.45, -cell*0.45, cell*0.9, '#00d2ff'); ctx.restore();
</script></body></html>`;

(async () => {
  const browser = await chromium.launch();

  const out = path.join(__dirname, '..', 'icons');
  const jobs = [
    ['apple-touch-icon.png', 180, 0.78],
    ['icon-192.png', 192, 0.78],
    ['icon-512.png', 512, 0.78],
    ['icon-maskable-512.png', 512, 0.6],
  ];
  for (const [name, size, safe] of jobs) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(html(size, safe));
    await page.locator('#c').screenshot({ path: path.join(out, name) });
    await page.close();
  }
  await browser.close();
})();

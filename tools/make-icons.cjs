// Draws the app icons with a headless browser. Run: node tools/make-icons.cjs
// (needs Playwright; only used when the icon design changes).
const { chromium } = require('playwright');
const path = require('path');

const html = (size, safe) => `<!doctype html><html><body style="margin:0">
<canvas id="c" width="${size}" height="${size}"></canvas>
<script>
const s = ${size}, ctx = document.getElementById('c').getContext('2d');
const g = ctx.createLinearGradient(0, 0, 0, s);
g.addColorStop(0, '#8e7cf0'); g.addColorStop(1, '#5ec8e8');
ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
function mix(a, b, t) { const pa=parseInt(a.slice(1),16), pb=parseInt(b.slice(1),16); const m=(sh)=>Math.round(((pa>>sh)&255)+(((pb>>sh)&255)-((pa>>sh)&255))*t); return 'rgb('+m(16)+','+m(8)+','+m(0)+')'; }
function block(x, y, bs, c) {
  const r = bs * 0.24;
  ctx.fillStyle = mix(c, '#2a1b5c', 0.28); rr(x, y, bs, bs, r); ctx.fill();
  ctx.fillStyle = c; rr(x, y, bs, bs * 0.88, r); ctx.fill();
  ctx.globalAlpha = 0.7; ctx.fillStyle = mix(c, '#ffffff', 0.45);
  rr(x + bs*0.16, y + bs*0.12, bs*0.34, bs*0.16, bs*0.08); ctx.fill(); ctx.globalAlpha = 1;
}
// A 3x3 grid with a T of blocks and one block "popping" off the corner.
const area = s * ${safe};
const cell = area / 3, pad = cell * 0.06, off = (s - area) / 2;
const cells = [[0,0,'#ff5d73'],[0,1,'#ffd23f'],[0,2,'#3ec1f3'],[1,1,'#4cd97b'],[2,1,'#7c6cf2'],[2,0,'#ff9f43']];
ctx.fillStyle = 'rgba(42,26,110,0.25)';
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { rr(off + c*cell + pad, off + r*cell + pad, cell - 2*pad, cell - 2*pad, cell*0.2); ctx.fill(); }
for (const [r, c, col] of cells) block(off + c*cell + pad, off + r*cell + pad, cell - 2*pad, col);
ctx.save(); ctx.translate(off + 2.5*cell, off + 2.4*cell); ctx.rotate(0.25);
block(-cell*0.42, -cell*0.42, cell*0.84, '#ff7ad9'); ctx.restore();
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

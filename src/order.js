// Illustration: ordered silica spheres send back one colour; disturb them and the colour breaks up,
// until the stack is jumbled and uneven and nothing comes back (potch). Not to scale.
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

export function initOrder(reduced) {
  const cv = document.getElementById('order-canvas'), input = document.getElementById('order-range');
  if (!cv || !input) return;
  const out = document.getElementById('order-out'), read = document.getElementById('order-read');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, jit = [], visible = false;
  function fit() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const R = rng(42); jit = Array.from({ length: 2000 }, () => [R() * 2 - 1, R() * 2 - 1, R() * 2 - 1, R()]);
  }
  function draw(now) {
    if (!W) return;
    const d = +input.value / 100, t = reduced ? 0 : now / 1000;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b0a09'; ctx.fillRect(0, 0, W, H);
    const D = Math.max(16, Math.min(26, W / 22)), rowH = D * 0.866;
    // the colour that comes back: bright and single when ordered, patchy, then gone
    const order = Math.pow(1 - d, 1.6);
    let i = 0;
    for (let row = -1; row * rowH < H + D; row++) {
      for (let col = -1; col * D < W + D; col++, i++) {
        const j = jit[i % jit.length];
        const x = col * D + (row % 2 ? D / 2 : 0) + j[0] * d * D * 0.55;
        const y = row * rowH + j[1] * d * D * 0.55;
        const r = (D / 2) * (1 + j[2] * d * 0.45) * 0.94;
        // ordered patches survive longest: some spheres keep their place as disturbance grows
        const keep = j[3] > d * 1.15 ? 1 : 0;
        const glint = order * (0.55 + 0.45 * keep) * (0.75 + 0.25 * Math.sin(t * 1.6 + x * 0.02 + y * 0.015));
        const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
        g.addColorStop(0, `rgba(235,232,226,${0.95})`); g.addColorStop(1, 'rgba(120,116,110,.95)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        if (glint > 0.02) { ctx.fillStyle = `rgba(60,225,130,${glint * 0.78})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }
  function update() {
    const d = +input.value;
    out.textContent = d < 15 ? 'ordered' : d < 55 ? 'disturbed' : 'potch';
    read.textContent = d < 15 ? 'Tidy rows of one size: a bright, single colour.' : d < 55 ? 'Some rows slip and sizes vary: the colour breaks into patches and dims.' : 'Jumbled and uneven: no repeating gap, so no colour comes back. This is potch.';
  }
  function loop(now) { if (visible) draw(now); requestAnimationFrame(loop); }
  input.addEventListener('input', update); update();
  fit(); new ResizeObserver(fit).observe(cv);
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(cv);
  requestAnimationFrame(loop);
}

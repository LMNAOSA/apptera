// "How opal makes colour": a simplified Bragg sketch.
// For a close-packed stack of silica spheres (refractive index ~1.45) viewed straight on,
// the strongest reflection is near  λ ≈ 2 × d111 × n  with d111 ≈ 0.816 D, i.e. λ ≈ 2.37 × D.
// Educational simplification only: real opal has an effective index below that of solid
// silica, varying stacking, and colour that changes with viewing angle.
const K = 2 * 0.816 * 1.45;

function wavelengthToRGB(l) {
  let r = 0, g = 0, b = 0;
  if (l >= 380 && l < 440) { r = -(l - 440) / 60; b = 1; }
  else if (l < 490) { g = (l - 440) / 50; b = 1; }
  else if (l < 510) { g = 1; b = -(l - 510) / 20; }
  else if (l < 580) { r = (l - 510) / 70; g = 1; }
  else if (l < 645) { r = 1; g = -(l - 645) / 65; }
  else if (l <= 750) { r = 1; }
  let f = 1;
  if (l < 420) f = 0.35 + 0.65 * (l - 380) / 40; else if (l > 700) f = 0.35 + 0.65 * (750 - l) / 50;
  const c = (v) => Math.round(255 * Math.pow(Math.max(0, v * f), 0.8));
  return [c(r), c(g), c(b)];
}
function hueName(l) {
  if (l < 380) return 'ultraviolet, invisible to the eye';
  if (l < 450) return 'violet'; if (l < 495) return 'blue'; if (l < 570) return 'green';
  if (l < 590) return 'yellow'; if (l < 625) return 'orange'; if (l <= 750) return 'red';
  return 'infrared, invisible to the eye';
}

export function initSpheres(reduced) {
  const cv = document.getElementById('spheres-canvas');
  const input = document.getElementById('sphere-size');
  if (!cv || !input) return;
  const out = document.getElementById('sphere-out'), read = document.getElementById('sphere-read'), mark = document.getElementById('spectrum-mark');
  const ctx = cv.getContext('2d');
  let t0 = performance.now(), raf = 0, visible = true;

  function fit() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function draw(now = performance.now()) {
    const D = +input.value, lam = K * D, W = cv.clientWidth, H = cv.clientHeight;
    const vis = lam >= 380 && lam <= 750;
    const [cr, cg, cb] = vis ? wavelengthToRGB(lam) : [90, 80, 110];
    ctx.clearRect(0, 0, W, H);
    // stacked spheres: a close-packed stack seen side on, scaled with diameter
    const rad = 7 + (D - 150) / 200 * 9, dx = rad * 2, dy = rad * Math.sqrt(3);
    const top = H * 0.42;
    for (let row = 0; top + row * dy < H + rad; row++) {
      const off = row % 2 ? rad : 0;
      for (let x = -rad + off; x < W + rad; x += dx) {
        const y = top + row * dy;
        const g = ctx.createRadialGradient(x - rad * 0.35, y - rad * 0.4, rad * 0.1, x, y, rad);
        g.addColorStop(0, 'rgba(236,230,216,0.55)'); g.addColorStop(0.7, 'rgba(150,145,135,0.22)'); g.addColorStop(1, 'rgba(60,56,50,0.15)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad * 0.96, 0, Math.PI * 2); ctx.fill();
      }
    }
    // incoming white light and the single reflected colour
    const t = reduced ? 0 : (now - t0) / 1000;
    const hit = [W * 0.5, top - rad];
    ctx.lineCap = 'round';
    const beam = (x0, y0, x1, y1, col, wdt) => { ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
    beam(W * 0.16, 18, hit[0], hit[1], 'rgba(236,230,216,0.75)', 1.2);
    const pulse = 0.75 + 0.25 * Math.sin(t * 2.2);
    const col = `rgba(${cr},${cg},${cb},${vis ? 0.95 * pulse : 0.35})`;
    beam(hit[0], hit[1], W * 0.84, 18, col, vis ? 3 : 1.2);
    if (vis) {
      const halo = ctx.createRadialGradient(W * 0.84, 18, 0, W * 0.84, 18, 60);
      halo.addColorStop(0, `rgba(${cr},${cg},${cb},${0.45 * pulse})`); halo.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.fillStyle = halo; ctx.fillRect(W * 0.84 - 60, 0, 120, 80);
    }
    ctx.fillStyle = 'rgba(236,230,216,0.6)'; ctx.font = 'italic 380 15px "Fraunces Variable", Georgia, serif';
    ctx.fillText('white light in', W * 0.16 - 4, 40);
    ctx.textAlign = 'right'; ctx.fillText('one colour back', W * 0.84 + 4, 40); ctx.textAlign = 'left';
    if (!reduced && visible) raf = requestAnimationFrame(draw);
  }
  function update() {
    const D = +input.value, lam = K * D;
    out.textContent = `${D} nm`;
    read.textContent = `Strongest reflection near ${Math.round(lam / 5) * 5} nm: ${hueName(lam)}.`;
    mark.style.left = `${Math.min(100, Math.max(0, (lam - 380) / 370 * 100))}%`;
    mark.classList.toggle('off', lam < 380 || lam > 750);
    if (reduced || !raf) draw();
  }
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; cancelAnimationFrame(raf); raf = 0; if (visible) draw(); }).observe(cv);
  addEventListener('resize', () => { fit(); draw(); });
  input.addEventListener('input', update);
  fit(); update();
  window.__spheres = { set(v) { input.value = v; update(); } };
}

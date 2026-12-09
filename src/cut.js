// Illustration of a cut face through hard matrix opal: pale host-rock grains with opal in the
// gaps between them. Revealed by the blade as the chapter scrolls. Not a micrograph.
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

export function initCut(reduced, progress) {
  const cv = document.getElementById('cut-canvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, grains = [], flecks = [], visible = false;

  function build() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const R = rng(1337); grains = []; flecks = [];
    const tries = Math.round((W * H) / 40);
    for (let i = 0; i < tries && grains.length < 420; i++) {
      const x = R() * W, y = R() * H, rad = 7 + R() * R() * 24;
      if (grains.some((g) => Math.hypot(g.x - x, g.y - y) < (g.r + rad) * 0.86)) continue;
      const n = 6 + Math.floor(R() * 4), pts = [];
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + R() * 0.4; const rr = rad * (0.72 + R() * 0.32); pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
      grains.push({ x, y, r: rad, pts, tone: 0.78 + R() * 0.2 });
    }
    for (let i = 0; i < 260; i++) flecks.push({ x: R() * W, y: R() * H, s: 1 + R() * 2.6, hue: R() < 0.62 ? 140 + R() * 20 : 205 + R() * 25, ph: R() * 6.28 });
  }
  function outline() {
    // a rounded slab, as the stone would look sawn through
    const m = 10, l = m, r = W - m, t = m + 8, b = H - m;
    ctx.beginPath();
    ctx.moveTo(l + 30, t + 14); ctx.quadraticCurveTo(W * 0.5, t - 10, r - 40, t);
    ctx.quadraticCurveTo(r, t + 6, r - 6, t + 40); ctx.lineTo(r - 26, b - 26);
    ctx.quadraticCurveTo(r - 34, b, r - 70, b - 2); ctx.lineTo(l + 60, b - 6);
    ctx.quadraticCurveTo(l, b - 4, l + 4, b - 50); ctx.lineTo(l + 6, t + 50); ctx.quadraticCurveTo(l + 4, t + 18, l + 30, t + 14);
    ctx.closePath();
  }
  function draw(now) {
    if (!W) return;
    const p = reduced ? 1 : Math.min(1, Math.max(0, (progress() - 0.12) / 0.6));
    const edge = p * W;
    ctx.clearRect(0, 0, W, H);
    ctx.save(); outline(); ctx.clip();
    // the uncut rock surface, before the blade reaches it
    ctx.fillStyle = '#2b2620'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, edge, H); ctx.clip();
    ctx.fillStyle = '#0c1016'; ctx.fillRect(0, 0, W, H);   // opal in the gaps
    const t = now / 1000;
    for (const f of flecks) {
      const a = reduced ? 0.7 : 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.3 + f.ph));
      ctx.fillStyle = `hsla(${f.hue}, 85%, 58%, ${a})`; ctx.fillRect(f.x, f.y, f.s, f.s);
    }
    for (const g of grains) {
      ctx.beginPath(); g.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
      const c = Math.round(205 * g.tone), d = Math.round(192 * g.tone), e = Math.round(170 * g.tone);
      ctx.fillStyle = `rgb(${c},${d},${e})`; ctx.fill();
      ctx.strokeStyle = 'rgba(40,34,28,.55)'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
    ctx.save(); outline(); ctx.strokeStyle = 'rgba(236,230,216,.28)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    // the blade's kerf
    if (p > 0 && p < 1) { ctx.fillStyle = 'rgba(228,204,149,.9)'; ctx.fillRect(edge - 1, 0, 2, H); }
    // labels, once there is something to label
    if (p > 0.55) {
      const a = Math.min(1, (p - 0.55) / 0.2);
      ctx.globalAlpha = a;
      const g = grains.filter((q) => q.x < edge - 20 && q.x > W * 0.12 && q.y > H * 0.3 && q.y < H * 0.7).sort((m, n) => n.r - m.r)[0];
      ctx.font = '450 14px "Familjen Grotesk Variable", Arial, sans-serif'; ctx.textBaseline = 'middle';
      if (g) label(g.x, g.y, Math.min(W - 150, g.x + 46), Math.max(22, g.y - 52), 'host-rock grains');
      label(W * 0.2, H * 0.78, W * 0.06, H * 0.95, 'opal between the grains', true);
      ctx.globalAlpha = 1;
    }
  }
  function label(x, y, lx, ly, text) {
    ctx.strokeStyle = 'rgba(228,204,149,.95)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(lx, ly); ctx.lineTo(lx + 8, ly); ctx.stroke();
    const w = ctx.measureText(text).width + 14;
    ctx.fillStyle = 'rgba(13,11,9,.86)'; ctx.fillRect(lx + 8, ly - 12, w, 24);
    ctx.fillStyle = '#ece6d8'; ctx.fillText(text, lx + 15, ly + 1);
  }
  function loop(now) { if (visible) draw(now); requestAnimationFrame(loop); }
  build();
  new ResizeObserver(() => build()).observe(cv);
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(cv);
  requestAnimationFrame(loop);
}

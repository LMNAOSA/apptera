// Illustration only: liquid wicking up through a coarse, poorly sorted grain framework,
// the way rainbow ("concrete") matrix soaks things up. Not a simulation of real pore sizes.
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

export function initSponge(reduced) {
  const cv = document.getElementById('sponge-canvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, grains = [], fill = null, cols = 0, rows = 0, cell = 3, maxT = 1, raf = 0, visible = false;
  const t0 = performance.now();

  function build() {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rand = rng(7);
    // poorly sorted grains: many small, some large, a few boulders
    grains = [];
    for (let i = 0; i < 4000 && grains.length < 150; i++) {
      const u = rand(), rad = u < 0.6 ? 4 + rand() * 7 : u < 0.92 ? 10 + rand() * 10 : 20 + rand() * 14;
      const x = rand() * W, y = rand() * H;
      if (grains.every((g) => Math.hypot(g.x - x, g.y - y) > g.r + rad + 2.2)) {
        const pts = []; const n = 9;
        for (let k = 0; k < n; k++) pts.push(rad * (0.78 + rand() * 0.3));
        grains.push({ x, y, r: rad, pts, rot: rand() * 6.28, tone: 0.75 + rand() * 0.25, fleck: rand() < 0.22 ? (rand() < 0.6 ? 'g' : 'b') : null });
      }
    }
    // pore network: cells outside grains; wicking time by Dijkstra from the bottom edge
    cols = Math.ceil(W / cell); rows = Math.ceil(H / cell);
    const solid = new Uint8Array(cols * rows);
    for (const g of grains) {
      const x0 = Math.max(0, Math.floor((g.x - g.r) / cell)), x1 = Math.min(cols - 1, Math.ceil((g.x + g.r) / cell));
      const y0 = Math.max(0, Math.floor((g.y - g.r) / cell)), y1 = Math.min(rows - 1, Math.ceil((g.y + g.r) / cell));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (Math.hypot((x + 0.5) * cell - g.x, (y + 0.5) * cell - g.y) < g.r * 0.86) solid[y * cols + x] = 1;
    }
    fill = new Float32Array(cols * rows).fill(Infinity);
    const heap = []; const push = (t, i) => { heap.push([t, i]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
    for (let x = 0; x < cols; x++) { const i = (rows - 1) * cols + x; if (!solid[i]) { fill[i] = 0; push(0, i); } }
    const cost = new Float32Array(cols * rows); for (let i = 0; i < cost.length; i++) cost[i] = 0.6 + rand() * 1.4;
    while (heap.length) {
      const [t, i] = pop(); if (t > fill[i]) continue;
      const x = i % cols, y = (i / cols) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx; if (solid[j]) continue;
        const nt = t + cost[j] * (dy === -1 ? 0.9 : 1.15);
        if (nt < fill[j]) { fill[j] = nt; push(nt, j); }
      }
    }
    maxT = 1; for (const v of fill) if (v !== Infinity && v > maxT) maxT = v;
  }

  function draw(now = performance.now()) {
    if (!fill) return;
    const cycle = 9, t = reduced ? 0.6 : ((now - t0) / 1000 % cycle) / (cycle - 2);   // 2 s hold at the end
    const front = Math.min(1, t) * maxT;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#16120e'; ctx.fillRect(0, 0, W, H);
    // liquid in the pores
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const v = fill[y * cols + x]; if (v > front) continue;
      const edge = Math.min(1, (front - v) / (maxT * 0.05));
      ctx.fillStyle = `rgba(${Math.round(120 + 70 * edge)},${Math.round(84 + 50 * edge)},${Math.round(34 + 20 * edge)},${0.55 + 0.4 * edge})`;
      ctx.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5);
    }
    // the grains themselves
    for (const g of grains) {
      ctx.beginPath();
      g.pts.forEach((r, k) => { const a = g.rot + (k / g.pts.length) * Math.PI * 2; const px = g.x + Math.cos(a) * r, py = g.y + Math.sin(a) * r; k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
      ctx.closePath();
      const c = Math.round(150 * g.tone);
      ctx.fillStyle = `rgb(${c},${Math.round(c * 0.96)},${Math.round(c * 0.9)})`; ctx.fill();
      if (g.fleck) {
        const tw = reduced ? 0.8 : 0.55 + 0.45 * Math.sin(now / 600 + g.x);
        ctx.fillStyle = g.fleck === 'g' ? `rgba(90,230,140,${tw})` : `rgba(90,170,255,${tw})`;
        ctx.beginPath(); ctx.arc(g.x + g.r * 0.25, g.y - g.r * 0.2, Math.max(1.2, g.r * 0.14), 0, 7); ctx.fill();
      }
    }
    if (!reduced && visible) raf = requestAnimationFrame(draw);
  }
  build(); draw();
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; cancelAnimationFrame(raf); if (visible) draw(); }).observe(cv);
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { build(); draw(); }, 150); });
}

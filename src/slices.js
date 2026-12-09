// Still cross-sections. Concrete (rainbow) matrix is coarse and open, with colour as
// scattered points. Hard matrix is a fine, tight groundmass with opal in sheets.
// Illustrations of a cut face, not thin sections, and not a saw.
function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

function grain(ctx, x, y, rad, rot, rand, rgb, tone, n) {
  ctx.beginPath();
  for (let k = 0; k < n; k++) {
    const a = rot + (k / n) * Math.PI * 2;
    const rr = rad * (0.78 + rand() * 0.28);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
  const c = rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * tone))));
  ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
  ctx.fill();
}

function drawConcrete(ctx, W, H) {
  const rand = rng(11);
  const u = Math.min(W, H * 1.7) / 280;
  ctx.fillStyle = '#0e0c0a';
  ctx.fillRect(0, 0, W, H);
  const specs = [];
  for (let i = 0; i < 7; i++) specs.push([22 * u + rand() * 16 * u, rand() > 0.3 ? [132, 104, 78] : [104, 86, 66]]);
  for (let i = 0; i < 18; i++) specs.push([11 * u + rand() * 9 * u, rand() > 0.3 ? [104, 86, 66] : [78, 66, 54]]);
  const grains = [];
  for (const [rad, col] of specs) {
    for (let t = 0; t < 90; t++) {
      const x = rand() * W, y = rand() * H;
      if (grains.every((g) => Math.hypot(g.x - x, g.y - y) > g.r + rad + 7 * u)) {
        grains.push({ x, y, r: rad, col });
        break;
      }
    }
  }
  for (const g of grains) grain(ctx, g.x, g.y, g.r, rand() * 6.28, rand, g.col, 0.82 + rand() * 0.28, g.r > 18 * u ? 8 : 7);
  let placed = 0;
  const cap = Math.round(28 + u * 8);
  for (let i = 0; i < 6000 && placed < cap; i++) {
    const x = rand() * W, y = rand() * H;
    if (grains.some((g) => Math.hypot(g.x - x, g.y - y) < g.r * 0.9)) continue;
    let near = 99;
    for (const g of grains) near = Math.min(near, Math.hypot(g.x - x, g.y - y) - g.r);
    if (near > 9 * u || near < 1.1 * u) continue;
    ctx.fillStyle = rand() > 0.42 ? 'rgb(78,196,124)' : 'rgb(92,148,226)';
    ctx.beginPath();
    ctx.arc(x, y, (1.4 + rand() * 1.3) * u, 0, Math.PI * 2);
    ctx.fill();
    placed++;
  }
}

function drawHard(ctx, W, H) {
  const rand = rng(29);
  ctx.fillStyle = '#1c1a17';
  ctx.fillRect(0, 0, W, H);
  const spacing = Math.max(7, Math.min(W, H) / 18);
  let y = spacing * 0.3;
  let row = 0;
  while (y < H + spacing) {
    let x = row % 2 === 0 ? spacing * 0.2 : spacing * 0.7;
    while (x < W + spacing) {
      const jx = x + (rand() - 0.5) * spacing * 0.55;
      const jy = y + (rand() - 0.5) * spacing * 0.55;
      const rad = spacing * (0.46 + rand() * 0.1);
      const col = rand() > 0.45 ? [176, 166, 150] : [150, 140, 124];
      grain(ctx, jx, jy, rad, rand() * 6.28, rand, col, 0.88 + rand() * 0.16, 7);
      x += spacing * (0.9 + rand() * 0.18);
    }
    y += spacing * (0.76 + rand() * 0.14);
    row++;
  }
  const vein = (y0, amp, phase, width, core, glow) => {
    const stroke = (style, wdt) => {
      ctx.beginPath();
      let first = true;
      for (let x = -8; x < W + 8; x += 6) {
        const yy = y0 + Math.sin(x * 0.021 + phase) * amp + Math.sin(x * 0.057 + phase * 1.7) * amp * 0.28;
        if (first) { ctx.moveTo(x, yy); first = false; } else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = style;
      ctx.lineWidth = wdt;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    stroke(glow, width + Math.max(2, spacing * 0.28));
    stroke(core, width);
  };
  vein(H * 0.36, Math.min(14, H * 0.045), 0.3, Math.max(1.6, spacing * 0.16), 'rgb(52,176,112)', 'rgb(24,78,54)');
  vein(H * 0.67, Math.min(11, H * 0.035), 2.2, Math.max(1.4, spacing * 0.13), 'rgb(70,130,210)', 'rgb(26,52,100)');
  const px = W * 0.76, py = H * 0.22, pr = Math.max(5, spacing * 0.7);
  ctx.fillStyle = 'rgb(36,110,72)';
  ctx.beginPath();
  ctx.ellipse(px, py, pr, pr * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgb(150,220,170)';
  ctx.beginPath();
  ctx.ellipse(px - pr * 0.08, py, pr * 0.32, pr * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
}

export function initSlices() {
  const panes = [
    ['slice-concrete', drawConcrete],
    ['slice-hard', drawHard],
  ];
  const fit = () => {
    for (const [id, draw] of panes) {
      const cv = document.getElementById(id);
      if (!cv) continue;
      const r = cv.getBoundingClientRect();
      if (r.width < 2) continue;
      const dpr = Math.min(2, devicePixelRatio || 1);
      cv.width = Math.round(r.width * dpr);
      cv.height = Math.round(r.height * dpr);
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(ctx, r.width, r.height);
    }
  };
  fit();
  let rt;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(fit, 120); });
}

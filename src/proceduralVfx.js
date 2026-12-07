/**
 * Procedural HD VFX Generator (ispirato all'architettura dual-buffer di patch-gg/pixelfx - Sprite Fusion, MIT).
 * Pre-genera a startup frame animati HD con sfumatura morbida, anti-aliasing e bagliore additivo
 * (Light Buffer + Color Buffer su Canvas 2D), zero dipendenze esterne e 0 GC in combattimento.
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

function fillRadialGlow(ctx, x, y, rOuter, stops) {
  if (rOuter <= 0) return;
  const grad = ctx.createRadialGradient(x, y, 0, x, y, rOuter);
  for (let i = 0; i < stops.length; i++) {
    grad.addColorStop(stops[i][0], stops[i][1]);
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, rOuter, 0, Math.PI * 2);
  ctx.fill();
}

function withAdditive(ctx, fn) {
  const prev = ctx.globalCompositeOperation;
  try {
    ctx.globalCompositeOperation = 'lighter';
    fn();
  } finally {
    ctx.globalCompositeOperation = prev || 'source-over';
  }
}

function drawStarSpark(ctx, x, y, outerR, innerR, rot, fillStyle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = Math.cos(ang) * r;
    const py = Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFlameFrame(ctx, w, h, frameIdx, totalFrames, palette) {
  const phase = (frameIdx / totalFrames) * Math.PI * 2;
  const cx = w * 0.5;
  const baseY = h * 0.79;

  // 1. Light Buffer: alone morbido di base
  fillRadialGlow(ctx, cx, baseY - 12, w * 0.44, [
    [0, palette.bloomCore],
    [0.45, palette.bloomMid],
    [1, 'rgba(0,0,0,0)']
  ]);

  // 2. Color Buffer: 3 lingue di fuoco sinuose con gradienti verticali
  const tongues = [
    { offX: -8, scaleW: 0.72, height: h * 0.48, speed: 1, shift: 0.4, colorTop: palette.outerTop, colorBot: palette.outerBot },
    { offX: 8, scaleW: 0.68, height: h * 0.45, speed: 1, shift: 2.3, colorTop: palette.outerTop, colorBot: palette.outerBot },
    { offX: 0, scaleW: 1.0, height: h * 0.62, speed: 1, shift: 1.1, colorTop: palette.midTop, colorBot: palette.midBot }
  ];

  for (let t = 0; t < tongues.length; t++) {
    const tg = tongues[t];
    const swayTop = Math.sin(phase * tg.speed + tg.shift) * 9;
    const swayMid = Math.cos(phase * tg.speed + tg.shift * 0.7) * 6;
    const topY = baseY - tg.height * (0.9 + Math.sin(phase + tg.shift) * 0.1);
    const halfW = (w * 0.19) * tg.scaleW;

    const grad = ctx.createLinearGradient(cx, topY, cx, baseY + 6);
    grad.addColorStop(0, tg.colorTop);
    grad.addColorStop(0.55, tg.colorBot);
    grad.addColorStop(1, palette.baseHot);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx + tg.offX - halfW, baseY);
    ctx.bezierCurveTo(
      cx + tg.offX - halfW * 1.15 + swayMid * 0.4,
      baseY - tg.height * 0.38,
      cx + tg.offX - halfW * 0.35 + swayMid,
      baseY - tg.height * 0.72,
      cx + tg.offX + swayTop,
      topY
    );
    ctx.bezierCurveTo(
      cx + tg.offX + halfW * 0.45 + swayMid,
      baseY - tg.height * 0.68,
      cx + tg.offX + halfW * 1.1 + swayMid * 0.3,
      baseY - tg.height * 0.34,
      cx + tg.offX + halfW,
      baseY
    );
    ctx.quadraticCurveTo(cx + tg.offX, baseY + 8, cx + tg.offX - halfW, baseY);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Light Buffer additivo: nucleo incandescente + scintille ascendenti loopate
  withAdditive(ctx, () => {
    const coreH = h * 0.30;
    const coreSway = Math.sin(phase + 1.1) * 4;
    fillRadialGlow(ctx, cx + coreSway * 0.3, baseY - coreH * 0.42, w * 0.24, [
      [0, 'rgba(255,255,255,0.92)'],
      [0.45, palette.baseHot],
      [1, 'rgba(0,0,0,0)']
    ]);

    for (let s = 0; s < 4; s++) {
      const p = ((frameIdx / totalFrames) + s * 0.25) % 1;
      const sy = baseY - 12 - p * (h * 0.66);
      const sx = cx + Math.sin(phase + s * 2.1) * (9 + p * 7);
      const alpha = Math.sin(p * Math.PI);
      const rad = (1 - p * 0.45) * 3.2;
      fillRadialGlow(ctx, sx, sy, rad * 2.6, [
        [0, `rgba(255,255,255,${(alpha * 0.85).toFixed(2)})`],
        [0.5, palette.sparkGlow],
        [1, 'rgba(0,0,0,0)']
      ]);
    }
  });
}

function drawFrostNovaFrame(ctx, w, h, frameIdx, totalFrames) {
  const t = frameIdx / (totalFrames - 1);
  const ease = 1 - Math.pow(1 - t, 2.4);
  const fade = Math.sin(Math.min(1, t * 1.05) * Math.PI * 0.88 + 0.12) * (1 - t * 0.82);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = w * 0.45;
  const ringR = maxR * (0.18 + ease * 0.82);

  // Light Buffer: mist glaciale soffuso
  fillRadialGlow(ctx, cx, cy, ringR * 1.12, [
    [0, `rgba(224,242,254,${(0.42 * (1 - t)).toFixed(2)})`],
    [0.52, `rgba(56,189,248,${(0.36 * fade).toFixed(2)})`],
    [0.85, `rgba(14,165,233,${(0.18 * fade).toFixed(2)})`],
    [1, 'rgba(0,0,0,0)']
  ]);

  // Color Buffer: anello esterno frastagliato cristallino
  const spikes = 16;
  ctx.save();
  ctx.strokeStyle = `rgba(125,211,252,${(0.9 * fade).toFixed(2)})`;
  ctx.lineWidth = Math.max(1.5, 5.5 * (1 - t * 0.65));
  ctx.beginPath();
  for (let i = 0; i <= spikes; i++) {
    const ang = (i / spikes) * Math.PI * 2 + t * 0.25;
    const jag = i % 2 === 0 ? 1.06 : 0.88;
    const rx = cx + Math.cos(ang) * ringR * jag;
    const ry = cy + Math.sin(ang) * ringR * jag;
    if (i === 0) ctx.moveTo(rx, ry);
    else ctx.lineTo(rx, ry);
  }
  ctx.closePath();
  ctx.stroke();

  // Schegge di ghiaccio radiali
  const rng = mulberry32(7103);
  for (let s = 0; s < 10; s++) {
    const ang = (s / 10) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const dist = ringR * (0.58 + rng() * 0.36);
    const tipR = dist + 14 * (1 - t * 0.45);
    const side = 4.2 * (1 - t * 0.5);
    const bx = cx + Math.cos(ang) * dist;
    const by = cy + Math.sin(ang) * dist;
    const tx = cx + Math.cos(ang) * tipR;
    const ty = cy + Math.sin(ang) * tipR;
    const px = -Math.sin(ang) * side;
    const py = Math.cos(ang) * side;

    ctx.fillStyle = `rgba(224,242,254,${(0.86 * fade).toFixed(2)})`;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(bx + px, by + py);
    ctx.lineTo(bx - px, by - py);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Light Buffer additivo: corona runica + scintille
  withAdditive(ctx, () => {
    ctx.strokeStyle = `rgba(240,249,255,${(0.85 * fade).toFixed(2)})`;
    ctx.lineWidth = Math.max(1, 2.5 * (1 - t * 0.5));
    ctx.beginPath();
    ctx.arc(cx, cy, ringR * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    for (let s = 0; s < 6; s++) {
      const ang = (s / 6) * Math.PI * 2 + t * 0.9;
      const sx = cx + Math.cos(ang) * ringR * 0.72;
      const sy = cy + Math.sin(ang) * ringR * 0.72;
      drawStarSpark(ctx, sx, sy, 6 * fade, 1.8 * fade, ang, `rgba(240,249,255,${(0.9 * fade).toFixed(2)})`);
    }
  });
}

function drawShadowVortexFrame(ctx, w, h, frameIdx, totalFrames) {
  const t = frameIdx / (totalFrames - 1);
  const fade = Math.sin(Math.min(1, t) * Math.PI) * 0.95 + (t < 0.2 ? 0.25 : 0);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = w * 0.44;
  const rotBase = t * Math.PI * 2.4;

  fillRadialGlow(ctx, cx, cy, maxR * (0.72 + t * 0.28), [
    [0, `rgba(240,171,252,${(0.34 * fade).toFixed(2)})`],
    [0.5, `rgba(168,85,247,${(0.32 * fade).toFixed(2)})`],
    [1, 'rgba(0,0,0,0)']
  ]);

  withAdditive(ctx, () => {
    for (let arm = 0; arm < 4; arm++) {
      const a0 = rotBase + (arm * Math.PI) / 2;
      const rArm = maxR * (0.36 + t * 0.62);
      ctx.strokeStyle = arm % 2 === 0
        ? `rgba(240,171,252,${(0.88 * fade).toFixed(2)})`
        : `rgba(192,132,252,${(0.76 * fade).toFixed(2)})`;
      ctx.lineWidth = Math.max(1.5, (5.5 - arm * 0.4) * (1 - t * 0.5));
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, rArm * (0.68 + arm * 0.08), a0, a0 + 1.55);
      ctx.stroke();

      const tipX = cx + Math.cos(a0 + 1.55) * rArm * (0.68 + arm * 0.08);
      const tipY = cy + Math.sin(a0 + 1.55) * rArm * (0.68 + arm * 0.08);
      drawStarSpark(ctx, tipX, tipY, 5.5 * fade, 1.6 * fade, a0, `rgba(253,244,255,${(0.9 * fade).toFixed(2)})`);
    }
    fillRadialGlow(ctx, cx, cy, maxR * 0.25 * (1 - t * 0.5), [
      [0, `rgba(255,255,255,${(0.82 * fade).toFixed(2)})`],
      [1, 'rgba(0,0,0,0)']
    ]);
  });
}

function drawLightningBurstFrame(ctx, w, h, frameIdx, totalFrames) {
  const t = frameIdx / (totalFrames - 1);
  const flash = t < 0.25 ? 1 : Math.max(0, 1 - (t - 0.25) / 0.75);
  const cx = w * 0.5;
  const footY = h * 0.78;
  const rng = mulberry32(4200 + frameIdx * 131);

  // Light Buffer: impatto a terra + bagliore colonna
  fillRadialGlow(ctx, cx, footY, w * 0.46, [
    [0, `rgba(240,249,255,${(0.95 * flash).toFixed(2)})`],
    [0.32, `rgba(56,189,248,${(0.68 * flash).toFixed(2)})`],
    [0.75, `rgba(37,99,235,${(0.28 * flash).toFixed(2)})`],
    [1, 'rgba(0,0,0,0)']
  ]);

  // Color + Additive: saetta principale spezzata dall'alto al suolo + 2 rami
  withAdditive(ctx, () => {
    const drawBolt = (pts, outerW, innerW, alpha) => {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(56,189,248,${(alpha * 0.72).toFixed(2)})`;
      ctx.lineWidth = outerW;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
        else ctx.lineTo(pts[i][0], pts[i][1]);
      }
      ctx.stroke();

      ctx.strokeStyle = `rgba(240,249,255,${alpha.toFixed(2)})`;
      ctx.lineWidth = innerW;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
        else ctx.lineTo(pts[i][0], pts[i][1]);
      }
      ctx.stroke();
    };

    const mainPts = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const jitter = i === 0 || i === steps ? 0 : (rng() - 0.5) * 26;
      mainPts.push([cx + jitter, 8 + frac * (footY - 8)]);
    }
    drawBolt(mainPts, 10 * flash + 1, 3.2 * flash + 0.6, flash);

    // Rami secondari
    for (let b = 0; b < 2; b++) {
      const startPt = mainPts[2 + b];
      const dir = b === 0 ? -1 : 1;
      const branch = [
        startPt,
        [startPt[0] + dir * (14 + rng() * 12), startPt[1] + 22],
        [startPt[0] + dir * (24 + rng() * 14), startPt[1] + 46]
      ];
      drawBolt(branch, 5 * flash + 0.5, 1.8 * flash, flash * 0.8);
    }

    // Onda elettrica al suolo
    const ringR = w * (0.14 + t * 0.34);
    ctx.strokeStyle = `rgba(186,230,253,${(0.85 * flash).toFixed(2)})`;
    ctx.lineWidth = 2.6 * flash + 0.5;
    ctx.beginPath();
    ctx.ellipse(cx, footY, ringR, ringR * 0.48, 0, 0, Math.PI * 2);
    ctx.stroke();
  });
}

function drawImpactSlashFrame(ctx, w, h, frameIdx, totalFrames) {
  const t = frameIdx / (totalFrames - 1);
  const fade = 1 - Math.pow(t, 1.5);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = w * (0.28 + t * 0.14);

  fillRadialGlow(ctx, cx, cy, w * 0.42, [
    [0, `rgba(255,255,255,${(0.55 * fade).toFixed(2)})`],
    [0.4, `rgba(251,191,36,${(0.36 * fade).toFixed(2)})`],
    [1, 'rgba(0,0,0,0)']
  ]);

  withAdditive(ctx, () => {
    const startA = -Math.PI * 0.78 + t * 0.45;
    const endA = Math.PI * 0.35 + t * 0.55;
    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(251,191,36,${(0.85 * fade).toFixed(2)})`;
    ctx.lineWidth = 9 * fade + 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, startA, endA);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255,255,255,${(0.95 * fade).toFixed(2)})`;
    ctx.lineWidth = 3.6 * fade + 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, startA + 0.15, endA - 0.1);
    ctx.stroke();

    drawStarSpark(ctx, cx, cy, 14 * (1 - t * 0.7), 3.4 * (1 - t * 0.7), t * 1.4, `rgba(255,255,255,${fade.toFixed(2)})`);
  });
}

function drawExplosionHdFrame(ctx, w, h, frameIdx, totalFrames) {
  const t = frameIdx / (totalFrames - 1);
  const ease = 1 - Math.pow(1 - t, 2.2);
  const fade = t < 0.15 ? 1 : Math.max(0, 1 - (t - 0.15) / 0.85);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = w * 0.46;
  const curR = maxR * (0.22 + ease * 0.78);

  // Light Buffer: aura morbida
  fillRadialGlow(ctx, cx, cy, curR * 1.08, [
    [0, `rgba(255,255,255,${(0.9 * fade).toFixed(2)})`],
    [0.3, `rgba(253,186,116,${(0.7 * fade).toFixed(2)})`],
    [0.65, `rgba(249,115,22,${(0.4 * fade).toFixed(2)})`],
    [1, 'rgba(0,0,0,0)']
  ]);

  // Color Buffer: sbuffi caldi periferici
  const rng = mulberry32(9901);
  for (let p = 0; p < 7; p++) {
    const ang = (p / 7) * Math.PI * 2 + rng() * 0.5;
    const dist = curR * (0.42 + t * 0.42);
    const px = cx + Math.cos(ang) * dist;
    const py = cy + Math.sin(ang) * dist;
    const puffR = w * (0.14 - t * 0.06);
    fillRadialGlow(ctx, px, py, Math.max(3, puffR), [
      [0, `rgba(254,215,170,${(0.65 * fade).toFixed(2)})`],
      [0.55, `rgba(249,115,22,${(0.45 * fade).toFixed(2)})`],
      [1, 'rgba(0,0,0,0)']
    ]);
  }

  // Light Buffer additivo: anello d'urto e scintille
  withAdditive(ctx, () => {
    ctx.strokeStyle = `rgba(254,240,138,${(0.85 * fade).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.2, 4.5 * (1 - t));
    ctx.beginPath();
    ctx.arc(cx, cy, curR * 0.92, 0, Math.PI * 2);
    ctx.stroke();

    for (let s = 0; s < 8; s++) {
      const ang = (s / 8) * Math.PI * 2 + 0.3;
      const sd = curR * (0.55 + t * 0.45);
      const sx = cx + Math.cos(ang) * sd;
      const sy = cy + Math.sin(ang) * sd;
      fillRadialGlow(ctx, sx, sy, 5 * fade + 1, [
        [0, `rgba(255,255,255,${fade.toFixed(2)})`],
        [1, 'rgba(0,0,0,0)']
      ]);
    }
  });
}

function drawHolyBurstFrame(ctx, w, h, frameIdx, totalFrames) {
  const t = frameIdx / (totalFrames - 1);
  const fade = t < 0.2 ? 1 : Math.max(0, 1 - (t - 0.2) / 0.8);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = w * 0.45;
  const ringR = maxR * (0.2 + t * 0.8);

  fillRadialGlow(ctx, cx, cy, maxR * 0.95, [
    [0, `rgba(255,255,255,${(0.85 * fade).toFixed(2)})`],
    [0.35, `rgba(254,240,138,${(0.55 * fade).toFixed(2)})`],
    [0.75, `rgba(245,158,11,${(0.24 * fade).toFixed(2)})`],
    [1, 'rgba(0,0,0,0)']
  ]);

  withAdditive(ctx, () => {
    // Raggi solari ruotanti
    for (let r = 0; r < 6; r++) {
      const ang = (r / 6) * Math.PI + t * 0.4;
      const len = maxR * (0.65 + t * 0.35);
      ctx.strokeStyle = `rgba(254,240,138,${(0.62 * fade).toFixed(2)})`;
      ctx.lineWidth = Math.max(1.5, 4.5 * fade);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(ang) * len, cy - Math.sin(ang) * len);
      ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
      ctx.stroke();
    }

    ctx.strokeStyle = `rgba(254,249,195,${(0.9 * fade).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.5, 3.6 * fade);
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    for (let s = 0; s < 5; s++) {
      const p = (t + s * 0.2) % 1;
      const sx = cx + Math.sin(s * 2.4 + t * 4) * maxR * 0.45;
      const sy = cy + 16 - p * maxR * 0.95;
      drawStarSpark(ctx, sx, sy, 6 * fade, 1.8 * fade, t * 2, `rgba(255,255,255,${(0.88 * fade).toFixed(2)})`);
    }
  });
}

function drawChestBeaconFrame(ctx, w, h, frameIdx, totalFrames) {
  const phase = (frameIdx / totalFrames) * Math.PI * 2;
  const cx = w * 0.5;
  const baseY = h * 0.84;
  const pulse = 0.88 + Math.sin(phase) * 0.12;

  fillRadialGlow(ctx, cx, baseY - 6, w * 0.44 * pulse, [
    [0, 'rgba(254,240,138,0.46)'],
    [0.5, 'rgba(245,158,11,0.22)'],
    [1, 'rgba(0,0,0,0)']
  ]);

  withAdditive(ctx, () => {
    const colW = w * 0.19 * pulse;
    const topY = h * 0.08;
    const grad = ctx.createLinearGradient(cx, topY, cx, baseY);
    grad.addColorStop(0, 'rgba(254,240,138,0)');
    grad.addColorStop(0.55, 'rgba(254,240,138,0.26)');
    grad.addColorStop(1, 'rgba(255,255,255,0.52)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - colW, topY, colW * 2, baseY - topY);

    for (let s = 0; s < 4; s++) {
      const p = ((frameIdx / totalFrames) + s * 0.25) % 1;
      const sx = cx + Math.sin(phase + s * 1.9) * (w * 0.2);
      const sy = baseY - 8 - p * (h * 0.68);
      const alpha = Math.sin(p * Math.PI) * 0.88;
      drawStarSpark(ctx, sx, sy, 4.8, 1.5, phase + s, `rgba(254,249,195,${alpha.toFixed(2)})`);
    }
  });
}

function drawPickupSparkFrame(ctx, w, h, frameIdx, totalFrames) {
  const t = frameIdx / (totalFrames - 1);
  const fade = 1 - Math.pow(t, 1.4);
  const cx = w * 0.5;
  const cy = h * 0.5;

  withAdditive(ctx, () => {
    fillRadialGlow(ctx, cx, cy, w * (0.24 + t * 0.2), [
      [0, `rgba(255,255,255,${(0.9 * fade).toFixed(2)})`],
      [0.45, `rgba(125,211,252,${(0.55 * fade).toFixed(2)})`],
      [1, 'rgba(0,0,0,0)']
    ]);
    drawStarSpark(ctx, cx, cy, w * 0.34 * (1 - t * 0.5), w * 0.08 * (1 - t * 0.5), t * 1.2, `rgba(255,255,255,${fade.toFixed(2)})`);
  });
}

function drawRuneAuraLoopFrame(ctx, w, h, frameIdx, totalFrames) {
  const phase = (frameIdx / totalFrames) * Math.PI * 2;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = w * 0.37;

  fillRadialGlow(ctx, cx, cy, w * 0.46, [
    [0, 'rgba(255,255,255,0.12)'],
    [0.65, 'rgba(255,255,255,0.22)'],
    [1, 'rgba(0,0,0,0)']
  ]);

  withAdditive(ctx, () => {
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 6; i++) {
      const ang = phase + (i * Math.PI) / 3;
      const sx = cx + Math.cos(ang) * r;
      const sy = cy + Math.sin(ang) * r;
      drawStarSpark(ctx, sx, sy, 5.2, 1.6, ang, 'rgba(255,255,255,0.88)');
    }
  });
}

const FLAME_PALETTES = {
  fire: {
    bloomCore: 'rgba(251,146,60,0.45)',
    bloomMid: 'rgba(234,88,12,0.18)',
    outerTop: 'rgba(239,68,68,0)',
    outerBot: 'rgba(249,115,22,0.78)',
    midTop: 'rgba(251,191,36,0)',
    midBot: 'rgba(245,158,11,0.88)',
    baseHot: 'rgba(254,240,138,0.86)',
    sparkGlow: 'rgba(251,146,60,0.65)'
  },
  soul: {
    bloomCore: 'rgba(52,211,153,0.44)',
    bloomMid: 'rgba(139,92,246,0.18)',
    outerTop: 'rgba(168,85,247,0)',
    outerBot: 'rgba(16,185,129,0.78)',
    midTop: 'rgba(103,232,249,0)',
    midBot: 'rgba(52,211,153,0.88)',
    baseHot: 'rgba(207,250,254,0.88)',
    sparkGlow: 'rgba(167,139,250,0.65)'
  },
  astral: {
    bloomCore: 'rgba(251,191,36,0.46)',
    bloomMid: 'rgba(125,211,252,0.18)',
    outerTop: 'rgba(245,158,11,0)',
    outerBot: 'rgba(251,191,36,0.82)',
    midTop: 'rgba(254,249,195,0)',
    midBot: 'rgba(253,224,71,0.9)',
    baseHot: 'rgba(255,255,255,0.9)',
    sparkGlow: 'rgba(186,230,253,0.7)'
  }
};

export const FX_CATALOG = {
  fx_flame_fire: {
    frames: 8, w: 72, h: 96, fps: 12, loop: true, additive: true, originY: 0.8,
    draw: (ctx, w, h, f, n) => drawFlameFrame(ctx, w, h, f, n, FLAME_PALETTES.fire)
  },
  fx_flame_soul: {
    frames: 8, w: 72, h: 96, fps: 12, loop: true, additive: true, originY: 0.8,
    draw: (ctx, w, h, f, n) => drawFlameFrame(ctx, w, h, f, n, FLAME_PALETTES.soul)
  },
  fx_flame_astral: {
    frames: 8, w: 72, h: 96, fps: 12, loop: true, additive: true, originY: 0.8,
    draw: (ctx, w, h, f, n) => drawFlameFrame(ctx, w, h, f, n, FLAME_PALETTES.astral)
  },
  fx_frost_nova: {
    frames: 10, w: 160, h: 160, fps: 24, loop: false, additive: true, originY: 0.5,
    draw: drawFrostNovaFrame
  },
  fx_shadow_vortex: {
    frames: 10, w: 144, h: 144, fps: 24, loop: false, additive: true, originY: 0.5,
    draw: drawShadowVortexFrame
  },
  fx_lightning_burst: {
    frames: 8, w: 128, h: 160, fps: 24, loop: false, additive: true, originY: 0.78,
    draw: drawLightningBurstFrame
  },
  fx_impact_slash: {
    frames: 7, w: 112, h: 112, fps: 28, loop: false, additive: true, originY: 0.5,
    draw: drawImpactSlashFrame
  },
  fx_explosion_hd: {
    frames: 10, w: 160, h: 160, fps: 24, loop: false, additive: true, originY: 0.5,
    draw: drawExplosionHdFrame
  },
  fx_holy_burst: {
    frames: 10, w: 160, h: 160, fps: 22, loop: false, additive: true, originY: 0.5,
    draw: drawHolyBurstFrame
  },
  fx_chest_beacon: {
    frames: 8, w: 88, h: 128, fps: 10, loop: true, additive: true, originY: 0.84,
    draw: drawChestBeaconFrame
  },
  fx_pickup_spark: {
    frames: 6, w: 64, h: 64, fps: 24, loop: false, additive: true, originY: 0.5,
    draw: drawPickupSparkFrame
  },
  fx_rune_aura: {
    frames: 8, w: 128, h: 128, fps: 11, loop: true, additive: true, originY: 0.5,
    draw: drawRuneAuraLoopFrame
  }
};

export function getFxFrameKey(fxId, frameIdx) {
  return `${fxId}_f${frameIdx}`;
}

export function generateProceduralVfxTextures(textures) {
  if (!textures || typeof textures.addCanvas !== 'function' || typeof document === 'undefined') {
    return 0;
  }

  let created = 0;
  for (const [fxId, spec] of Object.entries(FX_CATALOG)) {
    for (let f = 0; f < spec.frames; f++) {
      const key = getFxFrameKey(fxId, f);
      if (textures.exists?.(key)) continue;
      const { canvas, ctx } = makeCanvas(spec.w, spec.h);
      if (!ctx) continue;
      spec.draw(ctx, spec.w, spec.h, f, spec.frames);
      textures.addCanvas(key, canvas);
      created += 1;
    }
  }
  return created;
}

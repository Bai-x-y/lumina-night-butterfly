/**
 * Pre-Menu Opening CG Sequence ("星露初凝 · 破茧展翼 · L U M I N A")
 * Plays before #start-screen using HiDPI 2D canvas + cinema letterbox bars while
 * the underlying 3D sanctuary quietly warms shaders & textures behind the scenes.
 */
export function createOpeningCg({
  overlayEl,
  canvasEl,
  skipBtnEl,
  subEl,
  titleEl,
  barTopEl,
  barBotEl,
  onComplete = null,
}) {
  const DURATION = 5.8;
  const ctx = canvasEl && typeof canvasEl.getContext === 'function' ? canvasEl.getContext('2d') : null;

  let active = false;
  let skipping = false;
  let age = 0;
  let skipFade = 0;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let lastSub = '';
  let finishedOnce = false;

  const stars = Array.from({ length: 76 }, (_, i) => ({
    x: ((i * 73 + 19) % 997) / 997,
    y: ((i * 151 + 41) % 683) / 997,
    r: 0.7 + ((i * 29) % 5) * 0.35,
    phase: i * 0.67,
    hue: i % 3 === 0 ? '#9deeff' : (i % 3 === 1 ? '#c8d6ff' : '#ffe8b8'),
  }));

  const sparks = Array.from({ length: 34 }, (_, i) => ({
    ang: (i / 34) * Math.PI * 2,
    spd: 0.45 + ((i * 37) % 11) * 0.11,
    lift: 0.55 + ((i * 19) % 9) * 0.14,
    size: 1.5 + ((i * 13) % 4) * 0.75,
    phase: i * 0.43,
  }));

  function syncCanvasSize() {
    if (!canvasEl || typeof window === 'undefined') return;
    const w = Math.max(320, window.innerWidth || 1280);
    const h = Math.max(240, window.innerHeight || 720);
    const nextDpr = Math.min(2, window.devicePixelRatio || 1);
    if (w !== width || h !== height || nextDpr !== dpr) {
      width = w;
      height = h;
      dpr = nextDpr;
      canvasEl.width = Math.round(w * dpr);
      canvasEl.height = Math.round(h * dpr);
    }
  }

  function setSubtitle(text, alpha = 1) {
    if (!subEl) return;
    if (text !== lastSub) {
      lastSub = text;
      subEl.textContent = text;
    }
    subEl.style.opacity = String(Math.max(0, Math.min(1, alpha)).toFixed(3));
  }

  function finish() {
    if (!active) return;
    active = false;
    skipping = false;
    finishedOnce = true;
    if (overlayEl) {
      overlayEl.classList.add('hidden');
      overlayEl.style.opacity = '';
    }
    if (barTopEl) barTopEl.style.transform = '';
    if (barBotEl) barBotEl.style.transform = '';
    if (titleEl) {
      titleEl.style.opacity = '0';
      titleEl.style.transform = '';
    }
    setSubtitle('', 0);
    if (typeof onComplete === 'function') {
      onComplete();
    }
  }

  function start() {
    active = true;
    skipping = false;
    age = 0;
    skipFade = 0;
    lastSub = '';
    syncCanvasSize();
    if (overlayEl) {
      overlayEl.classList.remove('hidden');
      overlayEl.style.opacity = '1';
    }
    if (barTopEl) barTopEl.style.transform = 'translateY(0)';
    if (barBotEl) barBotEl.style.transform = 'translateY(0)';
    if (titleEl) {
      titleEl.style.opacity = '0';
      titleEl.style.transform = 'scale(0.95)';
    }
    setSubtitle('', 0);
  }

  function skip() {
    if (!active || skipping) return;
    skipping = true;
    skipFade = 0;
  }

  function dismissImmediate() {
    if (!active) return;
    finish();
  }

  function drawMorphoButterfly(cx, cy, scale, flap, tiltRad, alpha) {
    if (!ctx || alpha <= 0.01) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tiltRad);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;

    const wingSpanX = Math.max(0.18, Math.abs(Math.cos(flap)));
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side * wingSpanX, 1);

      // Forewing
      const fwGrad = ctx.createLinearGradient(0, -10, 68, -42);
      fwGrad.addColorStop(0.0, 'rgba(18, 128, 224, 0.94)');
      fwGrad.addColorStop(0.45, 'rgba(66, 232, 255, 0.92)');
      fwGrad.addColorStop(0.82, 'rgba(148, 248, 255, 0.78)');
      fwGrad.addColorStop(1.0, 'rgba(14, 40, 88, 0.88)');
      ctx.fillStyle = fwGrad;
      ctx.beginPath();
      ctx.moveTo(2, -4);
      ctx.bezierCurveTo(22, -48, 62, -56, 70, -28);
      ctx.bezierCurveTo(72, -10, 48, 6, 4, 4);
      ctx.closePath();
      ctx.fill();

      // Hindwing
      const hwGrad = ctx.createLinearGradient(0, 2, 46, 46);
      hwGrad.addColorStop(0.0, 'rgba(24, 150, 236, 0.90)');
      hwGrad.addColorStop(0.55, 'rgba(72, 236, 255, 0.84)');
      hwGrad.addColorStop(1.0, 'rgba(22, 62, 124, 0.78)');
      ctx.fillStyle = hwGrad;
      ctx.beginPath();
      ctx.moveTo(3, 3);
      ctx.bezierCurveTo(38, 6, 52, 26, 34, 44);
      ctx.bezierCurveTo(20, 52, 6, 36, 2, 12);
      ctx.closePath();
      ctx.fill();

      // Luminous wing veins & rim accents
      ctx.strokeStyle = 'rgba(218, 254, 255, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(3, -3);
      ctx.quadraticCurveTo(32, -26, 62, -24);
      ctx.moveTo(3, -1);
      ctx.quadraticCurveTo(28, -10, 52, -6);
      ctx.moveTo(3, 6);
      ctx.quadraticCurveTo(22, 22, 30, 38);
      ctx.stroke();

      ctx.restore();
    }

    // Slender glowing thorax & abdomen
    const bodyGrad = ctx.createLinearGradient(0, -14, 0, 24);
    bodyGrad.addColorStop(0, '#eefaff');
    bodyGrad.addColorStop(0.5, '#6ceeff');
    bodyGrad.addColorStop(1, '#2666b4');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, 4, 2.6, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function update(dt, now) {
    if (!active) return;

    syncCanvasSize();
    const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    age += safeDt;

    if (skipping) {
      skipFade += safeDt / 0.42;
      const k = Math.max(0, 1 - skipFade);
      if (overlayEl) overlayEl.style.opacity = String(k.toFixed(3));
      if (skipFade >= 1) {
        finish();
        return;
      }
    } else if (age >= DURATION) {
      finish();
      return;
    }

    const w = width || 1280;
    const h = height || 720;
    const cx = w * 0.5;
    const waterY = h * 0.71;

    // Backdrop dissolve starting at Act 3 (3.4s -> 4.7s) to unveil the live 3D realm beneath
    const bgAlpha = age < 3.35 ? 1.0 : Math.max(0, 1.0 - (age - 3.35) / 1.35);

    if (ctx) {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (bgAlpha > 0.005) {
        ctx.globalAlpha = bgAlpha;
        const skyGrad = ctx.createRadialGradient(cx, h * 0.42, 20, cx, h * 0.5, Math.max(w, h) * 0.78);
        skyGrad.addColorStop(0.0, '#071b30');
        skyGrad.addColorStop(0.52, '#030b18');
        skyGrad.addColorStop(1.0, '#01040a');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, w, h);

        // Soft aurora veil
        const aurGrad = ctx.createLinearGradient(0, h * 0.14, w, h * 0.54);
        aurGrad.addColorStop(0.0, 'rgba(30, 180, 235, 0)');
        aurGrad.addColorStop(0.38, 'rgba(42, 218, 255, 0.09)');
        aurGrad.addColorStop(0.65, 'rgba(130, 118, 255, 0.08)');
        aurGrad.addColorStop(1.0, 'rgba(40, 220, 190, 0)');
        ctx.fillStyle = aurGrad;
        ctx.fillRect(0, 0, w, waterY);

        // Twinkling stars
        for (const st of stars) {
          const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((now || age) * 2.2 + st.phase));
          ctx.globalAlpha = bgAlpha * tw * 0.85;
          ctx.fillStyle = st.hue;
          ctx.beginPath();
          ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Subtle luminous water horizon reflection glow
        ctx.globalAlpha = bgAlpha * 0.42;
        const horizonGrad = ctx.createLinearGradient(0, waterY - 4, 0, h);
        horizonGrad.addColorStop(0, 'rgba(46, 204, 255, 0.22)');
        horizonGrad.addColorStop(0.28, 'rgba(10, 42, 74, 0.12)');
        horizonGrad.addColorStop(1, 'rgba(2, 6, 14, 0.85)');
        ctx.fillStyle = horizonGrad;
        ctx.fillRect(0, waterY, w, h - waterY);
      }

      // Act 1: Falling starlight dewdrop (0.0s .. 1.25s) & impact caustic ripples (1.12s .. 2.8s)
      ctx.globalAlpha = 1;
      if (age < 1.24) {
        const dropU = Math.min(1, age / 1.15);
        const easeDrop = dropU * dropU * (0.35 + 0.65 * dropU);
        const dy = h * 0.10 + (waterY - h * 0.10) * easeDrop;

        // Luminous comet trail
        const tailLen = 85 * (0.4 + 0.6 * dropU);
        const tailGrad = ctx.createLinearGradient(cx, dy - tailLen, cx, dy);
        tailGrad.addColorStop(0, 'rgba(84, 232, 255, 0)');
        tailGrad.addColorStop(1, 'rgba(165, 250, 255, 0.72)');
        ctx.strokeStyle = tailGrad;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(cx, dy - tailLen);
        ctx.lineTo(cx, dy);
        ctx.stroke();

        // Dewdrop orb
        const orbGrad = ctx.createRadialGradient(cx, dy, 1, cx, dy, 22);
        orbGrad.addColorStop(0, '#ffffff');
        orbGrad.addColorStop(0.32, 'rgba(110, 242, 255, 0.92)');
        orbGrad.addColorStop(1, 'rgba(40, 180, 255, 0)');
        ctx.fillStyle = orbGrad;
        ctx.beginPath();
        ctx.arc(cx, dy, 22, 0, Math.PI * 2);
        ctx.fill();
      }

      if (age >= 1.10 && age < 3.4) {
        const ripAge = age - 1.10;
        for (let rIdx = 0; rIdx < 4; rIdx++) {
          const localAge = ripAge - rIdx * 0.18;
          if (localAge <= 0 || localAge > 1.75) continue;
          const u = localAge / 1.75;
          const rx = 18 + u * (190 + rIdx * 32);
          const ry = rx * 0.24;
          const a = (1 - u) * (1 - u) * 0.65;
          ctx.strokeStyle = `rgba(114, 240, 255, ${a.toFixed(3)})`;
          ctx.lineWidth = 2.0 - u * 1.1;
          ctx.beginPath();
          ctx.ellipse(cx, waterY, rx, ry, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Rising luminous sparks from dew impact
        const sparkU = Math.min(1, ripAge / 1.8);
        for (const sp of sparks) {
          const sa = Math.max(0, 1 - sparkU) * (0.45 + 0.55 * Math.sin(age * 4 + sp.phase));
          if (sa <= 0.02) continue;
          const sx = cx + Math.cos(sp.ang) * (14 + sparkU * 140 * sp.spd);
          const sy = waterY - sparkU * 155 * sp.lift + Math.sin(age * 3 + sp.phase) * 8;
          ctx.fillStyle = `rgba(148, 248, 255, ${(sa * 0.85).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, sp.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Act 2: Luminous butterfly unfurls from the ripples & sweeps in a graceful S-arc (1.28s .. 3.95s)
      if (age >= 1.28 && age < 4.10) {
        const flyU = Math.min(1, (age - 1.28) / 2.45);
        const easeFly = 1 - Math.pow(1 - flyU, 2.2);
        const bx = cx - Math.sin(flyU * Math.PI * 1.15) * (w * 0.16) + flyU * (w * 0.08);
        const by = waterY - 12 - easeFly * (h * 0.34) - Math.sin(flyU * Math.PI) * 34;
        const bAlpha = Math.min(1, (age - 1.28) / 0.38) * (age > 3.45 ? Math.max(0, 1 - (age - 3.45) / 0.65) : 1);
        const bScale = (0.32 + 0.72 * easeFly) * Math.min(1.2, w / 960);

        // Twin glowing aurora ribbon trails behind butterfly
        ctx.strokeStyle = `rgba(92, 238, 255, ${(bAlpha * 0.42).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let s = 0; s <= 18; s++) {
          const backT = Math.max(0, flyU - s * 0.018);
          const eBack = 1 - Math.pow(1 - backT, 2.2);
          const tx = cx - Math.sin(backT * Math.PI * 1.15) * (w * 0.16) + backT * (w * 0.08);
          const ty = waterY - 12 - eBack * (h * 0.34) - Math.sin(backT * Math.PI) * 34;
          if (s === 0) ctx.moveTo(tx, ty);
          else ctx.lineTo(tx, ty);
        }
        ctx.stroke();

        // Soft halo behind butterfly
        const haloGrad = ctx.createRadialGradient(bx, by, 4, bx, by, 96 * bScale);
        haloGrad.addColorStop(0, `rgba(112, 244, 255, ${(0.34 * bAlpha).toFixed(3)})`);
        haloGrad.addColorStop(1, 'rgba(40, 160, 255, 0)');
        ctx.fillStyle = haloGrad;
        ctx.beginPath();
        ctx.arc(bx, by, Math.max(4, 96 * bScale), 0, Math.PI * 2);
        ctx.fill();

        const flap = age * 9.5;
        const tilt = -0.32 + Math.cos(flyU * Math.PI) * 0.24;
        drawMorphoButterfly(bx, by, bScale, flap, tilt, bAlpha);
      }

      // Act 3: Horizontal starlight flare across center during title reveal (3.25s .. 4.9s)
      if (age >= 3.25 && age < 5.0) {
        const fU = (age - 3.25) / 1.75;
        const fAlpha = Math.sin(fU * Math.PI) * 0.58;
        const flareW = w * (0.28 + 0.42 * Math.sin(fU * Math.PI));
        const flareGrad = ctx.createLinearGradient(cx - flareW, h * 0.48, cx + flareW, h * 0.48);
        flareGrad.addColorStop(0, 'rgba(92, 238, 255, 0)');
        flareGrad.addColorStop(0.5, `rgba(170, 248, 255, ${fAlpha.toFixed(3)})`);
        flareGrad.addColorStop(1, 'rgba(92, 238, 255, 0)');
        ctx.fillStyle = flareGrad;
        ctx.fillRect(cx - flareW, h * 0.48 - 1.5, flareW * 2, 3);
      }

      ctx.restore();
    }

    // Poetic subtitles & title reveal synchronized with Acts 1..4
    if (age < 1.55) {
      const a = Math.min(1, age / 0.45) * (age > 1.25 ? Math.max(0, 1 - (age - 1.25) / 0.3) : 1);
      setSubtitle('「在无人听见的夜深处，一滴星露落下……」', a);
    } else if (age < 3.45) {
      const local = age - 1.55;
      const a = Math.min(1, local / 0.45) * (age > 3.05 ? Math.max(0, 1 - (age - 3.05) / 0.4) : 1);
      setSubtitle('「于是，光有了翅膀，音符有了方向。」', a);
    } else {
      setSubtitle('', 0);
    }

    if (titleEl) {
      if (age >= 3.25 && age < 5.15) {
        const tLocal = age - 3.25;
        const tIn = Math.min(1, tLocal / 0.55);
        const tOut = age > 4.65 ? Math.max(0, 1 - (age - 4.65) / 0.5) : 1;
        titleEl.style.opacity = String((tIn * tOut).toFixed(3));
        titleEl.style.transform = `scale(${(0.95 + 0.05 * tIn).toFixed(4)})`;
      } else {
        titleEl.style.opacity = '0';
      }
    }

    // Act 4: Cinema letterbox bars retract & overlay fades into #start-screen
    if (age >= 4.75) {
      const endU = Math.min(1, (age - 4.75) / (DURATION - 4.75));
      const easeOut = endU * endU;
      if (barTopEl) barTopEl.style.transform = `translateY(${(-100 * easeOut).toFixed(1)}%)`;
      if (barBotEl) barBotEl.style.transform = `translateY(${(100 * easeOut).toFixed(1)}%)`;
      if (overlayEl && !skipping) {
        overlayEl.style.opacity = String(Math.max(0, 1 - easeOut * 1.05).toFixed(3));
      }
    }
  }

  if (skipBtnEl) {
    skipBtnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      skip();
    });
  }
  if (overlayEl) {
    overlayEl.addEventListener('click', () => {
      if (age > 0.35) skip();
    });
  }

  return {
    start,
    skip,
    dismissImmediate,
    isActive: () => active,
    isOpaque: () => active && !skipping && age < 3.15,
    hasFinishedOnce: () => finishedOnce,
    update,
  };
}

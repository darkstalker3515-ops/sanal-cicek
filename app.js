const CONFIG = {
  musicPath: "./music.mp3",
  noteTitle: "",
  noteText:
    'Hukuk kahramanım yine gereğini yapmış. Bütün o uykusuz gecelerin ve stresin ardından bu notu bileğinin hakkıyla aldın. Kapıya gerçek çiçek yollamaya henüz "mevzuat" izin vermese de en sevdiğin pembe lilyumları şimdilik buraya bıraktım. Tebrikler güzelim, daha nicelerine.'
};

(() => {
  "use strict";

  // =========================================================
  // DOM Referansları
  // =========================================================
  const canvas = document.getElementById("sceneCanvas");
  const ctx = canvas.getContext("2d", { alpha: true });

  const introCurtain = document.getElementById("introCurtain");
  const enterBtn = document.getElementById("enterBtn");
  const audioToggle = document.getElementById("audioToggle");
  const noteTriggerWrap = document.getElementById("noteTriggerWrap");
  const openNoteBtn = document.getElementById("openNoteBtn");
  const noteOverlay = document.getElementById("noteOverlay");
  const closeNoteBtn = document.getElementById("closeNoteBtn");
  const noteTitleEl = document.getElementById("noteTitle");
  const noteTextEl = document.getElementById("noteText");

  // Not içeriğini doğrudan CONFIG üzerinden yükle (placeholder yok)
  noteTitleEl.textContent = CONFIG.noteTitle;
  noteTextEl.textContent = CONFIG.noteText;

  // =========================================================
  // Sahne ve Animasyon Durumu
  // =========================================================
  const state = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    started: false,
    bloomProgress: 0,
    bloomDuration: 3.9, // saniye
    noteButtonShown: false,
    noteOpen: false,
    elapsed: 0,
    lastFrame: performance.now()
  };

  // =========================================================
  // Ses Yönetimi (Sessiz Hata Toleranslı + Fade-in)
  // =========================================================
  let bgAudio = null;
  let audioAvailable = false;
  let isMuted = false;
  let fadeTimer = null;

  function initAudioAndPlay() {
    if (!CONFIG.musicPath) return;

    try {
      bgAudio = new Audio(CONFIG.musicPath);
      bgAudio.loop = true;
      bgAudio.preload = "auto";
      bgAudio.volume = 0;

      bgAudio.addEventListener(
        "error",
        () => {
          audioAvailable = false;
        },
        { once: true }
      );

      bgAudio.addEventListener(
        "canplay",
        () => {
          audioAvailable = true;
        },
        { once: true }
      );

      const playPromise = bgAudio.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            audioAvailable = true;
            fadeAudioTo(0.55, 2200);
          })
          .catch(() => {
            // Dosya yoksa veya tarayıcı engellediyse sessiz devam et
            audioAvailable = false;
          });
      }
    } catch {
      audioAvailable = false;
    }
  }

  function fadeAudioTo(targetVol, durationMs) {
    if (!bgAudio) return;
    if (fadeTimer) clearInterval(fadeTimer);

    const startVol = bgAudio.volume;
    const steps = 30;
    const stepTime = durationMs / steps;
    let currentStep = 0;

    fadeTimer = setInterval(() => {
      currentStep += 1;
      const t = Math.min(currentStep / steps, 1);
      try {
        // iOS Safari'de volume salt-okunur olabilir; sessizce yakala
        bgAudio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * t));
      } catch {
        clearInterval(fadeTimer);
      }
      if (t >= 1) {
        clearInterval(fadeTimer);
        fadeTimer = null;
      }
    }, stepTime);
  }

  function toggleAudio() {
    isMuted = !isMuted;
    audioToggle.classList.toggle("is-muted", isMuted);
    audioToggle.setAttribute("aria-pressed", String(isMuted));

    if (!bgAudio || !audioAvailable) return;

    if (isMuted) {
      bgAudio.muted = true;
    } else {
      bgAudio.muted = false;
      if (bgAudio.paused) {
        bgAudio.play().catch(() => {});
      }
    }
  }

  // =========================================================
  // Yardımcı Matematik & Easing Fonksiyonları
  // =========================================================
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easeOutQuart = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 4);
  const easeInOutSine = (t) => -(Math.cos(Math.PI * clamp(t, 0, 1)) - 1) / 2;

  function segmentProgress(p, start, end) {
    return clamp((p - start) / (end - start), 0, 1);
  }

  // =========================================================
  // Canvas Boyutlandırma (HiDPI 60 FPS Optimizasyonu)
  // =========================================================
  function resizeCanvas() {
    state.width = window.innerWidth;
    state.height = window.innerHeight;
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.floor(state.width * state.dpr);
    canvas.height = Math.floor(state.height * state.dpr);
    canvas.style.width = `${state.width}px`;
    canvas.style.height = `${state.height}px`;

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  }

  window.addEventListener("resize", resizeCanvas, { passive: true });
  resizeCanvas();

  // =========================================================
  // Partikül Sistemleri (Ortam Ateşböcekleri + Dokunuş Saçılması + Taç Parıltısı)
  // =========================================================
  const AMBIENT_COUNT = 38;
  const ambientParticles = [];
  const touchParticles = [];
  const petalSparkles = [];

  function createAmbientParticle(randomY = true) {
    const isGold = Math.random() < 0.48;
    return {
      x: Math.random() * state.width,
      y: randomY ? Math.random() * state.height : state.height + 12,
      vx: (Math.random() - 0.5) * 10,
      vy: -(6 + Math.random() * 14),
      radius: 1.1 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 1.1 + Math.random() * 2.1,
      baseAlpha: 0.25 + Math.random() * 0.5,
      color: isGold ? "255, 213, 79" : Math.random() < 0.5 ? "244, 143, 177" : "248, 187, 208"
    };
  }

  for (let i = 0; i < AMBIENT_COUNT; i++) {
    ambientParticles.push(createAmbientParticle(true));
  }

  function spawnTouchBurst(x, y) {
    const count = 18;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 42 + Math.random() * 98;
      const isGold = Math.random() < 0.46;
      touchParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        radius: 1.4 + Math.random() * 2.6,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.65,
        color: isGold ? "255, 213, 79" : Math.random() < 0.5 ? "244, 143, 177" : "248, 187, 208"
      });
    }
  }

  function maybeSpawnPetalSparkle(centerX, centerY, spread) {
    if (petalSparkles.length > 16 || Math.random() > 0.14) return;
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * spread;
    petalSparkles.push({
      x: centerX + Math.cos(angle) * dist,
      y: centerY + Math.sin(angle) * dist * 0.8,
      radius: 0.9 + Math.random() * 1.6,
      life: 0,
      maxLife: 0.9 + Math.random() * 0.9,
      color: Math.random() < 0.55 ? "255, 213, 79" : "255, 240, 246"
    });
  }

  function updateAndDrawParticles(dt, time) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // 1. Ortam Partikülleri (Polen / Ateşböceği)
    for (let i = 0; i < ambientParticles.length; i++) {
      const p = ambientParticles[i];
      p.x += (p.vx + Math.sin(time * 0.7 + p.phase) * 7) * dt;
      p.y += p.vy * dt;

      if (p.y < -20 || p.x < -20 || p.x > state.width + 20) {
        ambientParticles[i] = createAmbientParticle(false);
        continue;
      }

      const twinkle = 0.45 + 0.55 * Math.sin(time * p.twinkleSpeed + p.phase);
      const alpha = p.baseAlpha * twinkle;

      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius * 4.2);
      grad.addColorStop(0, `rgba(${p.color}, ${alpha})`);
      grad.addColorStop(0.4, `rgba(${p.color}, ${alpha * 0.4})`);
      grad.addColorStop(1, `rgba(${p.color}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Yaprak Üzeri Parıltılar
    for (let i = petalSparkles.length - 1; i >= 0; i--) {
      const s = petalSparkles[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        petalSparkles.splice(i, 1);
        continue;
      }
      const norm = s.life / s.maxLife;
      const alpha = Math.sin(norm * Math.PI) * 0.85;

      const grad = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.radius * 3.6);
      grad.addColorStop(0, `rgba(${s.color}, ${alpha})`);
      grad.addColorStop(1, `rgba(${s.color}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Dokunuşla Işık / Polen Saçılması
    for (let i = touchParticles.length - 1; i >= 0; i--) {
      const tp = touchParticles[i];
      tp.life += dt;
      if (tp.life >= tp.maxLife) {
        touchParticles.splice(i, 1);
        continue;
      }

      tp.vx *= 0.94;
      tp.vy = tp.vy * 0.94 - 16 * dt;
      tp.x += tp.vx * dt;
      tp.y += tp.vy * dt;

      const norm = tp.life / tp.maxLife;
      const alpha = (1 - norm) * 0.92;
      const r = tp.radius * (1 - norm * 0.35);

      const grad = ctx.createRadialGradient(tp.x, tp.y, 0, tp.x, tp.y, r * 4);
      grad.addColorStop(0, `rgba(${tp.color}, ${alpha})`);
      grad.addColorStop(0.45, `rgba(${tp.color}, ${alpha * 0.45})`);
      grad.addColorStop(1, `rgba(${tp.color}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, r * 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // =========================================================
  // Botanik Pembe Lilyum (Zambak) Çizim Motoru
  // =========================================================
  function drawStem(x0, y0, cx1, cy1, x1, y1, growT, thickness) {
    if (growT <= 0.01) return { tipX: x0, tipY: y0 };

    const steps = 26;
    const maxStep = Math.max(1, Math.floor(steps * growT));

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);

    let tipX = x0;
    let tipY = y0;

    for (let i = 1; i <= maxStep; i++) {
      const t = (i / steps) * (growT / (maxStep / steps));
      const tt = Math.min(t, growT);
      const inv = 1 - tt;
      tipX = inv * inv * x0 + 2 * inv * tt * cx1 + tt * tt * x1;
      tipY = inv * inv * y0 + 2 * inv * tt * cy1 + tt * tt * y1;
      ctx.lineTo(tipX, tipY);
    }

    const stemGrad = ctx.createLinearGradient(x0, y0, tipX, tipY);
    stemGrad.addColorStop(0, "#0e221d");
    stemGrad.addColorStop(0.55, "#1b4338");
    stemGrad.addColorStop(1, "#2f6b58");

    ctx.strokeStyle = stemGrad;
    ctx.lineWidth = thickness;
    ctx.lineCap = "round";
    ctx.stroke();

    // İnce biyolüminesans sap vurgusu
    ctx.strokeStyle = "rgba(130, 212, 182, 0.14)";
    ctx.lineWidth = Math.max(1, thickness * 0.28);
    ctx.stroke();
    ctx.restore();

    return { tipX, tipY };
  }

  function drawLilyLeaf(x, y, angle, length, width, unfurlT) {
    if (unfurlT <= 0.02) return;
    const scale = easeOutCubic(unfurlT);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(width * 0.9, -length * 0.28, width * 0.72, -length * 0.75, 0, -length);
    ctx.bezierCurveTo(-width * 0.72, -length * 0.75, -width * 0.9, -length * 0.28, 0, 0);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, 0, 0, -length);
    grad.addColorStop(0, "#102821");
    grad.addColorStop(0.6, "#1f4e41");
    grad.addColorStop(1, "#357863");

    ctx.fillStyle = grad;
    ctx.fill();

    // Yaprak orta damarı
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.quadraticCurveTo(width * 0.08, -length * 0.5, 0, -length * 0.94);
    ctx.strokeStyle = "rgba(166, 232, 206, 0.2)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
  }

  function drawSinglePetal(length, width, openFactor, isInner) {
    // openFactor: 0 (kapalı tomurcuk) -> 1 (tam açılmış kıvrımlı zambak yaprağı)
    const effectiveLen = length * lerp(0.56, 1.0, openFactor);
    const effectiveWidth = width * lerp(0.42, 1.0, openFactor);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      effectiveWidth * 0.95,
      -effectiveLen * 0.26,
      effectiveWidth * 0.82,
      -effectiveLen * 0.72,
      0,
      -effectiveLen
    );
    ctx.bezierCurveTo(
      -effectiveWidth * 0.82,
      -effectiveLen * 0.72,
      -effectiveWidth * 0.95,
      -effectiveLen * 0.26,
      0,
      0
    );
    ctx.closePath();

    // Yaprak uçları koyu pembeden merkeze doğru açık pembe/beyaza dönen gradyan
    const grad = ctx.createLinearGradient(0, 0, 0, -effectiveLen);
    if (isInner) {
      grad.addColorStop(0, "#fff8fa");
      grad.addColorStop(0.22, "#fce4ec");
      grad.addColorStop(0.55, "#f8bbd0");
      grad.addColorStop(0.84, "#f48fb1");
      grad.addColorStop(1, "#d84b82");
    } else {
      grad.addColorStop(0, "#fceef3");
      grad.addColorStop(0.24, "#f8bbd0");
      grad.addColorStop(0.62, "#f48fb1");
      grad.addColorStop(0.88, "#e35d90");
      grad.addColorStop(1, "#c23870");
    }

    ctx.fillStyle = grad;
    ctx.shadowColor = "rgba(244, 143, 177, 0.28)";
    ctx.shadowBlur = 14 * openFactor;
    ctx.fill();
    ctx.shadowBlur = 0;

    // İnce kenar ışığı
    ctx.strokeStyle = `rgba(255, 224, 236, ${0.22 + 0.2 * openFactor})`;
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Yaprak orta damarı
    ctx.beginPath();
    ctx.moveTo(0, -effectiveLen * 0.06);
    ctx.lineTo(0, -effectiveLen * 0.88);
    ctx.strokeStyle = `rgba(255, 245, 248, ${0.22 + 0.2 * openFactor})`;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Pembe lilyuma özgü boğaz benekleri (açıldıkça görünür)
    if (openFactor > 0.35) {
      const spotAlpha = (openFactor - 0.35) * 0.55;
      ctx.fillStyle = `rgba(173, 45, 96, ${spotAlpha})`;
      const spots = [
        [effectiveWidth * 0.14, -effectiveLen * 0.22, 1.3],
        [-effectiveWidth * 0.15, -effectiveLen * 0.27, 1.2],
        [effectiveWidth * 0.09, -effectiveLen * 0.34, 1.1],
        [-effectiveWidth * 0.11, -effectiveLen * 0.38, 1.0],
        [effectiveWidth * 0.18, -effectiveLen * 0.31, 0.95],
        [-effectiveWidth * 0.04, -effectiveLen * 0.24, 1.15]
      ];
      for (let i = 0; i < spots.length; i++) {
        ctx.beginPath();
        ctx.arc(spots[i][0], spots[i][1], spots[i][2], 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawLilyHead(x, y, baseTilt, size, openT, stamenT, time, swayPhase) {
    if (openT <= 0.01) return;

    const sway = Math.sin(time * 0.95 + swayPhase) * 0.035;
    const petalLen = size;
    const petalWidth = size * 0.36;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(baseTilt + sway);

    // Arka biyolüminesans hale
    if (openT > 0.15) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const glowRadius = size * (0.9 + openT * 0.65);
      const aura = ctx.createRadialGradient(0, -size * 0.18, 2, 0, -size * 0.18, glowRadius);
      aura.addColorStop(0, `rgba(244, 143, 177, ${0.24 * openT})`);
      aura.addColorStop(0.5, `rgba(255, 213, 79, ${0.09 * openT})`);
      aura.addColorStop(1, "rgba(244, 143, 177, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -size * 0.18, glowRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6 Sivri Taç Yaprak: 3 Dış Sepal + 3 İç Petal
    // Açılma açısı tomurcuktan tam açılmış zambağa doğru genişler
    const outerSpread = lerp(0.18, 1.0, easeOutQuart(openT));
    const innerSpread = lerp(0.12, 1.0, easeOutQuart(clamp(openT * 1.06 - 0.06, 0, 1)));

    // 3 Dış Yaprak
    const outerAngles = [-1.05, 0, 1.05];
    for (let i = 0; i < 3; i++) {
      ctx.save();
      const angle = outerAngles[i] * outerSpread * 1.05;
      ctx.rotate(angle);
      // Hafif organik esneme
      ctx.scale(1, lerp(0.86, 1, openT));
      drawSinglePetal(petalLen * 0.98, petalWidth * 0.96, openT, false);
      ctx.restore();
    }

    // 3 İç Yaprak (aralara yerleşir)
    const innerAngles = [-0.54, 0.54, Math.PI];
    for (let i = 0; i < 3; i++) {
      ctx.save();
      const isBottom = i === 2;
      const angle = isBottom
        ? Math.PI * lerp(0.08, 0.98, innerSpread) * (sway >= 0 ? 1 : -1)
        : innerAngles[i] * innerSpread * 1.12;
      ctx.rotate(isBottom ? 0 : angle);
      if (isBottom) {
        // Alt taç yaprağı aşağıya doğru zarifçe kıvrılır
        ctx.scale(lerp(0.5, 0.88, openT), lerp(0.35, -0.78, openT));
      }
      drawSinglePetal(petalLen * 0.92, petalWidth * 0.92, openT, true);
      ctx.restore();
    }

    // Altın Rengi Polen Detayları (6 Stamen + Merkez Pistil)
    if (stamenT > 0.02) {
      const sEase = easeOutCubic(stamenT);
      const stamenCount = 6;
      const stamenSpread = lerp(0.18, 0.85, sEase);

      for (let i = 0; i < stamenCount; i++) {
        const ratio = (i / (stamenCount - 1)) - 0.5;
        const sAngle = ratio * 1.35 * stamenSpread + Math.sin(time * 1.4 + i) * 0.02;
        const sLen = size * (0.48 + (i % 2) * 0.08) * sEase;

        ctx.save();
        ctx.rotate(sAngle);

        // İnce filament sapı
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(ratio * 12, -sLen * 0.55, 0, -sLen);
        ctx.strokeStyle = `rgba(255, 240, 210, ${0.75 * sEase})`;
        ctx.lineWidth = 1.15;
        ctx.stroke();

        // Altın sarısı polen başlığı (Anther)
        ctx.save();
        ctx.translate(0, -sLen);
        ctx.rotate(ratio * 0.7);
        ctx.shadowColor = "rgba(255, 213, 79, 0.85)";
        ctx.shadowBlur = 10 * sEase;
        ctx.fillStyle = "#ffd54f";
        ctx.beginPath();
        ctx.ellipse(0, 0, 3.6 * sEase, 1.8 * sEase, 0, 0, Math.PI * 2);
        ctx.fill();

        // Polen parlak çekirdeği
        ctx.fillStyle = "#fff5b8";
        ctx.beginPath();
        ctx.ellipse(-0.5, -0.3, 1.6 * sEase, 0.7 * sEase, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.restore();
      }

      // Merkez Pistil
      ctx.save();
      const pistilLen = size * 0.42 * sEase;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -pistilLen);
      ctx.strokeStyle = `rgba(255, 232, 240, ${0.85 * sEase})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = "#f8bbd0";
      ctx.beginPath();
      ctx.arc(0, -pistilLen, 2.5 * sEase, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawBouquet(time) {
    if (state.bloomProgress <= 0.001) return;

    const p = state.bloomProgress;
    const cx = state.width * 0.5;
    const baseY = state.height * 0.94;
    const unit = clamp(Math.min(state.width, state.height) / 430, 0.78, 1.32);

    const swaySlow = Math.sin(time * 0.78) * 9 * unit;
    const swaySecondary = Math.sin(time * 0.92 + 1.1) * 6 * unit;

    // İlerleme eğrileri
    const stemT = easeOutCubic(segmentProgress(p, 0.0, 0.34));
    const leafT = segmentProgress(p, 0.14, 0.48);
    const heroOpenT = easeInOutSine(segmentProgress(p, 0.24, 0.86));
    const sideOpenT = easeInOutSine(segmentProgress(p, 0.34, 0.9));
    const budOpenT = easeInOutSine(segmentProgress(p, 0.42, 0.92));
    const stamenT = segmentProgress(p, 0.62, 0.98);

    // 1. Buket Sapları (Sol, Sağ, Merkez)
    const leftTip = drawStem(
      cx - 6 * unit,
      baseY,
      cx - 56 * unit + swaySecondary * 0.5,
      baseY - 135 * unit,
      cx - 88 * unit + swaySecondary,
      baseY - 228 * unit,
      stemT,
      3.4 * unit
    );

    const rightTip = drawStem(
      cx + 6 * unit,
      baseY,
      cx + 58 * unit + swaySecondary * 0.5,
      baseY - 125 * unit,
      cx + 86 * unit + swaySecondary,
      baseY - 212 * unit,
      stemT,
      3.2 * unit
    );

    const centerTip = drawStem(
      cx,
      baseY,
      cx + swaySlow * 0.45,
      baseY - 155 * unit,
      cx + swaySlow,
      baseY - 268 * unit,
      stemT,
      4.4 * unit
    );

    // 2. Zarif Zambak Yaprakları
    drawLilyLeaf(cx - 12 * unit, baseY - 62 * unit, -0.68 + swaySlow * 0.004, 92 * unit, 17 * unit, leafT);
    drawLilyLeaf(cx + 10 * unit, baseY - 76 * unit, 0.66 + swaySlow * 0.004, 88 * unit, 16 * unit, leafT);
    drawLilyLeaf(cx - 28 * unit, baseY - 118 * unit, -0.82 + swaySecondary * 0.004, 78 * unit, 14 * unit, leafT);
    drawLilyLeaf(cx + 26 * unit, baseY - 128 * unit, 0.8 + swaySecondary * 0.004, 74 * unit, 14 * unit, leafT);
    drawLilyLeaf(cx - 4 * unit, baseY - 158 * unit, -0.42 + swaySlow * 0.003, 66 * unit, 12 * unit, leafT);

    // 3. Yan Eşlikçi Lilyumlar
    drawLilyHead(
      leftTip.tipX,
      leftTip.tipY,
      -0.36,
      62 * unit,
      sideOpenT * 0.78,
      stamenT * 0.85,
      time,
      0.8
    );

    drawLilyHead(
      rightTip.tipX,
      rightTip.tipY,
      0.38,
      54 * unit,
      budOpenT * 0.56,
      stamenT * 0.65,
      time,
      1.9
    );

    // 4. Merkez Ana Pembe Lilyum (Hero)
    drawLilyHead(
      centerTip.tipX,
      centerTip.tipY,
      0,
      98 * unit,
      heroOpenT,
      stamenT,
      time,
      0
    );

    // Çiçek tamamen açıldığında yapraklarda hafif parıltılar üret
    if (p >= 0.92) {
      maybeSpawnPetalSparkle(centerTip.tipX, centerTip.tipY - 22 * unit, 86 * unit);
    }
  }

  // =========================================================
  // Ana Render Döngüsü (60 FPS)
  // =========================================================
  function render(now) {
    const dt = Math.min((now - state.lastFrame) / 1000, 0.05);
    state.lastFrame = now;
    state.elapsed += dt;

    ctx.clearRect(0, 0, state.width, state.height);

    if (state.started && state.bloomProgress < 1) {
      state.bloomProgress = Math.min(1, state.bloomProgress + dt / state.bloomDuration);

      if (state.bloomProgress >= 1 && !state.noteButtonShown) {
        state.noteButtonShown = true;
        noteTriggerWrap.classList.remove("is-hidden");
      }
    }

    drawBouquet(state.elapsed);
    updateAndDrawParticles(dt, state.elapsed);

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);

  // =========================================================
  // Etkileşim Akışı ve Olay Dinleyicileri
  // =========================================================
  function startExperience() {
    if (state.started) return;
    state.started = true;

    introCurtain.classList.add("is-leaving");
    audioToggle.classList.remove("is-hidden");
    initAudioAndPlay();

    // Giriş dokunuşunda merkezde yumuşak bir ışık saçılması
    spawnTouchBurst(state.width * 0.5, state.height * 0.45);
  }

  function openNoteModal() {
    state.noteOpen = true;
    noteOverlay.classList.add("is-open");
    noteOverlay.setAttribute("aria-hidden", "false");
  }

  function closeNoteModal() {
    state.noteOpen = false;
    noteOverlay.classList.remove("is-open");
    noteOverlay.setAttribute("aria-hidden", "true");
  }

  enterBtn.addEventListener("click", startExperience);
  audioToggle.addEventListener("click", toggleAudio);
  openNoteBtn.addEventListener("click", openNoteModal);
  closeNoteBtn.addEventListener("click", closeNoteModal);

  noteOverlay.addEventListener("click", (e) => {
    if (e.target === noteOverlay) {
      closeNoteModal();
    }
  });

  // Dokunuşla Işık / Polen Saçılması (Gecikmesiz pointerdown)
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (!state.started || state.noteOpen) return;
      if (e.target.closest("button, .note-card")) return;
      spawnTouchBurst(e.clientX, e.clientY);
    },
    { passive: true }
  );
})();

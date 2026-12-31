/* Subtle solar cursor glow & amber/champagne sparkle trail (fine pointer, no reduced motion) */

(function () {
  "use strict";

  const glowEl = document.getElementById("cursorSunGlow");
  const canvas = document.getElementById("cursorSparkleCanvas");
  if (!glowEl || !canvas) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const finePointerQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
  const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  const DARK_COLORS = ["#C86432", "#E2C799", "#D4A373"];
  const LIGHT_COLORS = ["#C86432", "#B08952", "#D4A373"];
  const MAX_PARTICLES = 72;
  const SPAWN_INTERVAL_MS = 34;
  const MIN_MOVE_PX = 6;
  const LERP = 0.14;

  let particles = [];
  let rafId = null;
  let lastSpawnTime = 0;
  let lastSpawnX = -999;
  let lastSpawnY = -999;

  // Target (mouse) & smoothed glow coordinates
  let targetX = -300;
  let targetY = -300;
  let glowX = -300;
  let glowY = -300;
  let hasMoved = false;

  function isActive() {
    return finePointerQuery.matches && !reducedMotionQuery.matches;
  }

  function getPalette() {
    return document.documentElement.getAttribute("data-theme") === "light" ? LIGHT_COLORS : DARK_COLORS;
  }

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function clearAll() {
    particles.length = 0;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    glowEl.classList.remove("visible");
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function spawnParticle(x, y) {
    if (particles.length >= MAX_PARTICLES) return;
    const palette = getPalette();
    const color = palette[Math.floor(Math.random() * palette.length)];
    const diameter = 2 + Math.random() * 2; // 2px–4px
    const life = 600 + Math.random() * 300; // 600–900 ms
    const scatterAngle = Math.random() * Math.PI * 2;
    const scatterSpeed = 0.12 + Math.random() * 0.28;

    particles.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 10,
      vx: Math.cos(scatterAngle) * scatterSpeed,
      vy: Math.sin(scatterAngle) * scatterSpeed - (0.35 + Math.random() * 0.45), // gentle upward float
      r: diameter / 2,
      color,
      born: performance.now(),
      life,
    });
  }

  function step(now) {
    if (!isActive()) {
      clearAll();
      return;
    }

    // Smoothly trail soft radial sunlight glow toward cursor
    glowX += (targetX - glowX) * LERP;
    glowY += (targetY - glowY) * LERP;
    glowEl.style.setProperty("--cx", `${glowX.toFixed(1)}px`);
    glowEl.style.setProperty("--cy", `${glowY.toFixed(1)}px`);

    // Render and prune lightweight dust particles
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const next = [];
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const age = now - p.born;
      if (age >= p.life) continue;

      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.985;

      const t = age / p.life;
      const alpha = (1 - t) * (1 - t); // smooth ease-out fade

      // Tiny soft outer halo (cheaper than shadowBlur)
      ctx.globalAlpha = alpha * 0.34;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Crisp warm core
      ctx.globalAlpha = alpha * 0.92;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();

      next.push(p);
    }
    ctx.globalAlpha = 1;
    particles = next;

    const glowSettled = Math.abs(targetX - glowX) < 0.4 && Math.abs(targetY - glowY) < 0.4;
    if (particles.length > 0 || !glowSettled) {
      rafId = requestAnimationFrame(step);
    } else {
      rafId = null;
    }
  }

  function ensureLoop() {
    if (rafId === null && isActive()) {
      rafId = requestAnimationFrame(step);
    }
  }

  window.addEventListener("mousemove", (e) => {
    if (!isActive()) return;
    targetX = e.clientX;
    targetY = e.clientY;
    if (!hasMoved) {
      glowX = targetX;
      glowY = targetY;
      hasMoved = true;
    }
    glowEl.classList.add("visible");

    const now = performance.now();
    const dx = targetX - lastSpawnX;
    const dy = targetY - lastSpawnY;
    if (now - lastSpawnTime >= SPAWN_INTERVAL_MS && dx * dx + dy * dy >= MIN_MOVE_PX * MIN_MOVE_PX) {
      spawnParticle(targetX, targetY);
      if (Math.random() < 0.35) spawnParticle(targetX, targetY);
      lastSpawnTime = now;
      lastSpawnX = targetX;
      lastSpawnY = targetY;
    }

    ensureLoop();
  }, { passive: true });

  document.addEventListener("mouseleave", () => {
    glowEl.classList.remove("visible");
  });

  window.addEventListener("resize", resizeCanvas, { passive: true });

  window.addEventListener("solarcost:themechange", () => {
    particles.length = 0;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  });

  if (finePointerQuery.addEventListener) {
    finePointerQuery.addEventListener("change", () => {
      if (!isActive()) clearAll();
    });
  }
  if (reducedMotionQuery.addEventListener) {
    reducedMotionQuery.addEventListener("change", () => {
      if (!isActive()) clearAll();
    });
  }

  resizeCanvas();
})();

(() => {
  'use strict';
  const canvas = document.getElementById('meteors');
  const ctx = canvas.getContext('2d', { alpha: true });
  const star = document.getElementById('star');
  const message = document.getElementById('message');
  const birthday = document.getElementById('birthday');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let w = 0, h = 0, dpr = 1, frame = 0, t0 = 0, last = 0, nextMeteor = 0;
  let particles = [], playing = false, showedGreeting = false, glowTimeout = 0, greetingTimeout = 0;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const smooth = n => { n = clamp(n, 0, 1); return n * n * (3 - 2 * n); };

  function resize() {
    if (!ctx) return;
    w = window.innerWidth;
    h = document.querySelector('.sky').clientHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });

  function tilt(e) {
    if (e.pointerType !== 'mouse' || motion.matches) return;
    const box = star.getBoundingClientRect();
    const x = clamp((e.clientX - box.left) / box.width - .5, -.5, .5);
    const y = clamp((e.clientY - box.top) / box.height - .5, -.5, .5);
    star.style.setProperty('--rx', (-y * 13).toFixed(2) + 'deg');
    star.style.setProperty('--ry', (x * 13).toFixed(2) + 'deg');
    star.style.setProperty('--rotate', (x * 6).toFixed(2) + 'deg');
  }
  function resetTilt() {
    ['--rx', '--ry', '--rotate'].forEach(p => star.style.removeProperty(p));
  }
  star.addEventListener('pointermove', tilt);
  star.addEventListener('pointerleave', resetTilt);
  star.addEventListener('blur', resetTilt);

  // Irregular meteors with a common radiant, never repeated in a fixed pattern.
  // Their paths are built from progressively tapered, transparent strokes.
  function spawn(hero = false) {
    const viewportScale = clamp(Math.min(w, h) / 700, .67, 1.4);
    const theta = rand(.43, .70);
    const speed = rand(470, 850) * viewportScale * (hero ? 1.12 : 1);
    const length = rand(75, 210) * viewportScale * (hero ? 1.8 : 1);
    // Start at random points in the visible sky: a meteor's streak grows and vanishes in place.
    const x = rand(-.11 * w, .92 * w);
    const y = rand(-.15 * h, .82 * h);
    const life = rand(.45, .91) * (hero ? 1.23 : 1);
    const color = Math.random() < .18 ? [205, 221, 255] : [248, 248, 255];
    particles.push({
      x, y, age: 0, life, vx: Math.cos(theta) * speed, vy: Math.sin(theta) * speed,
      length, speed, color, width: (hero ? rand(.9, 1.35) : rand(.45, .9)),
      strength: hero ? rand(.82, 1) : rand(.36, .88), hero
    });
  }

  function drawMeteor(p, dt) {
    p.age += dt;
    if (p.age >= p.life) return false;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const t = p.age / p.life;
    // Smooth entry and burn-out; the luminous head fades earlier than the lingering tail.
    const fade = smooth(t / .18) * (1 - smooth((t - .62) / .38));
    const len = Math.min(p.length, p.age * p.speed) * (1 - .31 * smooth((t - .70) / .30));
    if (len < 1 || fade <= .001) return true;
    const ux = p.vx / p.speed, uy = p.vy / p.speed;
    const tx = p.x - ux * len, ty = p.y - uy * len;
    const opacity = p.strength * fade;
    const [r,g,b] = p.color;
    const rgb = r + ',' + g + ',' + b;
    // Tail is brightest immediately behind the head; no hard endpoint.
    const grad = ctx.createLinearGradient(tx, ty, p.x, p.y);
    grad.addColorStop(0, 'rgba(' + rgb + ',0)');
    grad.addColorStop(.3, 'rgba(' + rgb + ',' + opacity * .07 + ')');
    grad.addColorStop(.62, 'rgba(' + rgb + ',' + opacity * .27 + ')');
    grad.addColorStop(.88, 'rgba(' + rgb + ',' + opacity * .78 + ')');
    grad.addColorStop(1, 'rgba(255,255,255,' + opacity + ')');

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(p.x,p.y);
    ctx.strokeStyle = grad;
    ctx.globalAlpha = .13; ctx.lineWidth = p.width * 5.5; ctx.stroke();
    ctx.globalAlpha = .24; ctx.lineWidth = p.width * 2.5; ctx.stroke();
    ctx.globalAlpha = 1; ctx.lineWidth = p.width; ctx.stroke();
    // A minute, soft head rather than a star-shaped icon.
    const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.width * 4.5);
    halo.addColorStop(0, 'rgba(255,255,255,' + opacity * .85 + ')');
    halo.addColorStop(.2, 'rgba(' + rgb + ',' + opacity * .35 + ')');
    halo.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.fillStyle = halo;
    ctx.fillRect(p.x - 5, p.y - 5, 10, 10);
    ctx.restore();
    return p.x < w + len + 30 && p.y < h + len + 30;
  }

  function update(now) {
    const elapsed = (now - t0) / 1000;
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000));
    last = now;
    ctx.clearRect(0, 0, w, h);

    // Brief lone streak, then an organic crescendo, followed by a quieter scattering.
    if (elapsed < 10.5 && now >= nextMeteor) {
      const isHero = Math.random() < .12;
      spawn(isHero);
      if (elapsed > 1.2 && elapsed < 6.7 && Math.random() < .3) spawn();
      const interval = elapsed < 1.2 ? rand(230, 460) :
                       elapsed < 6.7 ? rand(100, 280) :
                       elapsed < 8.7 ? rand(220, 500) : rand(450, 870);
      nextMeteor = now + interval;
    }
    particles = particles.filter(p => drawMeteor(p, dt));

    if (elapsed >= 10.5 && particles.length === 0) {
      playing = false; frame = 0; return;
    }
    frame = requestAnimationFrame(update);
  }

  function reveal() {
    if (showedGreeting) return;
    showedGreeting = true;
    message.classList.add('fade');
    greetingTimeout = window.setTimeout(() => {
      message.textContent = 'love you to the moon and to Vega.';
      message.classList.add('revealed');
      message.classList.remove('fade');
      birthday.classList.add('visible');
      birthday.setAttribute('aria-hidden', 'false');
    }, motion.matches ? 200 : 800);
  }

  function wish() {
    // Tapping again during the shower adds a small handful of fresh streaks.
    star.classList.add('glow', 'enlarged');
    if (!playing) window.vegaSound?.startShower();
    clearTimeout(glowTimeout);
    glowTimeout = window.setTimeout(() => star.classList.remove('glow'), 2400);
    if (motion.matches || !ctx) { reveal(); return; }
    if (playing) {
      if (particles.length < 20) { spawn(true); spawn(); }
      return;
    }
    playing = true;
    particles = [];
    t0 = performance.now(); last = t0; nextMeteor = t0 + 90;
    spawn(true);
    frame = requestAnimationFrame(update);
    greetingTimeout = window.setTimeout(reveal, 2400);
  }

  star.addEventListener('click', wish);
  motion.addEventListener('change', () => {
    if (motion.matches && frame) {
      cancelAnimationFrame(frame); frame = 0; playing = false; particles = [];
      ctx.clearRect(0, 0, w, h); reveal();
    }
  });
})();

(() => {
  'use strict';
  const sky = document.querySelector('.sky');
  const twinkleLayer = document.getElementById('twinkles');
  const canvas = document.getElementById('meteors');
  const ctx = canvas.getContext('2d', { alpha: true });
  const star = document.getElementById('star');
  const message = document.getElementById('message');
  const birthday = document.getElementById('birthday');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let w = 0, h = 0, dpr = 1, frame = 0, t0 = 0, last = 0, nextMeteor = 0;
  let particles = [], playing = false, showedGreeting = false, glowTimeout = 0, greetingTimeout = 0;
  let idleTimer = 0, idleFrame = 0, idleLast = 0;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const smooth = n => { n = clamp(n, 0, 1); return n * n * (3 - 2 * n); };

  // Scintillation is aligned to points of light in the actual photograph.
  const photoStars = [
    [385,1102], [1053,615], [517,1345], [148,742], [820,928], [1273,1102], [1459,1024], [1352,683],
    [999,1241], [1502,1225], [537,1165], [255,965], [2019,656], [911,744], [2127,915], [909,327],
    [522,183], [1584,975], [1801,527], [441,529], [1972,181], [1866,1177], [1271,935], [1148,549],
    [390,835], [966,1063], [1876,700], [1024,509], [158,640], [210,415], [1066,836], [1560,873],
    [777,641], [2135,114], [1630,1390], [666,1311], [1130,684], [1800,348], [212,1287], [630,694],
    [408,423], [1464,190], [1730,878], [601,489], [1188,1010], [1183,421], [1120,240], [1622,1263],
    [472,917], [816,1336], [1074,944], [424,1008], [1754,1041], [347,565], [730,1193], [761,493],
    [1443,800], [1993,1321], [1384,301], [1239,649], [1556,593], [1930,457], [545,609], [944,1326],
    [1784,1347], [79,1095], [428,296], [727,850]
  ];
  const twinkles = photoStars.map(([x, y]) => {
    const dot = document.createElement('span');
    dot.className = 'twinkle';
    dot.style.setProperty('--period', rand(4.5, 12).toFixed(2) + 's');
    dot.style.setProperty('--phase', (-rand(0, 12)).toFixed(2) + 's');
    dot.style.setProperty('--peak', rand(.25, .65).toFixed(2));
    twinkleLayer.appendChild(dot);
    return { x, y, dot };
  });

  function placeTwinkles() {
    const scale = Math.max(w / 2200, h / 1467);
    const ox = (w - 2200 * scale) / 2;
    const oy = (h - 1467 * scale) / 2;
    for (const {x, y, dot} of twinkles) {
      dot.style.left = (ox + x * scale) + 'px';
      dot.style.top = (oy + y * scale) + 'px';
    }
  }

  // A small, eased displacement: the background follows the view, never the text.
  function parallax(e) {
    if (e.pointerType !== 'mouse' || motion.matches) return;
    const x = clamp((e.clientX / w - .5) * 2, -1, 1);
    const y = clamp((e.clientY / h - .5) * 2, -1, 1);
    sky.style.setProperty('--sky-x', (-x * Math.min(8, w * .009)).toFixed(2) + 'px');
    sky.style.setProperty('--sky-y', (-y * Math.min(6, h * .009)).toFixed(2) + 'px');
  }
  function resetParallax() {
    sky.style.removeProperty('--sky-x');
    sky.style.removeProperty('--sky-y');
  }
  window.addEventListener('pointermove', parallax, { passive: true });
  document.documentElement.addEventListener('pointerleave', resetParallax);
  window.addEventListener('blur', resetParallax);

  function resize() {
    w = sky.clientWidth;
    h = sky.clientHeight;
    placeTwinkles();
    if (!ctx) return;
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
  function spawn(hero = false, ambient = false) {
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
      length: ambient ? length * .72 : length, speed, color,
      width: ambient ? rand(.4, .65) : (hero ? rand(.9, 1.35) : rand(.45, .9)),
      strength: ambient ? rand(.25, .43) : (hero ? rand(.82, 1) : rand(.36, .88)), hero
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
      playing = false; frame = 0; scheduleIdleMeteor(); return;
    }
    frame = requestAnimationFrame(update);
  }

  // Many quiet seconds between solitary, much fainter meteors.
  function scheduleIdleMeteor(first = false) {
    clearTimeout(idleTimer);
    if (motion.matches || document.hidden || playing || !ctx || idleFrame) return;
    idleTimer = window.setTimeout(() => {
      if (motion.matches || document.hidden || playing) return;
      particles = [];
      spawn(false, true);
      idleLast = performance.now();
      idleFrame = requestAnimationFrame(drawIdleMeteor);
    }, first ? rand(8500, 12500) : rand(14500, 29000));
  }
  function drawIdleMeteor(now) {
    const dt = Math.min(.05, Math.max(0, (now - idleLast) / 1000));
    idleLast = now;
    ctx.clearRect(0, 0, w, h);
    particles = particles.filter(p => drawMeteor(p, dt));
    if (particles.length) idleFrame = requestAnimationFrame(drawIdleMeteor);
    else { idleFrame = 0; scheduleIdleMeteor(); }
  }
  function stopIdleMeteor() {
    clearTimeout(idleTimer);
    if (idleFrame) {
      cancelAnimationFrame(idleFrame);
      idleFrame = 0;
      particles = [];
      if (ctx) ctx.clearRect(0, 0, w, h);
    }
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
    sky.classList.add('has-wish');
    stopIdleMeteor();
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
  scheduleIdleMeteor(true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopIdleMeteor();
    else if (!playing) scheduleIdleMeteor(true);
  });
  motion.addEventListener('change', () => {
    if (motion.matches) { stopIdleMeteor(); resetParallax(); }
    else if (!playing) scheduleIdleMeteor(true);
    if (motion.matches && frame) {
      cancelAnimationFrame(frame); frame = 0; playing = false; particles = [];
      ctx.clearRect(0, 0, w, h); reveal();
    }
  });
})();

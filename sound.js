(() => {
  'use strict';
  const control = document.getElementById('sound-toggle');
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) { control.disabled = true; control.textContent = 'sound unavailable'; return; }

  // Fetch private, locally bundled audio files ahead of the wish so the first tap
  // can unlock audio and play the effect without a network round trip.
  const fetchAudio = path => fetch(path)
    .then(r => { if (!r.ok) throw Error('Audio could not be loaded'); return r.arrayBuffer(); })
    .catch(() => null);
  const ambientBytes = fetchAudio('quiet-universe.mp3');
  const meteorBytes = fetchAudio('meteor-wish.mp3');

  let ctx, master, ambientTrack, ambientBuffer, meteorBuffer, loading;
  let enabled = false, explicitlyMuted = false, generation = 0, starting = false;
  let meteorNode = null;
  function setControl(on) {
    control.textContent = on ? 'sound on' : 'sound off';
    control.setAttribute('aria-pressed', String(on));
    control.setAttribute('aria-label', on ? 'Mute sound' : 'Turn sound on');
  }
  function rampMaster(vol, seconds = .45) {
    if (!master) return;
    const t = ctx.currentTime;
    master.gain.cancelAndHoldAtTime ? master.gain.cancelAndHoldAtTime(t) : (
      master.gain.cancelScheduledValues(t), master.gain.setValueAtTime(master.gain.value, t));
    master.gain.linearRampToValueAtTime(vol, t + seconds);
  }
  function makeAudioContext() {
    if (!ctx) {
      ctx = new Context();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      const decode = async bytes => { const b = await bytes; return b ? ctx.decodeAudioData(b.slice(0)).catch(() => null) : null; };
      loading = Promise.all([decode(ambientBytes), decode(meteorBytes)]).then(([a,m]) => {
        ambientBuffer = a; meteorBuffer = m;
        if (!a && !m) { enabled = false; control.disabled = true; control.textContent = 'sound unavailable'; control.setAttribute('aria-pressed','false'); }
      });
    }
    return loading;
  }
  function startAmbient() {
    if (ambientTrack || !ambientBuffer) return;
    ambientTrack = ctx.createBufferSource();
    const gain = ctx.createGain();
    ambientTrack.buffer = ambientBuffer;
    ambientTrack.loop = true;
    gain.gain.value = 0;
    ambientTrack.connect(gain).connect(master);
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(.65, t + 1.5);
    ambientTrack.start();
  }

  async function enable() {
    if (control.disabled) return false;
    enabled = true; setControl(true);
    try {
      const ready = makeAudioContext();
      // resume() is invoked synchronously within the tap/click event.
      const resumed = ctx.resume();
      await Promise.all([ready, resumed]);
      if (!enabled) return false;
      rampMaster(1);
      startAmbient();
      return !!(ambientBuffer || meteorBuffer);
    } catch (e) {
      enabled = false; setControl(false);
      return false;
    }
  }

  function mute() {
    enabled = false;
    explicitlyMuted = true;
    generation++;
    rampMaster(0, .22);
    setControl(false);
  }

  control.addEventListener('click', () => {
    if (enabled) mute();
    else { explicitlyMuted = false; enable(); }
  });

  async function startShower() {
    if (explicitlyMuted || starting || control.disabled) return;
    const serial = ++generation;
    starting = true;
    const ok = await enable();
    starting = false;
    if (!ok || !enabled || serial !== generation || !meteorBuffer) return;
    if (meteorNode) {
      try { meteorNode.stop(); } catch {}
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = meteorBuffer;
    gain.gain.value = .78;
    source.connect(gain).connect(master);
    source.onended = () => { if (meteorNode === source) meteorNode = null; source.disconnect(); gain.disconnect(); };
    meteorNode = source;
    source.start();
  }
  window.vegaSound = { startShower };
})();

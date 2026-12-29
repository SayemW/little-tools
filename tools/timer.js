// Timer: counts down to a time on the clock, so a slow or hidden tab doesn't make it drift.
(() => {
  const $ = (id) => document.getElementById(id);
  const card = $('timer'), min = $('timer-min'), sec = $('timer-sec');
  const left = $('timer-left'), go = $('timer-go'), note = $('timer-note');
  const pageTitle = document.title;

  let state = 'ready'; // ready, running, paused or done
  let endsAt = 0;      // when running: ms, on the clock
  let remaining = 0;   // when paused: ms
  let ticking = null;
  let audio = null;
  let chime = null;    // { at, notes }: the sound, already booked on the audio clock
  let awake = null;    // when running or ringing: a promise of the lock that keeps the screen on, or of null
  let ringing = null;  // when done: lets the screen sleep once the sound is over

  const chosen = () => {
    const whole = (input, max) => Math.min(max, Math.max(0, Math.floor(Number(input.value) || 0)));
    return (whole(min, 999) * 60 + whole(sec, 999)) * 1000;
  };

  const show = (ms) => {
    const s = Math.ceil(ms / 1000);
    left.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    document.title = state === 'running' ? `${left.textContent} · ${pageTitle}` : pageTitle;
  };

  // Browsers slow a hidden tab's timers to as little as once a minute, but not the audio clock,
  // so the sound is booked when the countdown starts. Sound may only start from a tap, too.
  const bookChime = (seconds) => {
    cancelChime();
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio ||= new Audio();
    audio.resume();
    const at = audio.currentTime + seconds;
    const notes = [];
    for (let round = 0; round < 4; round++) {
      [659, 784, 1047].forEach((pitch, i) => {
        const start = at + round * 1.1 + i * 0.18;
        const tone = audio.createOscillator(), volume = audio.createGain();
        tone.frequency.value = pitch;
        volume.gain.setValueAtTime(0, start);
        volume.gain.linearRampToValueAtTime(0.35, start + 0.02);
        volume.gain.exponentialRampToValueAtTime(0.001, start + 0.6);
        tone.connect(volume).connect(audio.destination);
        tone.start(start);
        tone.stop(start + 0.65);
        notes.push(tone);
      });
    }
    chime = { at, notes };
  };

  const cancelChime = () => {
    chime?.notes.forEach((tone) => { tone.stop(); tone.disconnect(); });
    chime = null;
  };

  // A phone that locks its screen puts the page to sleep, and the timer then rings late.
  // Some browsers have no such lock, or refuse it, as in battery saver: the timer runs without it.
  const keepAwake = async () => {
    letSleep();
    const asked = awake = navigator.wakeLock?.request('screen').catch(() => null);
    const lock = await asked;
    // The answer can come after Pause or Reset. letSleep has then let this lock go already.
    if (!lock || awake !== asked || state !== 'running') return;
    note.textContent = 'Keeping the screen on.';
    // The browser can take it back, as when the battery runs low.
    lock.onrelease = () => { if (awake === asked && state === 'running') note.textContent = ''; };
  };

  const letSleep = () => {
    awake?.then((lock) => lock?.release());
    awake = null;
  };

  const set = (next, message = '') => {
    state = next;
    clearInterval(ticking);
    if (state === 'running') ticking = setInterval(tick, 200);
    clearTimeout(ringing);
    if (state === 'running') keepAwake();
    // The sound takes 4.3 seconds, and may start up to half a second late.
    else if (state === 'done') ringing = setTimeout(letSleep, 5000);
    else letSleep();
    card.classList.toggle('done', state === 'done');
    min.disabled = sec.disabled = state === 'running' || state === 'paused';
    go.textContent = { ready: 'Start', running: 'Pause', paused: 'Resume', done: 'Stop' }[state];
    note.textContent = message;
  };

  const tick = () => {
    const ms = endsAt - Date.now();
    if (ms > 0) return show(ms);
    set('done', "Time's up!");
    show(0);
    // The audio clock stops while a phone or laptop sleeps: if it's behind, ring now.
    if (chime && chime.at - audio.currentTime > 0.5) bookChime(0);
  };

  const run = (ms) => {
    endsAt = Date.now() + ms;
    bookChime(ms / 1000);
    set('running');
    show(ms);
  };

  const reset = () => {
    cancelChime();
    set('ready');
    show(chosen());
  };

  $('timer-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (state === 'running') {
      remaining = Math.max(0, endsAt - Date.now());
      cancelChime();
      set('paused', 'Paused.');
      show(remaining);
    } else if (state === 'paused') {
      run(remaining);
    } else if (state === 'done') {
      reset();
    } else if (chosen() > 0) {
      run(chosen());
    } else {
      note.textContent = 'Set a time first.';
    }
  });

  $('timer-reset').addEventListener('click', reset);
  [min, sec].forEach((input) => input.addEventListener('input', reset));
  document.addEventListener('visibilitychange', () => {
    if (state === 'running') tick();
    // The browser drops the lock when the page is hidden, so take it again on coming back.
    if (state === 'running' && !document.hidden) keepAwake();
  });
  reset();
})();

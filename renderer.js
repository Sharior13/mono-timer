'use strict';

const $ = (sel) => document.querySelector(sel);
const body = document.body;
const el = {
  time: $('#time'), hint: $('#hint'), progress: $('#progress'),
  display: $('#display'), dock: $('#dock'), laps: $('#laps'),
  start: $('#btn-start'), reset: $('#btn-reset'), add: $('#btn-add'), lap: $('#btn-lap'),
  theme: $('#btn-theme'), pin: $('#btn-pin'), hide: $('#btn-hide'), focus: $('#btn-focus'), exit: $('#btn-exit'), float: $('#float'),
  presets: document.querySelectorAll('.chip[data-min]'),
  opts: document.querySelectorAll('.chip[data-opt]'),
  date: $('#date'),
  tabs: document.querySelectorAll('.tabs button'),
};

const STORE = 'mono-timer:v1';
const pad = (n) => String(n).padStart(2, '0');

/* ---------- State ---------- */

let mode = 'timer';       // 'timer' | 'stopwatch' | 'clock'
let view = 'full';        // 'full' | 'compact' (buttons hidden) | 'focus' (timer only)
let lastView = 'full';    // where the exit button in focus view returns to
let pinned = false;
let isFullscreen = false;
let theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

const t = { duration: 300000, remaining: 300000, running: false, endAt: 0, done: false, buffer: '', edit: null };
// Clock options. The 12 or 24 hour default follows the system locale.
const clock = { h24: false, seconds: true, date: true };
try { clock.h24 = !new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12; } catch {}

const sw = { elapsed: 0, running: false, startAt: 0, lastLap: 0, laps: [] };

function load() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ mode, view, pinned, theme, clock, duration: t.duration })); } catch {}
}

/* ---------- Alarm ---------- */

let audioCtx = null;
let alarmTimer = null;

function beepGroup() {
  try {
    audioCtx ||= new AudioContext();
    audioCtx.resume();
    const start = audioCtx.currentTime;
    [0, 0.22, 0.44].forEach((offset) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.3, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.16);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(start + offset);
      osc.stop(start + offset + 0.2);
    });
  } catch {}
}

function stopAlarm() {
  clearInterval(alarmTimer);
  alarmTimer = null;
}

function startAlarm() {
  stopAlarm();
  let rounds = 0;
  beepGroup();
  alarmTimer = setInterval(() => {
    if (++rounds >= 8) return stopAlarm(); // the window keeps flashing after the sound stops
    beepGroup();
  }, 2000);
}

/* ---------- Timer ---------- */

function setDuration(ms) {
  t.duration = ms;
  t.remaining = ms;
  save();
}

// 'HHMMSS' digits to milliseconds. Overflowing parts carry, so 00:90 becomes 01:30.
function digitsToMs(d) {
  const p = d.padStart(6, '0');
  const s = Number(p.slice(0, 2)) * 3600 + Number(p.slice(2, 4)) * 60 + Number(p.slice(4));
  return Math.min(s, 359999) * 1000;
}

// Typed digits with nothing selected fill from the right, like a microwave: 2 5 0 0 becomes 25:00.
function commitBuffer() {
  if (!t.buffer) return true;
  const total = digitsToMs(t.buffer);
  t.buffer = '';
  if (total <= 0) return false;
  setDuration(total);
  return true;
}

// A selected digit is edited in place. Typing replaces it and moves right.
function commitEdit() {
  const total = digitsToMs(t.edit.digits);
  t.edit = null;
  if (total <= 0) return false;
  setDuration(total);
  return true;
}

const commitEdits = () => (t.edit ? commitEdit() : commitBuffer());

function selectDigit(i) {
  if (mode !== 'timer' || t.running || t.done) return;
  if (t.edit) {
    t.edit.cursor = Math.min(5, Math.max(t.edit.wide ? 0 : 2, i));
    return update();
  }
  if (t.buffer) commitBuffer();
  const sec = Math.ceil(t.remaining / 1000);
  const digits = pad(Math.floor(sec / 3600)) + pad(Math.floor((sec % 3600) / 60)) + pad(sec % 60);
  const wide = t.duration >= 3600000 || sec >= 3600;
  t.edit = { digits, cursor: Math.min(5, Math.max(wide ? 0 : 2, i)), wide };
  update();
}

function setEditDigit(value) {
  const e = t.edit;
  e.digits = e.digits.slice(0, e.cursor) + value + e.digits.slice(e.cursor + 1);
}

function editDigit(k) {
  setEditDigit(k);
  if (t.edit.cursor < 5) t.edit.cursor++;
  else commitEdit(); // the last digit is typed, so the edit is finished
  update();
}

function moveCursor(dir) {
  const e = t.edit;
  let c = e.cursor + dir;
  if (c < (e.wide ? 0 : 2)) e.wide = true; // moving left of the minutes reveals the hours
  e.cursor = Math.min(5, Math.max(0, c));
  update();
}

function stepDigit(dir) {
  setEditDigit(String((Number(t.edit.digits[t.edit.cursor]) + dir + 10) % 10));
  update();
}

function editBackspace() {
  setEditDigit('0');
  if (t.edit.cursor > (t.edit.wide ? 0 : 2)) t.edit.cursor--;
  update();
}

function toggleTimer() {
  if (t.running) {
    t.remaining = Math.max(0, t.endAt - performance.now());
    t.running = false;
    return;
  }
  if (!commitEdits() || t.remaining <= 0) return;
  t.running = true;
  t.endAt = performance.now() + t.remaining;
}

function finishTimer() {
  t.running = false;
  t.remaining = 0;
  t.done = true;
  startAlarm();
  window.api.flash(true);
}

function dismissAlarm() {
  stopAlarm();
  window.api.flash(false);
  t.done = false;
  t.remaining = t.duration;
  update();
}

function addMinute() {
  if (t.done || !commitEdits()) return;
  const cap = 99 * 3600000;
  if (t.duration + 60000 > cap) return;
  t.duration += 60000;
  if (t.running) t.endAt += 60000; else t.remaining += 60000;
  save();
  update();
}

function usePreset(minutes) {
  if (t.running) return;
  if (t.done) dismissAlarm();
  t.buffer = '';
  t.edit = null;
  setDuration(minutes * 60000);
  update();
}

function typeDigit(d) {
  if (mode !== 'timer' || t.running || t.done || t.buffer.length >= 6) return;
  t.buffer += d;
  update();
}

function backspace() {
  if (mode !== 'timer' || t.running || t.done) return;
  t.buffer = t.buffer.slice(0, -1);
  update();
}

/* ---------- Stopwatch ---------- */

const swElapsed = (now) => (sw.running ? sw.elapsed + (now - sw.startAt) : sw.elapsed);

function toggleStopwatch() {
  const now = performance.now();
  if (sw.running) {
    sw.elapsed += now - sw.startAt;
    sw.running = false;
  } else {
    sw.startAt = now;
    sw.running = true;
  }
}

function lap() {
  if (mode !== 'stopwatch' || !sw.running) return;
  const total = swElapsed(performance.now());
  sw.laps.push({ n: sw.laps.length + 1, split: total - sw.lastLap, total });
  sw.lastLap = total;
  renderLaps();
  update();
}

function fmtStopwatch(ms) {
  const cs = Math.floor(ms / 10) % 100;
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const main = h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
  return { main, cs: pad(cs) };
}

function fmtLap(ms) {
  const { main, cs } = fmtStopwatch(ms);
  return `${main}.${cs}`;
}

function renderLaps() {
  el.laps.replaceChildren(
    ...sw.laps.slice().reverse().map((l) => {
      const li = document.createElement('li');
      for (const text of [`Lap ${l.n}`, fmtLap(l.split), fmtLap(l.total)]) {
        const span = document.createElement('span');
        span.textContent = text;
        li.append(span);
      }
      return li;
    })
  );
}

/* ---------- Shared actions ---------- */

function toggle() {
  if (t.done) return dismissAlarm();
  if (mode === 'timer') toggleTimer();
  else if (mode === 'stopwatch') toggleStopwatch();
  update();
}

function reset() {
  if (t.done) return dismissAlarm();
  if (mode === 'timer') {
    t.running = false;
    t.buffer = '';
    t.edit = null;
    t.remaining = t.duration;
  } else if (mode === 'stopwatch') {
    sw.elapsed = 0;
    sw.running = false;
    sw.lastLap = 0;
    sw.laps = [];
    renderLaps();
  }
  update();
}

function setMode(next) {
  if (mode === 'timer' && next !== 'timer') commitEdits();
  mode = next;
  el.tabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === next)));
  save();
  update();
}

function setView(next) {
  if (next === view) return;
  if (view !== 'focus') lastView = view;
  view = next;
  body.dataset.view = next;
  el.hide.setAttribute('aria-pressed', String(next === 'compact'));
  if (next === 'focus') revealExit();
  save();
}

function setTheme(next) {
  theme = next;
  document.documentElement.dataset.theme = next;
  const light = next === 'light';
  el.theme.setAttribute('aria-pressed', String(light));
  el.theme.title = light ? 'Black theme (B)' : 'White theme (B)';
  window.api.setTheme(light);
  save();
}

function syncChrome() {
  body.dataset.fullscreen = String(isFullscreen);
  const full = $('#btn-full');
  full.title = isFullscreen ? 'Exit full screen (F11)' : 'Full screen (F11)';
  full.setAttribute('aria-label', isFullscreen ? 'Exit full screen' : 'Full screen');
  el.pin.title = isFullscreen && pinned ? 'Pinned (applies again after full screen)' : 'Keep on top (P)';
}

function setPinned(value) {
  pinned = value;
  el.pin.setAttribute('aria-pressed', String(value));
  window.api.setPinned(value);
  syncChrome();
  save();
}

const controlsHidden = () => getComputedStyle(el.dock).display === 'none';

/* ---------- Rendering ---------- */

let ticker = null;
let tickerMs = 0;
let lastTime = '';
let lastControls = '';

function ensureTicker() {
  // Fast while something is counting, slow when only the clock is showing, off otherwise.
  const ms = t.running || sw.running ? 33 : mode === 'clock' ? 250 : 0;
  if (ms === tickerMs) return;
  clearInterval(ticker);
  ticker = ms ? setInterval(tick, ms) : null;
  tickerMs = ms;
}

function tick() {
  if (t.running && t.endAt - performance.now() <= 0) finishTimer();
  update();
}

function update() {
  ensureTicker();
  render();
}

// Wraps digits so they can be clicked (editable), dimmed (placeholder zeros) or highlighted (selected).
// `first` is the absolute HHMMSS position of the first digit in `text`.
function markup(text, { dimDigits = 0, first = 0, selected = -1, editable = false } = {}) {
  let seen = 0;
  let out = '';
  for (const c of text) {
    const isDigit = c >= '0' && c <= '9';
    const dim = isDigit ? seen < dimDigits : dimDigits > 0 && seen <= dimDigits;
    const abs = first + seen;
    if (isDigit) seen++;
    const classes = [];
    if (isDigit && editable) classes.push('dgt');
    if (dim) classes.push('dim');
    if (isDigit && abs === selected) classes.push('sel');
    out += classes.length
      ? `<span class="${classes.join(' ')}"${isDigit ? ` data-i="${abs}"` : ''}>${c}</span>`
      : c;
  }
  return out;
}

// Rough width in em, used to size the digits so they fill the window.
function widthEm(text, extraDigits = 0, extraSeps = 0) {
  const digits = (text.match(/\d/g) || []).length;
  const seps = text.length - digits;
  return (digits + extraDigits) * 0.6 + (seps + extraSeps) * 0.3;
}

function setTime(html, plain, w) {
  const key = mode + html;
  if (key === lastTime) return;
  lastTime = key;
  el.time.innerHTML = html;
  el.time.style.setProperty('--w', w.toFixed(2));
  document.title = `${plain} - ${{ timer: 'Timer', stopwatch: 'Stopwatch', clock: 'Clock' }[mode]}`;
}

function currentState() {
  if (t.done) return 'done';
  if (mode === 'timer') return t.running ? 'running' : t.remaining < t.duration ? 'paused' : 'idle';
  if (mode === 'clock') return 'idle';
  return sw.running ? 'running' : sw.elapsed > 0 ? 'paused' : 'idle';
}

function hintFor(state) {
  if (state === 'done') return "Time's up. Press Space to dismiss.";
  if (mode === 'clock') return 'Shows the time on this computer. T opens the timer, S the stopwatch.';
  if (mode === 'stopwatch') return 'Space starts and pauses. L records a lap.';
  if (state === 'running') return 'Space pauses. R resets.';
  if (t.edit) return 'Type to replace a digit. Arrows move. Esc cancels.';
  return 'Click a digit or type numbers to set the time. Space starts.';
}

function renderClock() {
  const d = new Date();
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  if (!clock.h24) h = h % 12 || 12;
  const hh = clock.h24 ? pad(h) : String(h);
  const main = `${hh}:${pad(d.getMinutes())}`;
  const sec = `:${pad(d.getSeconds())}`;

  let html = main;
  let plain = main;
  if (clock.seconds) { html += `<span class="ms">${sec}</span>`; plain += sec; }
  if (!clock.h24) { html += `<span class="ampm">${ampm}</span>`; plain += ` ${ampm}`; }

  // Size from a fixed two-digit template so the digits don't jump at 9:59 to 10:00.
  const w = widthEm(clock.seconds ? '00:00:00' : '00:00') + (clock.h24 ? 0 : 0.75);
  setTime(html, plain, w);

  if (clock.date) {
    const text = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    if (el.date.textContent !== text) el.date.textContent = text;
  }
}

function syncClock() {
  el.opts.forEach((b) => b.setAttribute('aria-pressed', String(clock[b.dataset.opt])));
  el.date.classList.toggle('off', !clock.date);
}

function render() {
  const now = performance.now();
  const state = currentState();
  let frac = 0;

  if (mode === 'timer') {
    const rem = t.running ? Math.max(0, t.endAt - now) : t.remaining;
    frac = t.duration ? rem / t.duration : 0;

    const editable = !t.running && !t.done;
    const withHours = (d, first) => (first === 0 ? `${d.slice(0, 2)}:${d.slice(2, 4)}:${d.slice(4)}` : `${d.slice(2, 4)}:${d.slice(4)}`);

    if (t.edit && editable) {
      const first = t.edit.wide ? 0 : 2;
      const text = withHours(t.edit.digits, first);
      setTime(markup(text, { first, selected: t.edit.cursor, editable }), text, widthEm(text));
    } else if (t.buffer && editable) {
      const slots = t.buffer.length > 4 ? 6 : 4;
      const first = 6 - slots;
      const text = withHours(t.buffer.padStart(6, '0'), first);
      setTime(markup(text, { dimDigits: slots - t.buffer.length, first, editable }), text, widthEm(text));
    } else {
      const sec = Math.ceil(rem / 1000);
      const h = Math.floor(sec / 3600);
      const showHours = t.duration >= 3600000 || h > 0;
      const text = withHours(pad(h) + pad(Math.floor((sec % 3600) / 60)) + pad(sec % 60), showHours ? 0 : 2);
      setTime(markup(text, { first: showHours ? 0 : 2, editable }), text, widthEm(text));
    }
  } else if (mode === 'clock') {
    renderClock();
  } else {
    const { main, cs } = fmtStopwatch(swElapsed(now));
    setTime(`${main}<span class="ms">.${cs}</span>`, `${main}.${cs}`, widthEm(main, 2, 1));
  }

  el.progress.style.transform = `scaleX(${frac.toFixed(4)})`;

  const controlsKey = [mode, state, t.buffer.length, !!t.edit, t.running, sw.running].join('|');
  if (controlsKey === lastControls) return;
  lastControls = controlsKey;

  body.dataset.mode = mode;
  body.dataset.state = state;
  body.dataset.editing = String(!!t.edit);
  el.start.textContent = state === 'done' ? 'Dismiss' : state === 'running' ? 'Pause' : state === 'paused' ? 'Resume' : 'Start';
  el.reset.disabled = mode === 'timer' ? state === 'idle' && !t.buffer && !t.edit : state === 'idle';
  el.add.disabled = state === 'done';
  el.lap.disabled = !(mode === 'stopwatch' && sw.running);
  el.presets.forEach((b) => { b.disabled = t.running; });
  el.hint.textContent = hintFor(state);
}

/* ---------- Focus-view exit button ---------- */

let exitTimeout;
function revealExit() {
  el.float.classList.add('show');
  clearTimeout(exitTimeout);
  exitTimeout = setTimeout(() => el.float.classList.remove('show'), 1800);
}
window.addEventListener('mousemove', () => { if (view === 'focus') revealExit(); });

/* ---------- Events ---------- */

el.tabs.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
el.start.addEventListener('click', toggle);
el.reset.addEventListener('click', reset);
el.add.addEventListener('click', addMinute);
el.lap.addEventListener('click', lap);
el.presets.forEach((b) => b.addEventListener('click', () => usePreset(Number(b.dataset.min))));
el.opts.forEach((b) => b.addEventListener('click', () => {
  clock[b.dataset.opt] = !clock[b.dataset.opt];
  syncClock();
  save();
  update();
}));
el.theme.addEventListener('click', () => setTheme(theme === 'light' ? 'dark' : 'light'));
el.pin.addEventListener('click', () => setPinned(!pinned));
el.hide.addEventListener('click', () => setView(view === 'compact' ? 'full' : 'compact'));
el.focus.addEventListener('click', () => setView('focus'));
el.exit.addEventListener('click', () => setView(lastView));

document.querySelector('#btn-min').addEventListener('click', () => window.api.win('minimize'));
document.querySelector('#btn-full').addEventListener('click', () => window.api.win('fullscreen'));
window.api.onState((state) => {
  isFullscreen = Boolean(state.fullscreen);
  syncChrome();
});
document.querySelector('#btn-close').addEventListener('click', () => window.api.win('close'));
document.querySelector('#btn-close2').addEventListener('click', () => window.api.win('close'));

// Drag the window by the digits. A press that barely moves still counts as a click.
let press = null;
let dragging = false;
let suppressClick = false;

el.display.addEventListener('mousedown', (e) => {
  if (e.button === 0) press = { x: e.screenX, y: e.screenY };
});
window.addEventListener('mousemove', (e) => {
  if (!press || dragging || isFullscreen) return;
  if (Math.hypot(e.screenX - press.x, e.screenY - press.y) > 4) {
    dragging = true;
    window.api.dragStart();
  }
});
function endPress() {
  if (dragging) {
    window.api.dragEnd();
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
  }
  press = null;
  dragging = false;
}
window.addEventListener('mouseup', endPress);
window.addEventListener('blur', endPress);

// With the buttons hidden, clicking the digits starts and pauses.
// With the buttons showing, clicking a digit selects it for editing.
el.display.addEventListener('click', (e) => {
  if (suppressClick) return;
  if (t.done || controlsHidden()) return toggle();
  const digit = e.target.closest('.dgt');
  if (digit) selectDigit(Number(digit.dataset.i));
  else if (t.edit) { commitEdit(); update(); }
});

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') return window.api.win('close');
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  const onButton = e.target instanceof HTMLButtonElement;

  if (k === ' ') {
    e.preventDefault();
    if (!e.repeat) toggle();
  } else if (k === 'Enter') {
    if (!onButton && !e.repeat) toggle();
  } else if (/^[0-9]$/.test(k)) {
    if (t.edit) editDigit(k); else typeDigit(k);
  } else if (k === 'Backspace') {
    if (t.edit) editBackspace(); else backspace();
  } else if (k.startsWith('Arrow') && mode === 'timer' && !t.running && !t.done) {
    e.preventDefault();
    if (!t.edit) selectDigit(5);
    else if (k === 'ArrowLeft') moveCursor(-1);
    else if (k === 'ArrowRight') moveCursor(1);
    else if (k === 'ArrowUp') stepDigit(1);
    else if (k === 'ArrowDown') stepDigit(-1);
  } else if (k === 'F11') {
    e.preventDefault();
    window.api.win('fullscreen');
  } else if (k === 'Escape') {
    if (t.done) dismissAlarm();
    else if (t.edit) { t.edit = null; update(); }
    else if (isFullscreen) window.api.win('fullscreen');
    else if (view === 'focus') setView(lastView);
  } else if (!e.repeat) {
    switch (k.toLowerCase()) {
      case 'r': reset(); break;
      case 'l': lap(); break;
      case 't': setMode('timer'); break;
      case 's': setMode('stopwatch'); break;
      case 'c': setMode('clock'); break;
      case 'h': setView(view === 'compact' ? 'full' : 'compact'); break;
      case 'f': setView(view === 'focus' ? lastView : 'focus'); break;
      case 'p': setPinned(!pinned); break;
      case 'b': setTheme(theme === 'light' ? 'dark' : 'light'); break;
    }
  }
});

// Stops Space from also clicking whichever button has focus.
window.addEventListener('keyup', (e) => { if (e.key === ' ') e.preventDefault(); });

/* ---------- Init ---------- */

(function init() {
  const saved = load();
  if (Number.isFinite(saved.duration) && saved.duration > 0) {
    t.duration = saved.duration;
    t.remaining = saved.duration;
  }
  for (const key of Object.keys(clock)) {
    if (typeof saved.clock?.[key] === 'boolean') clock[key] = saved.clock[key];
  }
  syncClock();
  renderLaps();
  setTheme(theme);
  setMode(['timer', 'stopwatch', 'clock'].includes(saved.mode) ? saved.mode : 'timer');
  if (saved.view === 'compact' || saved.view === 'focus') setView(saved.view);
  if (saved.pinned) setPinned(true);
})();

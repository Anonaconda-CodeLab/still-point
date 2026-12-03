/* Copyright (C) 2026 Anonaconda Code Lab · SPDX-License-Identifier: GPL-3.0-or-later
   ---------- The control pause: the studio's shared breath-hold test ----------
   After a normal breath out, the person pinches their nose and holds until the first definite urge to breathe (not as
   long as they can), then answers whether their first breath in was calm. Also known as the BOLT score.

   Self-contained so other studio apps can use it unchanged: no imports, no storage, no network, no app globals. The
   host app decides when to offer it, keeps the screen awake, and saves what it hands back. Still Point is its home
   (since 1.0.3): another app copies this file and control-pause.css from Still Point, unchanged.

   The design the owner agreed (5 Nov 2026):
   - no seconds shown during the hold, only a still, calm circle; the whole screen is the Stop button;
   - under 3 seconds is a mis-tap and isn't counted; a hold stops by itself at 2 minutes;
   - "Was your first breath in calm?": a No is kept, marked "held too long", and left out of the usual value and trend;
   - the usual value is the median of the last 7 calm results, shown from the 7th;
   - the ranges are a breathing teachers' training guide (Oxygen Advantage), not a health measure;
   - leaving the page during a hold (screen off, another app) discards the test. */
const ControlPause = (() => {
  'use strict';
  const MIN_S = 3, CAP_S = 120, USUAL_N = 7;
  // the answer buttons wake this long after the Stop press is fully let go, so a double tap can't answer for you
  const ANSWER_WAIT_MS = 600;

  /* ---------- pure helpers (tested) ---------- */
  // the training guide's bands, in seconds: [from, to, label]; 40 s is the guide's advanced training target
  const RANGES = [[0, 10, 'under 10 s'], [10, 20, '10–20 s'], [20, 30, '20–30 s'], [30, 40, '30–40 s'], [40, Infinity, '40 s and over']];
  const rangeOf = s => { const i = RANGES.findIndex(([a, b]) => s >= a && s < b); return i < 0 ? null : { index: i, label: RANGES[i][2] }; };
  const median = v => { const a = v.slice().sort((x, y) => x - y), n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; };
  // results: [{ t, seconds, calm }]; only calm ones count
  const calmOf = results => results.filter(r => r && r.calm === true && Number.isFinite(r.seconds)).sort((a, b) => a.t - b.t);
  const trendReady = results => calmOf(results).length >= USUAL_N;
  // the usual value: the median of the last 7 calm results, or null before there are 7
  function usualOf(results) {
    const c = calmOf(results);
    return c.length >= USUAL_N ? median(c.slice(-USUAL_N).map(r => r.seconds)) : null;
  }
  // for a chart: each result in time order with the usual value as it stood then (null before the 7th calm result);
  // results held too long keep their place but are marked, and don't move the usual line
  function trendOf(results) {
    const all = results.filter(r => r && Number.isFinite(r.seconds)).sort((a, b) => a.t - b.t), seen = [];
    return all.map(r => {
      if (r.calm === true) seen.push(r.seconds);
      return { t: r.t, seconds: r.seconds, calm: r.calm === true, usual: seen.length >= USUAL_N ? median(seen.slice(-USUAL_N)) : null };
    });
  }
  /* the hold's clock, kept apart from the screen so it can be tested: start(), then stop() gives
     { status: 'short' } under 3 s, or { status: 'done', seconds, capped } (whole seconds; 120 at most) */
  function createHold(now = () => performance.now()) {
    let t0 = null;
    return {
      start() { t0 = now(); },
      elapsed() { return t0 == null ? 0 : (now() - t0) / 1000; },
      stop() {
        if (t0 == null) return { status: 'none' };
        const s = (now() - t0) / 1000; t0 = null;
        if (s < MIN_S) return { status: 'short', exact: s };
        const capped = s >= CAP_S;
        return { status: 'done', seconds: capped ? CAP_S : Math.round(s), capped, exact: s };
      }
    };
  }

  /* ---------- the texts (in one place, so every app says the same) ---------- */
  const TEXT = {
    title: 'Control pause',
    safetyTitle: 'Before your first control pause',
    safety: [
      'The control pause is a gentle breath hold after a normal breath out. It is a wellness exercise, not a medical test.',
      'Don’t do it if you are pregnant, or have a heart condition, epilepsy or high blood pressure, unless your doctor says it is fine.',
      'Keep it gentle: stop at the first urge to breathe, never strain.',
      'If you feel dizzy or unwell, stop and breathe normally.'
    ],
    understand: 'I understand',
    seated: 'Sit down comfortably first.',
    before: 'Sit upright and breathe normally through your nose for a moment.',
    steps: ['Breathe out normally, without pushing.', 'Pinch your nose and tap Start.',
      'Tap anywhere at the first definite urge to breathe: a swallow, a tightening in the throat, a twitch of the tummy.'],
    notLong: 'Not as long as you can hold.',
    gentle: 'Keep it gentle. Stop if you feel unwell.',
    start: 'Start', skip: 'Skip today', again: 'Try again',
    holdMain: 'Tap anywhere at the first definite urge to breathe',
    holdSub: 'Not as long as you can hold.',
    holdLabel: 'Stop: tap at the first urge to breathe',
    short: 'Too short to count. Try again?',
    shortSub: 'Holds under 3 seconds are taken as a mis-tap.',
    interrupted: 'The test was interrupted. Try again when you’re ready.',
    release: 'Release your nose and breathe in gently through it.',
    capped: 'Stopped at 2 minutes.',
    calmQ: 'Was your first breath in calm?',
    calmHint: 'Calm means like a normal breath. If you needed a big breath in, you held a little too long: the result is kept but left out of your usual value.',
    yes: 'Yes, calm', no: 'No, I needed a big breath',
    seconds: s => `${s} s`
  };

  /* ---------- the screens ---------- */
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    for (const k of kids) if (k != null) e.append(k);
    return e;
  }
  /* mount(container, options) runs the test in the container and calls back:
     - onResult({ startedAt, seconds, calm, capped }) when it is answered; onCancel() if skipped;
     - onAck() when the safety note is confirmed (shown first if options.ack is false; the host remembers it);
     - onHold(true/false) when a hold starts and ends (the host keeps the screen awake); tone() at the 2-minute stop.
     options.seated adds "Sit down comfortably first" (after a standing test). Returns { cancel() }. */
  function mount(root, o = {}) {
    const now = o.now || (() => performance.now()), clock = createHold(now);
    let capTimer = null, holding = false, startedAt = 0, done = false;
    // keys held down from the Stop press (Enter repeats while held): each tracked from the start of the hold until let go
    const heldKeys = new Set(); let onWakeKey = null;
    const onKeyDown = e => { heldKeys.add(e.code || e.key); }, onKeyUp = e => { heldKeys.delete(e.code || e.key); };
    // a key let go while the page doesn't have the focus (Ctrl+L to the address bar, another window) never sends its
    // keyup here: when the window loses the focus, forget the held keys, so they can't keep the answers asleep
    // (a key still held then may be let go after the focus is back: its repeats are refused below, so only a fresh press counts)
    const onBlur = () => { heldKeys.clear(); if (onWakeKey) onWakeKey(); };
    // on the answer screen, a repeat of a held key (Enter on the focused button would click it) is refused until it's answered
    const onRepeat = e => { if (e.repeat) { e.preventDefault(); e.stopPropagation(); } };
    const repeatOff = () => document.removeEventListener('keydown', onRepeat, true);
    const keysOff = () => {
      document.removeEventListener('keydown', onKeyDown, true); document.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      if (onWakeKey) document.removeEventListener('keyup', onWakeKey, true); onWakeKey = null;
    };
    const screen = (...kids) => { root.replaceChildren(el('div', { class: 'ctp' }, ...kids)); const f = root.querySelector('[data-focus]'); if (f) f.focus(); };
    const btn = (label, cls, fn, focus) => el('button', Object.assign({ type: 'button', class: 'btn ' + cls, onclick: fn }, focus ? { 'data-focus': '' } : {}), label);
    const skipBtn = () => btn(TEXT.skip, 'ghost', cancel);
    const endHold = () => { holding = false; clearTimeout(capTimer); capTimer = null; document.removeEventListener('visibilitychange', onHide); o.onHold && o.onHold(false); };
    function onHide() { if (holding && document.visibilityState === 'hidden') { endHold(); clock.stop(); keysOff(); interrupted(); } }
    function cancel() { if (done) return; if (holding) { endHold(); clock.stop(); } keysOff(); repeatOff(); done = true; o.onCancel && o.onCancel(); }
    function safety() {
      screen(el('h2', {}, TEXT.safetyTitle), el('ul', { class: 'ctp-safety' }, ...TEXT.safety.map(t => el('li', {}, t))),
        el('div', { class: 'ctp-acts' }, btn(TEXT.understand, 'primary', () => { o.onAck && o.onAck(); before(); }, true), skipBtn()));
    }
    function before() {
      screen(el('h2', {}, TEXT.title),
        el('p', { class: 'ctp-lead' }, o.seated ? TEXT.seated + ' ' : '', TEXT.before),
        el('ol', { class: 'ctp-steps' }, ...TEXT.steps.map(t => el('li', {}, t))),
        el('p', { class: 'ctp-strong' }, TEXT.notLong),
        el('p', { class: 'ctp-fine' }, TEXT.gentle),
        el('div', { class: 'ctp-acts' }, btn(TEXT.start, 'primary', hold, true), skipBtn()));
    }
    function hold() {
      // the whole screen is the Stop button; nothing counts on it, so nothing invites holding longer
      startedAt = Date.now(); clock.start(); holding = true; heldKeys.clear();
      document.addEventListener('visibilitychange', onHide);
      document.addEventListener('keydown', onKeyDown, true); document.addEventListener('keyup', onKeyUp, true);
      window.addEventListener('blur', onBlur);
      o.onHold && o.onHold(true);
      const stopBtn = el('button', { type: 'button', class: 'ctp-hold', 'aria-label': TEXT.holdLabel, 'data-focus': '', onclick: stop },
        el('span', { class: 'ctp-circle', 'aria-hidden': 'true' }),
        el('span', { class: 'ctp-hold-main' }, TEXT.holdMain), el('span', { class: 'ctp-hold-sub' }, TEXT.holdSub));
      screen(stopBtn);
      // the timer and the hold's clock are different clocks: the timer's stop is the 2-minute stop, whatever the clock says
      capTimer = setTimeout(() => { if (holding) { o.tone && o.tone(); stop(true); } }, CAP_S * 1000);
    }
    function stop(auto) {   // auto === true only from the 2-minute timer (a tap passes its click event)
      if (!holding) return;
      endHold();
      const r = clock.stop();
      if (auto === true) Object.assign(r, { status: 'done', seconds: CAP_S, capped: true });
      if (r.status === 'short') { keysOff(); return short(); }
      after(r);
    }
    function short() {
      screen(el('h2', {}, TEXT.short), el('p', { class: 'ctp-fine' }, TEXT.shortSub),
        el('div', { class: 'ctp-acts' }, btn(TEXT.again, 'primary', before, true), skipBtn()));
    }
    function interrupted() {
      screen(el('h2', {}, TEXT.title), el('p', { class: 'ctp-lead' }, TEXT.interrupted),
        el('div', { class: 'ctp-acts' }, btn(TEXT.again, 'primary', before, true), skipBtn()));
    }
    /* The answer only counts from a fresh press. The buttons start disabled (a disabled button takes no clicks, including
       the click a double tap's second tap or a held Enter key would send), and wake ANSWER_WAIT_MS after every key held
       from the Stop press is let go. Only then does "Yes, calm" get the focus. A key's repeats never count (onRepeat). */
    function after(r) {
      let ready = false, wake = null;
      const answer = calm => { if (done || !ready) return; done = true; keysOff(); repeatOff(); clearTimeout(wake); o.onResult && o.onResult({ startedAt, seconds: r.seconds, calm, capped: r.capped }); };
      const yes = btn(TEXT.yes, 'primary', () => answer(true)), no = btn(TEXT.no, '', () => answer(false));
      yes.disabled = no.disabled = true;
      const arm = () => {
        clearTimeout(wake);
        wake = setTimeout(() => { if (heldKeys.size) return; ready = true; yes.disabled = no.disabled = false; keysOff(); yes.focus(); }, ANSWER_WAIT_MS);
      };
      document.addEventListener('keydown', onRepeat, true);
      onWakeKey = arm; document.addEventListener('keyup', arm, true);   // a held key: wait for it to be let go, then the pause
      screen(el('p', { class: 'ctp-lead' }, TEXT.release),
        el('div', { class: 'ctp-time', translate: 'no' }, TEXT.seconds(r.seconds)),
        r.capped ? el('p', { class: 'ctp-fine' }, TEXT.capped) : null,
        el('h2', {}, TEXT.calmQ), el('p', { class: 'ctp-fine' }, TEXT.calmHint),
        el('div', { class: 'ctp-acts' }, yes, no));
      arm();
    }
    if (o.ack === false) safety(); else before();
    return { cancel };
  }

  return { mount, createHold, usualOf, trendOf, trendReady, rangeOf, RANGES, TEXT, MIN_S, CAP_S, USUAL_N };
})();
globalThis.ControlPause = ControlPause;

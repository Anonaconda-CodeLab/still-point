// Copyright (C) 2026 Anonaconda Code Lab · SPDX-License-Identifier: GPL-3.0-or-later
// The control pause (src/control-pause.js): its helpers, its clock, and its screens run as written (taken from the
// built page) against a stand-in page and a simulated clock, pressing the real buttons, as Lead One's live tests do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { distHtml } from './helpers.mjs';

const code = readFileSync(new URL('../src/control-pause.js', import.meta.url), 'utf8');

/* ---------- a stand-in page: just what the module uses ---------- */
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.className = ''; this.attrs = {}; this.children = []; this.on = {}; this.focused = false; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }
  append(...k) { for (const x of k) this.children.push(typeof x === 'string' ? { text: x } : x); }
  replaceChildren(...k) { this.children = []; this.append(...k); }
  focus() { this.focused = true; El.active = this; }
  click() { if (this.disabled) return; for (const f of this.on.click || []) f({ target: this }); }   // as a browser: a disabled button takes no clicks
  get textContent() { return this.children.map(c => c instanceof El ? c.textContent : c.text).join(''); }
  all() { return this.children.filter(c => c instanceof El).flatMap(c => [c, ...c.all()]); }
  querySelector(sel) { const a = /^\[([\w-]+)\]$/.exec(sel); return this.all().find(e => a && a[1] in e.attrs) || null; }
}
function page() {
  const clk = { t: 0 }, timers = [], docOn = {}, winOn = {};
  const document = {
    visibilityState: 'visible', createElement: t => new El(t),
    addEventListener: (t, f) => { (docOn[t] = docOn[t] || []).push(f); },
    removeEventListener: (t, f) => { docOn[t] = (docOn[t] || []).filter(x => x !== f); }
  };
  const window = {
    addEventListener: (t, f) => { (winOn[t] = winOn[t] || []).push(f); },
    removeEventListener: (t, f) => { winOn[t] = (winOn[t] || []).filter(x => x !== f); }
  };
  const ctx = {
    document, window, Date, Math, Number, Object, Infinity,
    performance: { now: () => clk.t * 1000 },
    setTimeout: (f, ms) => { const x = { at: clk.t + ms / 1000, f }; timers.push(x); return x; },
    clearTimeout: x => { const i = timers.indexOf(x); if (i >= 0) timers.splice(i, 1); }
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(code, ctx);
  const P = {
    CP: ctx.ControlPause, root: new El('div'), document, docOn, timers,
    // time passes: timers that fall due run in order
    wait(s) { const end = clk.t + s; for (;;) { timers.sort((a, b) => a.at - b.at); if (!timers.length || timers[0].at > end) break; const x = timers.shift(); clk.t = x.at; x.f(); } clk.t = end; },
    text: () => P.root.textContent,
    button: label => { const b = P.root.all().find(e => e.tagName === 'BUTTON' && e.textContent === label); assert.ok(b, 'button: ' + label + ' in ' + P.text()); return b; },
    holdButton: () => P.root.all().find(e => e.className === 'ctp-hold'),
    nowMs: () => clk.t * 1000,
    hide() { document.visibilityState = 'hidden'; for (const f of docOn.visibilitychange || []) f(); },
    // { repeat } marks a held key's repeat; { act } also does what a browser does with an unrefused Enter: clicks the focused button
    key(type, code = 'Enter', { repeat = false, act = false } = {}) {
      let refused = false; const e = { type, code, key: code, repeat, preventDefault() { refused = true; }, stopPropagation() {} };
      for (const f of [...(docOn[type] || [])]) f(e);
      if (act && type === 'keydown' && code === 'Enter' && !refused && El.active && El.active.tagName === 'BUTTON' && P.root.all().includes(El.active)) El.active.click();
    },
    blur() { for (const f of [...(winOn.blur || [])]) f({ type: 'blur' }); },
    listeners: () => [...Object.values(docOn), ...Object.values(winOn)].reduce((n, a) => n + a.length, 0)
  };
  return P;
}
function run(opts = {}) {
  const P = page(), log = { results: [], cancels: 0, acks: 0, holds: [], tones: 0 };
  P.CP.mount(P.root, Object.assign({
    ack: true, onResult: r => log.results.push(r), onCancel: () => log.cancels++, onAck: () => log.acks++,
    onHold: on => log.holds.push(on), tone: () => log.tones++
  }, opts));
  return { P, log };
}

/* ---------- helpers ---------- */
test('ranges: the training guide\'s bands, edges included in the band above', () => {
  const { CP } = page();
  const at = s => CP.rangeOf(s).label;
  assert.equal(at(3), 'under 10 s'); assert.equal(at(9.9), 'under 10 s'); assert.equal(at(10), '10–20 s');
  assert.equal(at(19), '10–20 s'); assert.equal(at(20), '20–30 s'); assert.equal(at(30), '30–40 s');
  assert.equal(at(40), '40 s and over'); assert.equal(at(120), '40 s and over');
  assert.equal(CP.RANGES.length, 5);
});

test('usual value: the median of the last 7 calm results, none before 7; held-too-long results never count', () => {
  const { CP } = page();
  const r = (t, seconds, calm = true) => ({ t, seconds, calm });
  const six = [r(1, 20), r(2, 22), r(3, 24), r(4, 26), r(5, 28), r(6, 30)];
  assert.equal(CP.usualOf(six), null); assert.equal(CP.trendReady(six), false);
  assert.equal(CP.usualOf([...six, r(7, 90, false), r(8, 99, false)]), null, 'held too long: not a 7th result');
  const seven = [...six, r(7, 32)];
  assert.equal(CP.usualOf(seven), 26); assert.equal(CP.trendReady(seven), true);
  assert.equal(CP.usualOf([...seven, r(9, 5, false)]), 26, 'a held-too-long result doesn\'t move it');
  assert.equal(CP.usualOf([r(0, 10), ...seven]), 26, 'only the last 7 calm count');
  assert.equal(CP.usualOf([...seven.slice(1), r(8, 33)]), 28);
  assert.equal(CP.usualOf([...seven].reverse()), 26, 'in time order whatever the input order');
  // even count can't happen with 7, but the median is a proper median
  assert.equal(CP.usualOf([r(1, 10), r(2, 10), r(3, 10), r(4, 10), r(5, 40), r(6, 40), r(7, 40)]), 10);
});

test('trend: every result in time order, the usual line from the 7th calm result, held-too-long marked and not counted', () => {
  const { CP } = page();
  const rs = [1, 2, 3, 4, 5, 6].map(i => ({ t: i, seconds: 20 + i, calm: true }));
  rs.splice(3, 0, { t: 3.5, seconds: 60, calm: false });
  rs.push({ t: 7, seconds: 30, calm: true }, { t: 8, seconds: 31, calm: true });
  const tr = JSON.parse(JSON.stringify(CP.trendOf(rs)));
  assert.equal(tr.length, 9);
  assert.deepEqual(tr.map(x => x.usual), [null, null, null, null, null, null, null, 24, 25]);
  assert.deepEqual(tr.filter(x => !x.calm).map(x => x.seconds), [60]);
});

test('clock: under 3 s is a mis-tap; whole seconds; 2 minutes at most, marked as stopped there', () => {
  const { CP } = page();
  let t = 0; const h = CP.createHold(() => t * 1000);
  const hold = s => { t = 0; h.start(); t = s; return JSON.parse(JSON.stringify(h.stop())); };
  assert.equal(hold(2.99).status, 'short');
  assert.deepEqual([hold(3).status, hold(3).seconds], ['done', 3]);
  assert.equal(hold(24.4).seconds, 24); assert.equal(hold(24.6).seconds, 25);
  assert.deepEqual([hold(119.9).seconds, hold(119.9).capped], [120, false]);
  assert.deepEqual([hold(130).seconds, hold(130).capped], [120, true]);
  assert.equal(h.stop().status, 'none', 'stop without a start does nothing');
});

/* ---------- the screens ---------- */
test('screens: the safety note comes first until confirmed, then the instructions; "Sit down" only after a standing test', () => {
  let { P, log } = run({ ack: false });
  assert.match(P.text(), /^Before your first control pause/);
  for (const s of ['pregnant', 'heart condition', 'epilepsy', 'high blood pressure', 'unless your doctor says it is fine', 'not a medical test', 'stop and breathe normally'])
    assert.ok(P.text().includes(s), s);
  P.button('I understand').click();
  assert.equal(log.acks, 1);
  assert.match(P.text(), /^Control pause/);
  assert.ok(!P.text().includes('Sit down'));
  assert.ok(P.text().includes('first definite urge to breathe') && P.text().includes('Not as long as you can hold.'));
  ({ P } = run({ seated: true }));
  assert.match(P.text(), /Sit down comfortably first\. Sit upright/);
  assert.ok(!/BOLT/.test(code.replace(/\/\*[\s\S]*?\*\//g, '')), 'BOLT only in help text, never on the screens');
});

test('screens: the hold shows no seconds; the whole screen is the Stop button; the answer comes back with the time', () => {
  const { P, log } = run();
  P.button('Start').click();
  const stop = P.holdButton();
  assert.ok(stop, 'one full-screen button');
  assert.equal(P.root.all().filter(e => e.tagName === 'BUTTON').length, 1, 'nothing else to press during the hold');
  assert.ok(stop.focused, 'keyboard: Enter or Space stops');
  assert.deepEqual(log.holds, [true], 'the host keeps the screen awake');
  P.wait(20); assert.ok(!/\d/.test(P.text()), 'no numbers during the hold: ' + P.text());
  P.wait(5.4); stop.click();
  assert.deepEqual(log.holds, [true, false]);
  assert.match(P.text(), /Release your nose[\s\S]*25 s[\s\S]*Was your first breath in calm\?/);
  P.button('Yes, calm').click(); P.button('No, I needed a big breath').click();
  assert.equal(log.results.length, 0, 'not straight after Stop: a second tap of a double tap lands here');
  P.wait(0.7); P.button('No, I needed a big breath').click();
  assert.equal(log.results.length, 1);
  const r = log.results[0];
  assert.deepEqual([r.seconds, r.calm, r.capped], [25, false, false]);
  assert.ok(Number.isFinite(r.startedAt) && Math.abs(r.startedAt - Date.now()) < 60e3, 'when the hold started (a date)');
  P.button('Yes, calm').click();
  assert.equal(log.results.length, 1, 'answered once only');
});

test('screens: a mis-tap under 3 s saves nothing and offers to try again', () => {
  const { P, log } = run();
  P.button('Start').click(); P.wait(1.2); P.holdButton().click();
  assert.match(P.text(), /^Too short to count\. Try again\?/);
  assert.equal(log.results.length, 0);
  P.button('Try again').click(); P.button('Start').click(); P.wait(18); P.holdButton().click(); P.wait(0.7); P.button('Yes, calm').click();
  assert.deepEqual([log.results[0].seconds, log.results[0].calm], [18, true]);
});

test('screens: at 2 minutes the hold stops by itself with a soft tone, marked as stopped there', () => {
  const { P, log } = run();
  P.button('Start').click(); P.wait(119); assert.equal(log.tones, 0); P.wait(2);
  assert.equal(log.tones, 1);
  assert.match(P.text(), /120 s[\s\S]*Stopped at 2 minutes\./);
  P.wait(0.7); P.button('Yes, calm').click();
  assert.deepEqual([log.results[0].seconds, log.results[0].capped], [120, true]);
  assert.equal(P.timers.length, 0, 'no timer left behind');
});

test('screens: leaving the page during a hold discards it; Skip today and the host\'s cancel end it with nothing saved', () => {
  let { P, log } = run();
  P.button('Start').click(); P.wait(10); P.hide();
  assert.match(P.text(), /The test was interrupted\. Try again when you’re ready\./);
  assert.deepEqual(log.holds, [true, false]); assert.equal(P.timers.length, 0); assert.equal(log.results.length, 0);
  assert.equal((P.docOn.visibilitychange || []).length, 0, 'stops listening');
  P.button('Skip today').click(); assert.equal(log.cancels, 1);
  P = page(); let cancels = 0, holds = [];
  const m = P.CP.mount(P.root, { onCancel: () => cancels++, onHold: on => holds.push(on) });
  P.button('Start').click(); m.cancel(); m.cancel();
  assert.equal(cancels, 1); assert.deepEqual(holds, [true, false]); assert.equal(P.timers.length, 0);
});

/* ---------- self-contained, and in the page as written ---------- */
test('module: self-contained (no imports, storage, network or app globals) and built into the page unchanged', () => {
  const body = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const re of [/\bimport\b/, /\bexport\b/, /\brequire\(/, /localStorage|sessionStorage|indexedDB|caches\b/, /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/,
    /\$\(|\bS\.|getSettings|patchSettings|NATIVE|AppNative|chime\(|toast\(|innerHTML/])
    assert.ok(!re.test(body), 'not in the module: ' + re);
  // its class names all start with ctp- (control pause), so they can't clash with the host app's (Still Point's own .cp did)
  const css = readFileSync(new URL('../src/control-pause.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of css.matchAll(/\.([a-z][\w-]*)/g)) assert.ok(m[1] === 'ctp' || m[1].startsWith('ctp-') || m[1] === 'btn', 'own prefix: .' + m[1]);
  for (const m of body.matchAll(/class: '([^']+)'/g)) for (const c of m[1].split(' ')) assert.ok(c === 'ctp' || c.startsWith('ctp-') || c === 'btn' || c === 'primary' || c === 'ghost' || c === '', 'own prefix: ' + c);
  assert.ok(distHtml().includes(code.trim()), 'the page carries the file as it is');
  assert.ok(distHtml().includes(readFileSync(new URL('../src/control-pause.css', import.meta.url), 'utf8').trim()), 'and its styles');
});

test('screens: the 2-minute stop is marked as such even when the hold\'s clock reads a moment less (CodeRabbit, PR #2)', () => {
  const P = page(), got = [];
  let lag = 0;   // the hold's clock falls 20 ms behind the timer once the hold has started
  P.CP.mount(P.root, { now: () => P.nowMs() - lag, onResult: r => got.push(r) });
  P.button('Start').click(); lag = 20; P.wait(121);
  assert.match(P.text(), /120 s[\s\S]*Stopped at 2 minutes\./);
  P.wait(0.7); P.button('Yes, calm').click();
  assert.deepEqual([got[0].seconds, got[0].capped], [120, true]);
  // a tap just before 2 minutes is a tap: not marked
  const Q = page(), got2 = [];
  Q.CP.mount(Q.root, { onResult: r => got2.push(r) });
  Q.button('Start').click(); Q.wait(119.7); Q.holdButton().click(); Q.wait(0.7); Q.button('Yes, calm').click();
  assert.deepEqual([got2[0].seconds, got2[0].capped], [120, false]);
});

test('screens: only a fresh press answers; a double tap or a held key can\'t answer "calm" for you (CodeRabbit, PR #2)', () => {
  // a double tap: the second tap lands on the answer screen and finds the buttons asleep
  let { P, log } = run();
  P.button('Start').click(); P.wait(25); P.holdButton().click();
  const yes = () => P.button('Yes, calm');
  assert.equal(yes().disabled, true); assert.equal(yes().focused, false, 'no focus yet, so Enter has nothing to press');
  yes().click(); P.wait(0.3); yes().click();
  assert.equal(log.results.length, 0);
  P.wait(0.4);
  assert.equal(yes().disabled, false); assert.equal(yes().focused, true, 'awake, and "Yes, calm" has the focus');
  P.button('No, I needed a big breath').click();
  assert.deepEqual([log.results.length, log.results[0].calm], [1, false]);
  assert.equal(P.listeners(), 0, 'no listeners left behind');
  // a held Enter key: Stop on its first press, then repeats; the buttons stay asleep until it is let go, then the pause
  ({ P, log } = run());
  P.button('Start').click(); P.wait(30); P.key('keydown'); P.holdButton().click();
  P.wait(3); yes().click();
  assert.equal(yes().disabled, true); assert.equal(log.results.length, 0, 'still held after 3 s: nothing');
  P.key('keydown', 'ShiftLeft'); P.key('keyup', 'ShiftLeft'); P.wait(1);
  assert.equal(yes().disabled, true, 'another key let go while Enter is still held: still asleep');
  P.key('keyup'); P.wait(0.3); yes().click();
  assert.equal(log.results.length, 0, 'just let go: still asleep');
  P.wait(0.4); yes().click();
  assert.deepEqual([log.results.length, log.results[0].calm, log.results[0].seconds], [1, true, 30]);
  assert.equal(P.listeners(), 0);
  // interrupted or skipped: nothing left listening either
  ({ P, log } = run());
  P.button('Start').click(); P.wait(5); P.hide(); P.button('Skip today').click();
  assert.equal(P.listeners(), 0);
});

test('screens: a key let go outside the page (Ctrl+L, another window) can\'t keep the answers asleep (CodeRabbit, PR #2)', () => {
  const { P, log } = run();
  P.button('Start').click(); P.wait(20); P.key('keydown', 'ControlLeft'); P.holdButton().click();
  P.wait(2);
  assert.equal(P.button('Yes, calm').disabled, true, 'Ctrl still held as far as the page knows');
  P.blur();   // focus to the address bar: Ctrl's keyup goes there, not to the page
  P.wait(0.3); assert.equal(P.button('Yes, calm').disabled, true, 'the usual pause still applies');
  P.wait(0.4); assert.equal(P.button('Yes, calm').disabled, false);
  P.button('Yes, calm').click();
  assert.deepEqual([log.results.length, log.results[0].seconds], [1, 20]);
  assert.equal(P.listeners(), 0, 'the window listener goes too');
});

test('screens: Enter still held when the window loses the focus can\'t answer by repeating; a fresh press can (CodeRabbit, PR #2)', () => {
  const { P, log } = run();
  P.button('Start').click(); P.wait(20); P.key('keydown'); P.holdButton().click();
  P.wait(0.2); P.blur();               // Enter still held, the window loses the focus, then gets it back
  P.wait(0.7); assert.equal(P.button('Yes, calm').disabled, false, 'the answers wake (Enter may have been let go outside)');
  P.key('keydown', 'Enter', { repeat: true, act: true }); P.key('keydown', 'Enter', { repeat: true, act: true });
  assert.equal(log.results.length, 0, 'a held Enter\'s repeats record nothing');
  P.key('keyup'); P.key('keydown', 'Enter', { act: true });   // let go, pressed again: that's an answer
  assert.deepEqual([log.results.length, log.results[0].calm], [1, true]);
  assert.equal(P.listeners(), 0);
});

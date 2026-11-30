// Copyright (C) 2026 Anonaconda Code Lab · SPDX-License-Identifier: GPL-3.0-or-later
// Imported files and the CSV export: functions lifted from src/app.js (which needs a browser page) into a sandbox.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import vm from 'node:vm';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
// the source of one top-level declaration, from its first line to the closing brace at the start of a line
const lift = head => { const i = app.indexOf(head); assert.ok(i >= 0, head); const j = app.indexOf('\n}\n', i); return app.slice(i, j + 2); };
const line = head => { const i = app.indexOf(head); assert.ok(i >= 0, head); return app.slice(i, app.indexOf('\n', i)); };

/* a minimal zip: local headers, central directory and end record; sizes can be given falsely on purpose */
function zip(entries) {
  const locals = [], central = []; let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name), raw = Buffer.from(e.data), comp = e.stored ? raw : deflateRawSync(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(e.stored ? 0 : 8, 8);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(e.stored ? 0 : 8, 10);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(e.declared ?? raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, name, comp); central.push(ch, name); off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  const b = Buffer.concat([...locals, cd, end]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
const unzip = (() => {
  const ctx = vm.createContext({ Blob, DecompressionStream, TextDecoder, Uint8Array, DataView, Math, Error });
  vm.runInContext(`${line('const ZIP_ENTRY_MAX')}\n${lift('async function inflateCapped')}\n${lift('async function unzipTexts')}\nglobalThis.f = unzipTexts;`, ctx);
  return async buf => JSON.parse(JSON.stringify(await ctx.f(buf)));   // plain arrays from the sandbox, for deepEqual
})();

test('Elite HRV zip: readings are unpacked; zip bombs are skipped, and unpacking stops at 50 MB in total', async () => {
  const ok = await unzip(zip([{ name: 'export/2026-10-01 07-00-00.txt', data: '812,820,805\n' }, { name: 'stored.txt', data: '900\n', stored: true }]));
  assert.deepEqual(ok.map(x => [x.name, x.text]), [['2026-10-01 07-00-00.txt', '812,820,805\n'], ['stored.txt', '900\n']]);
  // an entry that unpacks to 25 MB but claims 1 KB: stopped while unpacking, the next entry still read
  const lying = await unzip(zip([{ name: 'bomb.txt', data: Buffer.alloc(25e6, 48), declared: 1000 }, { name: 'real.txt', data: '800\n' }]));
  assert.deepEqual(lying.map(x => x.name), ['real.txt']);
  // an entry that says it is too large is not unpacked at all
  assert.deepEqual((await unzip(zip([{ name: 'big.txt', data: 'x', declared: 30e6 }]))).length, 0);
  // three 19 MB entries: the first two (38 MB) are read, the third would pass 50 MB in total
  const many = await unzip(zip([1, 2, 3, 4].map(i => ({ name: `r${i}.txt`, data: Buffer.alloc(19e6, 48) }))));
  assert.deepEqual(many.map(x => x.name), ['r1.txt', 'r2.txt']);
});

test('CSV export: text that a spreadsheet would run as a formula is defused; numbers are untouched', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`const fin = v => typeof v === 'number' && isFinite(v), pad2 = v => String(v).padStart(2, '0');
    const POS = { lying: 'Lying', sitting: 'Sitting', standing: 'Standing' }, TAG_LABEL = {}, typeLabel = () => 'Morning reading';
    const S = { readings: [{ t: Date.UTC(2026, 9, 1, 7), pos: 'lying', len: 120, sleepAids: ['=HYPERLINK("http://x","y")', '@SUM(1)', 'melatonin'],
      m: { score: 70, ln: 3.9, rmssd: 50, sdnn: 60, hr: 55, br: 6, quality: 'good' }, o: { peakHr: 90, rise: 30, settle: -2.5, ratio3015: 1.2 } }],
      sessions: [{ t: Date.UTC(2026, 9, 2, 7), kind: 'breath', dur: 300, pace: 6, patternName: '+cmd|calc', m: { hr: 60, rmssd: 40, amp: 10 } }] };
    ${lift('function csvText')}\nglobalThis.out = csvText();`, ctx);
  const csv = ctx.out;
  assert.ok(csv.includes(`"'=HYPERLINK(""http://x"",""y""); @SUM(1); melatonin"`), 'formula in the sleep aids cell is prefixed');
  assert.ok(csv.includes(`,'+cmd|calc,`), 'formula in a pattern name is prefixed');
  assert.ok(csv.includes(',-2.5,'), 'a negative number stays a number');
  assert.ok(!/,'-?\d/.test(csv), 'no number is prefixed');
});

test('history import: position must be one of the app\'s own, not an inherited name like constructor', () => {
  const i = app.indexOf('function cleanReadingIn');
  assert.match(app.slice(i, i + 300), /Object\.prototype\.hasOwnProperty\.call\(POS, r\.pos\)/);
  const POS = { lying: 'Lying', sitting: 'Sitting', standing: 'Standing' }, own = p => Object.prototype.hasOwnProperty.call(POS, p);
  assert.ok(own('lying') && !own('constructor') && !own('__proto__') && !own('toString'));
});

/* ---------- the control pause in files (1.0.3) ---------- */
const cpCode = readFileSync(new URL('../src/control-pause.js', import.meta.url), 'utf8');
const coreCode = readFileSync(new URL('../src/core.js', import.meta.url), 'utf8').replace(/\{\{[A-Z_]+\}\}/g, 'x');

test('control pause in files: read back when well-formed; anything else, and files from before 1.0.3, import without it', () => {
  const ctx = vm.createContext({ Number, Math });
  vm.runInContext(`${cpCode}\nconst num = v => typeof v === 'number' && isFinite(v) ? v : null;\n${lift('function cleanCpIn')}\nglobalThis.f = cleanCpIn;`, ctx);
  const f = (c, r = { t: 1000, type: 'morning' }) => JSON.parse(JSON.stringify(ctx.f(c, r) ?? null));
  assert.deepEqual(f({ t: 900, s: 24, calm: true, capped: false }), { t: 900, s: 24, calm: true, capped: false });
  assert.deepEqual(f({ s: 31, calm: false }), { t: 1000, s: 31, calm: false, capped: false }, 'time from the reading; capped only when true');
  assert.deepEqual(f({ s: 120, calm: true, capped: true }), { t: 1000, s: 120, calm: true, capped: true });
  for (const bad of [undefined, null, 'x', {}, { s: '24', calm: true }, { s: 2, calm: true }, { s: 121, calm: true }, { s: 24.5, calm: true },
    { s: 24 }, { s: 24, calm: 'yes' }, { s: NaN, calm: true }])
    assert.equal(f(bad), null, JSON.stringify(bad));
  assert.equal(f({ s: 24, calm: true }, { t: 1, type: 'spot' }), null, 'never on a spot check');
  // cleanReadingIn uses it, so a reading without one (every file from before 1.0.3) simply has none
  const i = app.indexOf('function cleanReadingIn'); assert.match(app.slice(i, app.indexOf('\n}\n', i)), /const cp = cleanCpIn\(r\.cp, o\); if \(cp\) o\.cp = cp;/);
});

test('control pause in files: Save all and the single-reading file carry it; the spreadsheet has columns for it', () => {
  assert.match(app, /strap: r\.strap, src: r\.src, cp: r\.cp \}\)\), sessions: S\.sessions \};/, 'Save all');
  assert.match(app, /rr: r\.rr, cp: r\.cp \}, summary: \{[^}]*controlPause: r\.cp \}/, 'one reading');
  const ctx = vm.createContext({});
  vm.runInContext(`const fin = v => typeof v === 'number' && isFinite(v), pad2 = v => String(v).padStart(2, '0');
    const POS = { lying: 'Lying', sitting: 'Sitting', standing: 'Standing' }, TAG_LABEL = {}, typeLabel = () => 'Morning reading';
    const m = { score: 70, ln: 3.9, rmssd: 50, sdnn: 60, hr: 55, br: 6, quality: 'good' };
    const S = { readings: [{ t: Date.UTC(2026, 10, 1, 7), pos: 'lying', len: 120, m, cp: { t: 1, s: 24, calm: true } },
      { t: Date.UTC(2026, 10, 2, 7), pos: 'lying', len: 120, m, cp: { t: 2, s: 40, calm: false } },
      { t: Date.UTC(2026, 10, 3, 7), pos: 'lying', len: 120, m }],
      sessions: [{ t: Date.UTC(2026, 10, 1, 15), kind: 'cp', dur: 0, cp: { t: 3, s: 31, calm: true } },
        { t: Date.UTC(2026, 10, 2, 18), kind: 'breath', dur: 600, pace: 6, cpBefore: { t: 4, s: 20, calm: true }, cpAfter: { t: 5, s: 27, calm: false } }] };
    ${lift('function csvText')}\nglobalThis.out = csvText();`, ctx);
  const [head, ...rows] = ctx.out.trim().split('\n'), cols = head.split(','), at = (row, c) => row.split(',')[cols.indexOf(c)];
  assert.deepEqual(cols.slice(-4), ['control_pause_s', 'control_pause_calm', 'control_pause_after_s', 'control_pause_after_calm']);
  const cp = r => [at(r, 'kind'), at(r, 'control_pause_s'), at(r, 'control_pause_calm'), at(r, 'control_pause_after_s'), at(r, 'control_pause_after_calm')];
  assert.deepEqual(rows.map(cp), [
    ['reading', '24', 'yes', '', ''],
    ['control pause', '31', 'yes', '', ''],           // any time, on demand
    ['reading', '40', 'no (held too long)', '', ''],
    ['breathing', '20', 'yes', '27', 'no (held too long)'],   // before and after a breathing session
    ['reading', '', '', '', '']]);
});

test('control pause chart: one point per morning (the calm one), hollow when held too long, the usual line from the 7th', () => {
  const DAYMS = 86400000, now = Date.UTC(2026, 10, 28, 12);
  const ctx = vm.createContext({ Date, Math, Number, Intl });
  vm.runInContext(`${coreCode}\n${cpCode}
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const S = { readings: [], sessions: [] };
    ${line('const cpResults')}\n${line('const cpAnyTimeOf')}\n${lift('function lineChart')}\n${lift('function cpTrendHtml')}\nglobalThis.api = { S, cpTrendHtml };`, ctx);
  const { S, cpTrendHtml } = ctx.api;
  assert.equal(cpTrendHtml(now), '', 'nothing before the first one');
  const morning = (d, s, calm, h = 7) => ({ t: now - d * DAYMS - (12 - h) * 3600e3, type: 'morning', cp: { s, calm } });
  S.readings.push(morning(10, 20, true), morning(9, 50, false), morning(9, 22, true, 8), morning(8, 60, false), morning(7, 21, true), { t: now, type: 'spot', cp: { s: 99, calm: true } });
  let h = cpTrendHtml(now);
  assert.match(h, /Your usual value appears after 7 mornings \(3 so far\)/);
  assert.equal((h.match(/<circle class="pt/g) || []).length, 4, 'one point per morning; the spot check is never counted');
  assert.equal((h.match(/class="pt hollow"/g) || []).length, 1, 'the morning held too long, alone that day');
  assert.ok(!/<path class="avg"/.test(h), 'no usual line before 7 calm results');
  for (let d = 6; d >= 1; d--) S.readings.push(morning(d, 20 + d, true));
  h = cpTrendHtml(now);
  assert.match(h, /Usually about \d+ s · latest 21 s/);
  assert.match(h, /<path class="avg"/, 'the usual line');
  assert.match(h, /<span><i style="background:var\(--accent\);height:3px"><\/i>your usual<\/span>/);
});

test('control pause any time: faint marks on the chart, never counted in the usual value; read back from files', () => {
  const DAYMS = 86400000, now = Date.UTC(2026, 10, 28, 12);
  const ctx = vm.createContext({ Date, Math, Number, Intl });
  vm.runInContext(`${coreCode}\n${cpCode}
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const S = { readings: [], sessions: [] };
    ${line('const cpResults')}\n${line('const cpAnyTimeOf')}\n${lift('function lineChart')}\n${lift('function cpTrendHtml')}
    const num = v => fin(v) ? v : null, str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
    ${lift('function cleanCpIn')}\n${lift('function cleanSessionIn')}
    globalThis.api = { S, cpTrendHtml, cleanSessionIn };`, ctx);
  const { S, cpTrendHtml, cleanSessionIn } = ctx.api;
  // any-time pauses only: the chart appears, faint, with no usual value or line
  S.sessions.push({ t: now - 2 * DAYMS, kind: 'cp', cp: { t: now - 2 * DAYMS, s: 25, calm: true } },
    { t: now - DAYMS, kind: 'breath', cpBefore: { t: now - DAYMS, s: 20, calm: true }, cpAfter: { t: now - DAYMS + 700e3, s: 26, calm: true } },
    { t: now - 3 * DAYMS, kind: 'meditation' });
  let h = cpTrendHtml(now);
  assert.equal((h.match(/class="pt faint"/g) || []).length, 3, 'on demand, before and after');
  assert.equal((h.match(/<circle class="pt"|class="pt hollow"/g) || []).length, 0);
  assert.match(h, /Morning results appear here once you add a control pause after the morning reading/);
  assert.match(h, /any time \(not counted\)/);
  // seven calm mornings: the usual value comes from them alone, whatever the any-time ones were
  for (let d = 7; d >= 1; d--) S.readings.push({ t: now - d * DAYMS - 5 * 3600e3, type: 'morning', cp: { s: 20, calm: true } });
  S.sessions.push({ t: now - 4 * DAYMS, kind: 'cp', cp: { t: now - 4 * DAYMS, s: 90, calm: true } });
  h = cpTrendHtml(now);
  assert.match(h, /Usually about 20 s · latest 20 s \(\+0 s\)/, 'any-time results never move it');
  assert.equal((h.match(/class="pt faint"/g) || []).length, 4);
  // files: an any-time entry comes back only when well-formed; a session's pauses only as a pair from "before"
  const f = x => JSON.parse(JSON.stringify(cleanSessionIn(x) ?? null));
  assert.deepEqual(f({ id: 'c1', t: 100, kind: 'cp', cp: { t: 100, s: 30, calm: true } }), { id: 'c1', t: 100, kind: 'cp', dur: 0, cp: { t: 100, s: 30, calm: true, capped: false } });
  assert.equal(f({ t: 100, kind: 'cp', cp: { s: 2, calm: true } }), null);
  assert.equal(f({ t: 100, kind: 'cp' }), null);
  const b = f({ t: 100, kind: 'breath', pace: 6, cpBefore: { s: 20, calm: true }, cpAfter: { s: 26, calm: false } });
  assert.deepEqual([b.cpBefore.s, b.cpAfter.s, b.cpAfter.calm], [20, 26, false]);
  assert.ok(!('cpAfter' in f({ t: 100, kind: 'breath', pace: 6, cpAfter: { s: 26, calm: true } })), 'no "after" without a "before"');
  assert.ok(!('cpBefore' in f({ t: 100, kind: 'breath', pace: 6 })), 'sessions from before 1.0.3 import as they were');
});

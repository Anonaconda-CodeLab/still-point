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

// Node 18's DecompressionStream lacks 'deflate-raw' (browsers and Node 20+ have it): there the test is skipped
const rawOk = (() => { try { new DecompressionStream('deflate-raw'); return true; } catch (e) { return false; } })();
test('Elite HRV zip: readings are unpacked; zip bombs are skipped, and unpacking stops at 50 MB in total', { skip: !rawOk && 'no deflate-raw in this Node' }, async () => {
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

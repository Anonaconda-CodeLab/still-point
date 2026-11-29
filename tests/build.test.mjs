// Copyright (C) 2026 Anonaconda Code Lab · SPDX-License-Identifier: GPL-3.0-or-later
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distHtml } from './helpers.mjs';

test('built page is self-contained and locked down', () => {
  const h = distHtml();
  assert.match(h, /Content-Security-Policy" content="default-src 'none';[^"]*connect-src 'none'/);
  assert.ok(!/\bsrc\s*=\s*["']https?:|<link\b(?![^>]*rel="canonical")[^>]*href\s*=\s*["']https?:|url\(\s*["']?https?:/i.test(h), 'no remote resources');
  for (const m of h.matchAll(/<a\b[^>]*href="https?:[^"]*"[^>]*>/g)) assert.match(m[0], /rel="noopener noreferrer"/, 'external links are isolated');
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|sendBeacon/.test(h), 'no network APIs');
  assert.ok(!/\{\{[A-Z_]+\}\}/.test(h), 'all placeholders filled');
  assert.ok(h.includes('<title>Still Point</title>'));
});

test('manual is built in and the pace buttons cover 3 to 7 in half steps', () => {
  const h = distHtml();
  assert.ok(h.includes('<h2>The standing test</h2>') && h.includes('<h2>Breathe</h2>'));
  assert.ok(h.includes('const PACES = [3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7]'));
});

test('web app, Android package and Android build all carry the same version', async () => {
  const { readFileSync } = await import('node:fs');
  const r = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const v = JSON.parse(r('package.json')).version, [a, b, c] = v.split('.').map(Number);
  assert.equal(JSON.parse(r('mobile/package.json')).version, v, 'mobile/package.json');
  const g = r('mobile/android/app/build.gradle');
  assert.match(g, new RegExp(`versionName "${v.replace(/\./g, '\\.')}"`), 'versionName');
  assert.match(g, new RegExp(`versionCode ${a * 10000 + b * 100 + c}\\b`), 'versionCode');
  assert.ok(new RegExp(`^## ${v.replace(/\./g, '\\.')}$`, 'm').test(r('CHANGELOG.md')), 'CHANGELOG has an entry for ' + v);
});

test('Android download page and About: version, certificate, source and contact', async () => {
  const { readFileSync } = await import('node:fs');
  const r = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const v = JSON.parse(r('package.json')).version, page = r('dist/android.html'), h = distHtml();
  assert.ok(!/\{\{[A-Z_]+\}\}/.test(page), 'all placeholders filled');
  assert.ok(page.includes(`StillPoint-${v}.apk`) && page.includes("var latest = '" + v + "'"));
  assert.match(page, /([0-9A-F]{2}:){31}[0-9A-F]{2}/, 'certificate fingerprint');
  assert.ok(page.includes('https://github.com/Anonaconda-CodeLab/still-point/releases/latest'));
  assert.ok(h.includes(`android.html?v=${v}`) && h.includes('mailto:hello@anonacondacodelab.com') && h.includes('github.com/Anonaconda-CodeLab/still-point'));
});

test('web version points to the Android app; the Android app hides those links', async () => {
  const { readFileSync } = await import('node:fs');
  const h = distHtml(), css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const home = h.slice(h.indexOf('id="scrToday"'), h.indexOf('</section>', h.indexOf('id="scrToday"')));
  assert.ok(home.includes('<p class="android-link web-only"><a href="/android.html">Also available as an Android app →</a></p>'), 'home-screen link');
  assert.ok(home.indexOf('class="thanks"') < home.indexOf('android-link'), 'under the thank-you line');
  assert.match(h, /Source code<\/a><a class="btn web-only" href="\/android\.html">Android app<\/a>/, 'About: next to Source code');
  assert.match(css, /\.native \.web-only\{display:none\}/, 'hidden in the Android app');
  assert.match(css, /html:not\(\.native\) \.native-only\{display:none\}/, 'Android-only buttons hidden on the web, whatever their own display');
  for (const m of h.matchAll(/<a\b[^>]*android\.html[^>]*>/g)) assert.ok(!/target=/.test(m[0]), 'same tab');
});

test('donation: new thank-you line, and a gentle card at 20, 50 and 100 uses', () => {
  const h = distHtml(), line = 'No ads, no tracking. If you find this app useful, please consider';
  const home = h.slice(h.indexOf('id="scrToday"'), h.indexOf('</section>', h.indexOf('id="scrToday"')));
  assert.ok(home.includes(`<p class="thanks">${line} <a href="https://ko-fi.com/anonacondacodelab" rel="noopener noreferrer">making a small donation</a> to help fund development. Thank you!</p>`));
  assert.ok(!h.includes("It's made by one person"), 'old line gone');
  assert.match(home, /<div id="donateCard" class="card donate" hidden>/, 'card on the home screen, hidden until a milestone');
  assert.ok(home.includes(`${line} making a small donation to help fund development. Thank you!`));
  assert.ok(h.includes("const SUP_KEY = 'stillpoint.support', DONATE_AT = [20, 50, 100];"));
  // a use: a saved reading, or a breathing session completed (a minute or more)
  assert.match(h, /S\.pending = null; countUse\(\);/);
  assert.match(h, /if \(complete && el >= 60\) countUse\(\);/);
});

test('results: the nervous-system section is built in, and says what HRV can and cannot show', () => {
  const h = distHtml();
  assert.ok(h.includes('function nervousHtml(r, b)') && h.includes('${nervousHtml(r, b)}'), 'on the reading result');
  assert.ok(h.includes('Rest and recover<small>parasympathetic</small>') && h.includes('Fight or flight<small>sympathetic</small>'));
  assert.ok(h.includes('No measure from heartbeats shows the fight-or-flight side reliably'), 'honest about the sympathetic side');
  assert.ok(h.includes('<h3>Your nervous system</h3>'), 'manual section');
});

test('licences: every bundled font and Android component with its full licence, on the Licences screen and in licences.txt', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const file = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const norm = t => t.replace(/\r\n/g, '\n').trim();
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const h = distHtml(), web = file('dist/licences.txt'), and = file('dist/licences-android.txt');
  // web: the two typefaces, with their full OFL texts
  for (const f of ['src/fonts/OFL-InstrumentSans.txt', 'src/fonts/OFL-IBMPlexMono.txt']) assert.ok(web.includes(norm(file(f))), f);
  for (const s of ['Instrument Sans typeface', 'IBM Plex Mono typeface', 'SIL OPEN FONT LICENSE']) assert.ok(web.includes(s), s);
  // Android only: Capacitor, the Bluetooth plugin, Cordova (with its NOTICE), AndroidX, Kotlin; the Apache text once
  for (const s of ['Copyright (c) 2017-present Drifty Co.', 'Copyright (c) 2021 Capacitor plugin for Bluetooth Low Energy', 'Capacitor 8.5.3',
    'bluetooth-le', 'Apache Cordova Android framework 14.0.1', 'AndroidX libraries', 'Kotlin standard library', 'Copyright 2015-2020 The Apache Software Foundation'])
    assert.ok(and.includes(s), s);
  assert.equal((and.match(/TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION/g) || []).length, 1, 'the Apache text once, its components listed together');
  for (const f of ['src/vendor/LICENSE-capacitor.txt', 'src/vendor/LICENSE-bluetooth-le.txt', 'src/vendor/LICENSE-apache-2.0.txt', 'src/vendor/NOTICE-cordova.txt'])
    assert.ok(and.includes(norm(file(f))), 'full text in licences-android.txt: ' + f);
  // NOTICE.md carries every full text too (house rule), each matching its source file
  for (const f of ['src/fonts/OFL-InstrumentSans.txt', 'src/fonts/OFL-IBMPlexMono.txt', 'src/vendor/LICENSE-capacitor.txt', 'src/vendor/LICENSE-bluetooth-le.txt', 'src/vendor/LICENSE-apache-2.0.txt', 'src/vendor/NOTICE-cordova.txt'])
    assert.ok(file('NOTICE.md').includes('```text\n' + norm(file(f)) + '\n```'), 'full text in NOTICE.md: ' + f);
  for (const s of ['Drifty', 'Capacitor', 'AndroidX', 'Kotlin', 'Cordova']) assert.ok(!web.includes(s), `${s} is not in the web licences`);
  // every licence file in the source is used, and every font and vendored file has one (a new one fails here until listed)
  const used = [...file('build.mjs').matchAll(/'((?:fonts|vendor)\/[^']+)'/g)].map(m => m[1]);
  for (const f of readdirSync(new URL('../src/vendor', import.meta.url))) assert.ok(used.includes('vendor/' + f), 'listed: vendor/' + f);
  for (const f of readdirSync(new URL('../src/fonts', import.meta.url))) {
    if (f.endsWith('.txt')) { assert.ok(used.includes('fonts/' + f), 'listed: fonts/' + f); continue; }
    const fam = f.startsWith('InstrumentSans') ? 'InstrumentSans' : f.startsWith('IBMPlexMono') ? 'IBMPlexMono' : null;
    assert.ok(fam && used.includes(`fonts/OFL-${fam}.txt`), 'font with a licence: ' + f);
  }
  // the versions named match what the APK is built with
  const pkg = JSON.parse(file('mobile/package.json'));
  assert.equal(pkg.dependencies['@capacitor/android'], '8.5.3'); assert.equal(pkg.dependencies['@capacitor-community/bluetooth-le'], '8.3.0');
  assert.match(file('mobile/android/variables.gradle'), /cordovaAndroidVersion = '14\.0\.1'/);
  // the screen: reached from Settings > About, a list first, every text in full, the Android part in the app only
  assert.match(h, /<button id="btnLicences" class="btn">Licences<\/button>/);
  const scr = h.slice(h.indexOf('<section id="scrLicences"'), h.indexOf('<section id="scrHelp"'));
  assert.ok(scr.indexOf('id="licTop"') < scr.indexOf('<section class="lic" id="lic-1"'), 'the list comes before the texts');
  for (const f of ['fonts/OFL-InstrumentSans.txt', 'fonts/OFL-IBMPlexMono.txt', 'vendor/LICENSE-capacitor.txt', 'vendor/LICENSE-bluetooth-le.txt', 'vendor/LICENSE-apache-2.0.txt', 'vendor/NOTICE-cordova.txt'])
    assert.ok(scr.includes(`<pre class="licences" translate="no">${esc(norm(file('src/' + f)))}</pre>`), 'on the screen: ' + f);
  assert.match(scr, /<div class="native-only"><h2 class="licences-head">In the Android app<\/h2><section class="lic" id="lic-a1"/);
  for (const id of new Set([...scr.matchAll(/data-lic="(lic-a?\d+)"/g)].map(m => m[1]))) assert.match(scr, new RegExp(`<section class="lic" id="${id}" tabindex="-1">`), id);
  assert.equal((scr.match(/<section class="lic" id=/g) || []).length, (scr.match(/↑ Back to the list/g) || []).length);
  assert.match(h, /html:not\(\.native\) \.native-only\{display:none\}/);
  assert.ok(h.includes("scrLicences: '#btnLicencesBack' }[scr]"), 'Android Back leaves the Licences screen');
  assert.match(file('NOTICE.md'), /Licences\*\* screen/);
  // *.txt is ignored (recordings are never committed), so the licence files need their own exceptions, or they would
  // silently stay out of the repository, the Cloudflare site and the APK
  const { execFileSync } = await import('node:child_process');
  const lic = ['dist/licences.txt', 'dist/licences-android.txt', ...readdirSync(new URL('../src/vendor', import.meta.url)).map(f => 'src/vendor/' + f),
    ...readdirSync(new URL('../src/fonts', import.meta.url)).filter(f => f.endsWith('.txt')).map(f => 'src/fonts/' + f)];
  let ignored = '';
  // --no-index: ignore rules are applied to tracked files too (by default git skips them)
  try { ignored = execFileSync('git', ['check-ignore', '--no-index', ...lic], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }); } catch (e) { if (e.status !== 1) throw e; ignored = e.stdout || ''; }
  assert.equal(ignored.trim(), '', 'licence files are not ignored by git');
});

test('control pause: off by default; offered only after a finished morning reading, never during it or after a spot check', () => {
  const h = distHtml();
  assert.ok(h.includes("training: true, cp: false, cpAck: false };"), 'off by default, safety note not yet confirmed');
  assert.ok(h.includes('<label class="switch"><input type="checkbox" id="optCP"><span class="track"><span class="knob"></span></span><span>Add a control pause after the morning reading'));
  assert.ok(!/id="optCP" checked/.test(h));
  // only from finishReading, after the reading is computed and checked, and only when switched on and not a spot check
  const fin = h.slice(h.indexOf('async function finishReading()'), h.indexOf('\n}\n', h.indexOf('async function finishReading()')));
  assert.match(fin, /endActivity\(\);[\s\S]*computeReading\([\s\S]*if \(r\.m\.beats < 30[\s\S]*S\.pending = r;[\s\S]*if \(getSettings\(\)\.cp === true && r\.type !== 'spot'\) \{ startControlPause\(r\); return; \}/);
  assert.equal((h.match(/startControlPause\(/g) || []).length, 2, 'defined once, called once (from finishReading)');
  const tick = h.slice(h.indexOf('function tickReading()'), h.indexOf('\n}\n', h.indexOf('function tickReading()')));
  assert.ok(!/ControlPause|startControlPause/.test(tick), 'never during the reading');
  // after a standing test the person sits down first; the safety note until confirmed once
  assert.ok(h.includes("seated: r.standAt != null, ack: getSettings().cpAck === true,"));
  assert.ok(h.includes("onAck: () => patchSettings({ cpAck: true }),"));
  // the result is saved with the reading; Skip today goes to the result without one; Android Back = Skip today
  assert.ok(h.includes("r.cp = { t: x.startedAt, s: x.seconds, calm: x.calm, capped: x.capped }; openResult(r.id);"));
  assert.ok(h.includes("onCancel: () => { S.cp = null; openResult(r.id); }"));
  assert.ok(h.includes("if (scr === 'scrCP') { S.cp && S.cp.cancel(); return true; }"));
  assert.ok(h.indexOf('<section id="scrCP"') > h.indexOf('<section id="scrReading"') && h.indexOf('<section id="scrCP"') < h.indexOf('<section id="scrResult"'));
});

test('control pause: on the result and in Trends; BOLT only in the manual; the safety note readable there too', () => {
  const h = distHtml();
  assert.ok(h.includes('${nervousHtml(r, b)}\n    ${cpHtml(r)}'), 'on the morning result');
  assert.ok(h.includes("A training guide used by breathing teachers (Oxygen Advantage’s bands, with 40 s as their advanced target), not a health measure."));
  assert.ok(h.includes('html += cpTrendHtml(now);'), 'beside HRV and resting heart rate');
  // "BOLT": in the manual only (help text), never on the app's own screens
  const manual = h.slice(h.indexOf('<article class="manual">'), h.indexOf('</article>'));
  const elsewhere = h.replace(manual, '').replace(/<script>[\s\S]*<\/script>/, s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''));
  assert.ok(!/BOLT/.test(elsewhere), 'no BOLT outside the manual');
  assert.match(manual, /also known as the <b>BOLT score<\/b>|also known as the BOLT score/);
  for (const s of ['pregnant', 'heart condition', 'epilepsy', 'high blood pressure', 'not a medical test', 'Not as long as you can hold', 'not a health measure'])
    assert.ok(manual.includes(s), 'manual: ' + s);
});

#!/usr/bin/env node
// Copyright (C) 2026 Anonaconda Code Lab · SPDX-License-Identifier: GPL-3.0-or-later
// Builds dist/index.html: a single self-contained page (fonts, styles and scripts inlined)
// with a strict Content Security Policy that blocks every network request.
//   node build.mjs              -> dist/index.html
//   node build.mjs --fragment   -> dist/fragment.html (page body only, for embedding/preview hosts)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
// ---- project settings (edit these) ----
const PROJECT = {
  name: 'Still Point',     // working name: change here and everything follows
  filePrefix: 'StillPoint',
  appUrl: 'https://stillpoint.anonacondacodelab.com', // the public address of the app (used in help texts)
  repoUrl: 'https://github.com/Anonaconda-CodeLab/still-point',   // shown in Settings > About and on the Android page
  contact: 'hello@anonacondacodelab.com',   // support address shown in Settings > About and the manual; leave empty to hide
  // SHA-256 of the Android signing certificate (the studio key shared by all apps), published so people can check an APK
  certSha256: '4D:6C:EA:58:94:C0:D7:D8:E9:AB:74:BC:3A:1E:9C:A5:47:BD:40:A2:02:B6:70:99:AF:66:5B:29:7F:7A:8F:47',
  kofi: 'anonacondacodelab' // your Ko-fi username; leave empty to hide the support link
};
const APP = { APP_NAME: PROJECT.name, FILE_PREFIX: PROJECT.filePrefix, VERSION: pkg.version };
const appUrl = /^https:\/\/[\w.-]+\/?$/.test(PROJECT.appUrl) ? PROJECT.appUrl.replace(/\/$/, '') : '';
APP.APP_URL = appUrl || 'its https web address';
APP.APP_HOST = appUrl ? appUrl.replace('https://', '') : 'the https address';
const safeUrl = u => /^https:\/\/[\w.-]+(\/[\w./%-]*)?$/.test(u) ? u : '';
const contact = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(PROJECT.contact) ? PROJECT.contact : '';
// the commit an APK was built from: the Android workflow sets APP_BUILD_ID; the committed web page shows the version only
const BUILD = /^[0-9a-f]{40}$/.test(process.env.APP_BUILD_ID || '') ? process.env.APP_BUILD_ID.slice(0, 7) : '';
const repo = safeUrl(PROJECT.repoUrl), kofi = /^[A-Za-z0-9_]{1,60}$/.test(PROJECT.kofi) ? 'https://ko-fi.com/' + PROJECT.kofi : '';
const about = `<div class="card" id="aboutCard">
      <div><div class="dev-name">About ${APP.APP_NAME}</div><div class="dev-meta">Version ${APP.VERSION}${BUILD ? ` · build ${BUILD}` : ''} · free and open source (GNU GPL v3) · runs entirely on this device</div></div>
      <p class="dev-meta" style="margin:0">© 2026 Anonaconda Code Lab. You may use, share and modify this app under the GNU General Public License v3 or later; it comes with no warranty. Independent software, not affiliated with Polar Electro or any strap maker. Not a medical device.</p>
      ${contact ? `<p class="dev-meta" style="margin:0">Questions or problems: <a href="mailto:${contact}">${contact}</a>. A description or a screenshot is usually enough; please don't send exported files unless you are happy to share them, because they contain your health data.</p>` : ''}
      <div class="acts-row"><button id="btnHelp2" class="btn">User manual</button><button id="btnLicences" class="btn">Licences</button>${appUrl ? `<a class="btn native-only" href="${appUrl}/android.html?v=${APP.VERSION}" rel="noopener noreferrer">Check for updates</a>` : ''}${repo ? `<a class="btn" href="${repo}" rel="noopener noreferrer">Source code</a>` : ''}<a class="btn web-only" href="/android.html">Android app</a>${kofi ? `<a class="btn coffee" href="${kofi}" rel="noopener noreferrer">☕ Support on Ko-fi</a>` : ''}</div>
    </div>`;

// gentle donation card on the home screen, shown at a few usage milestones only (see app.js); same as the studio's other apps
const donate = kofi ? `<div id="donateCard" class="card donate" hidden>
      <p><b>Enjoying ${APP.APP_NAME}?</b><br><span class="dev-meta">You've made <span id="donateN">20</span> readings and breathing sessions. No ads, no tracking. If you find this app useful, please consider making a small donation to help fund development. Thank you!</span></p>
      <div class="acts"><a id="btnDonate" class="btn coffee" href="${kofi}" rel="noopener noreferrer">☕ Support on Ko-fi</a><button id="btnDonateLater" class="btn">Not now</button></div>
    </div>` : '';
const thanks = kofi ? `<p class="thanks">No ads, no tracking. If you find this app useful, please consider <a href="${kofi}" rel="noopener noreferrer">making a small donation</a> to help fund development. Thank you!</p>` : '';
// web version only (hidden in the Android app): a quiet pointer to the Android download page
const androidLink = `<p class="android-link web-only"><a href="/android.html">Also available as an Android app →</a></p>`;

const src = f => readFileSync(join(root, 'src', f), 'utf8');
const escHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The licence texts of everything built in: shown on the Licences screen (Settings > About) and written to
// licences.txt next to the page, which also goes into the APK. Identical texts (the Apache licence) are given once,
// with every component under them. The studio pattern, as in Flatbed 1.0.3 (this code from Lead One 1.8.5,
// whose components are the same as Still Point's).
const APACHE = 'Apache License 2.0', MIT = 'MIT', OFL = 'SIL Open Font License 1.1';
const LICENCES = [
  ['Instrument Sans typeface', 'fonts/OFL-InstrumentSans.txt', OFL], ['IBM Plex Mono typeface', 'fonts/OFL-IBMPlexMono.txt', OFL]
];
// only in the Android app (web users don't get this code): shown on the Licences screen in the app only, and written
// to licences-android.txt next to the page (which, like everything in dist/, goes into the APK)
const LICENCES_ANDROID = [
  ['Capacitor 8.5.3 (@capacitor/android and @capacitor/core)', 'vendor/LICENSE-capacitor.txt', MIT],
  ['Capacitor Bluetooth Low Energy plugin 8.3.0 (@capacitor-community/bluetooth-le)', 'vendor/LICENSE-bluetooth-le.txt', MIT],
  ['Apache Cordova Android framework 14.0.1 (in Capacitor)', 'vendor/LICENSE-apache-2.0.txt', APACHE],
  ['AndroidX libraries (appcompat, core, core-ktx, core-splashscreen, activity, fragment, coordinatorlayout, webkit, and the libraries they use)', 'vendor/LICENSE-apache-2.0.txt', APACHE],
  ['Kotlin standard library (used by AndroidX and the Bluetooth plugin)', 'vendor/LICENSE-apache-2.0.txt', APACHE],
  ['Apache Cordova: its NOTICE file', 'vendor/NOTICE-cordova.txt', 'Apache License 2.0 notice']
];
const rule = '='.repeat(78);
function licenceGroups(list, prefix) {
  const groups = [];
  for (const [name, f, licence] of list) {
    const text = src(f).replace(/\r\n/g, '\n').trim();
    let g = groups.find(x => x.text === text);
    if (!g) groups.push(g = { id: `${prefix}${groups.length + 1}`, names: [], text, items: [] });
    g.names.push(name); g.items.push([name, licence]);
  }
  return groups;
}
const licenceText = (list, intro) => intro + licenceGroups(list, 'x').map(g => `${rule}\n${g.names.join('\n')}\n${rule}\n\n${g.text}\n`).join('\n');
// the Licences screen: a short list first (each component and its licence, tapping one jumps to its text), then the
// texts, each followed by a way back to the list; the Android app's own components only in the app (native-only)
function licencesHtml() {
  const web = licenceGroups(LICENCES, 'lic-'), and = licenceGroups(LICENCES_ANDROID, 'lic-a');
  const list = groups => '<ul class="lic-list">' + groups.flatMap(g => g.items.map(([n, l]) =>
    `<li><a href="#${g.id}" data-lic="${g.id}">${escHtml(n)}</a><span>${escHtml(l)}</span></li>`)).join('') + '</ul>';
  const texts = groups => groups.map(g => `<section class="lic" id="${g.id}" tabindex="-1"><h3>${g.names.map(escHtml).join('<br>')}</h3>` +
    `<pre class="licences" translate="no">${escHtml(g.text)}</pre><a class="lic-top" href="#licTop" data-lic="licTop">↑ Back to the list</a></section>`).join('');
  return `<div id="licTop" class="lic-toc" tabindex="-1"><p>${APP.APP_NAME} ${APP.VERSION} itself: GNU General Public License v3 or later. Built into it:</p>${list(web)}` +
    `<div class="native-only"><p>Added by the Android app:</p>${list(and)}</div></div>` +
    texts(web) + `<div class="native-only"><h2 class="licences-head">In the Android app</h2>${texts(and)}</div>`;
}
const licencesTxt = licenceText(LICENCES, `${APP.APP_NAME} ${APP.VERSION}: licences of the components built into the app.\n${APP.APP_NAME} itself: GNU General Public License v3 or later (the LICENSE file in the source code).\n\n`);
const licencesAndroidTxt = licenceText(LICENCES_ANDROID, `${APP.APP_NAME} ${APP.VERSION}, Android app: licences of the components it adds to the web app (those are in licences.txt).\n\n`);


// minimal Markdown renderer for docs/MANUAL.md (headings, paragraphs, lists, '> ' callouts, bold, italics, code, https links)
function md(text) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const inline = s => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\w)/g, '$1<i>$2</i>')
    .replace(/(?<!["\/])\bhttps:\/\/[\w.\/-]+[\w\/]/g, u => `<a href="${u}" rel="noopener noreferrer">${u.replace('https://', '')}</a>`);
  const out = []; let para = [], list = null, quote = null;
  const flushP = () => { if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`); para = []; };
  const flushL = () => { if (list) out.push(`<${list.t}>${list.items.map(i => `<li>${inline(i.text)}${i.sub.length ? `<ul>${i.sub.map(x => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</${list.t}>`); list = null; };
  const flushQ = () => { if (quote) out.push(`<div class="callout">${md(quote.join('\n'))}</div>`); quote = null; };
  for (const line of text.split('\n')) {
    if (/^>( |$)/.test(line)) { flushP(); flushL(); (quote = quote || []).push(line.replace(/^> ?/, '')); continue; }
    flushQ();
    const h = line.match(/^(#{1,3}) (.*)/), li = line.match(/^(-|\d+\.) (.*)/), sub = line.match(/^ {2,3}- (.*)/), cont = /^ {2,}\S/.test(line);
    if (/^-{3,}$/.test(line)) { flushP(); flushL(); out.push('<hr>'); }
    else if (h) { flushP(); flushL(); const n = h[1].length; if (n > 1) out.push(`<h${n}>${inline(h[2])}</h${n}>`); }
    else if (li) { flushP(); const t = li[1] === '-' ? 'ul' : 'ol'; if (!list || list.t !== t) { flushL(); list = { t, items: [] }; } list.items.push({ text: li[2], sub: [] }); }
    else if (sub && list) list.items[list.items.length - 1].sub.push(sub[1]);
    else if (cont && list) { const it = list.items[list.items.length - 1]; if (it.sub.length && /^ {4,}\S/.test(line)) it.sub[it.sub.length - 1] += ' ' + line.trim(); else it.text += ' ' + line.trim(); }
    else if (!line.trim()) { flushP(); flushL(); }
    else { flushL(); para.push(line.trim()); }
  }
  flushP(); flushL(); flushQ(); return out.join('\n');
}
const manual = md(readFileSync(join(root, 'docs', 'MANUAL.md'), 'utf8'));
const b64 = f => readFileSync(join(root, 'src', 'fonts', f)).toString('base64');
const fill = s => s.replace(/\{\{(APP_NAME|FILE_PREFIX|VERSION|APP_URL|APP_HOST)\}\}/g, (_, k) => APP[k]).replace('{{ABOUT}}', about).replace('{{DONATE}}', donate).replace('{{THANKS}}', thanks).replace('{{ANDROID}}', androidLink).replace('{{MANUAL}}', () => manual).replace('{{LICENCES}}', () => licencesHtml());

const fonts = `@font-face{font-family:"Instrument Sans";font-style:normal;font-display:swap;font-weight:400 700;font-stretch:75% 100%;src:url(data:font/woff2;base64,${b64('InstrumentSans-latin-variable.woff2')}) format("woff2-variations")}
@font-face{font-family:"IBM Plex Mono";font-style:normal;font-display:swap;font-weight:400;src:url(data:font/woff2;base64,${b64('IBMPlexMono-latin-400.woff2')}) format("woff2")}
@font-face{font-family:"IBM Plex Mono";font-style:normal;font-display:swap;font-weight:500;src:url(data:font/woff2;base64,${b64('IBMPlexMono-latin-500.woff2')}) format("woff2")}`;

const css = `<style>${fonts}\n${src('style.css')}\n${src('control-pause.css')}</style>`;
const js = `<script>\n${src('control-pause.js')}\n${fill(src('core.js'))}\n${fill(src('native.js'))}\n${fill(src('app.js'))}\n${src('line.js')}\n</script>`;
const body = fill(src('body.html'));
const title = `<title>${APP.APP_NAME}</title>`;

const CSP = ["default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'font-src data:', "img-src 'self' data: blob:",
  "connect-src 'none'", "media-src 'none'", "object-src 'none'", "frame-src 'none'", "worker-src 'self'", "manifest-src 'self'",
  "base-uri 'none'", "form-action 'none'"].join('; ');

const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#2b6f68" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0e1416" media="(prefers-color-scheme: dark)">
<meta name="description" content="${APP.APP_NAME}: a free, private morning HRV reading, standing test and calm breathing guide for the Polar H10 or any standard chest strap. No account; runs entirely in your browser.">
${appUrl ? `<link rel="canonical" href="${appUrl}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Anonaconda Code Lab">
<meta property="og:title" content="${APP.APP_NAME}: free HRV and breathing app for the Polar H10 and other chest straps">
<meta property="og:description" content="A calm morning HRV reading, standing test and breathing guide. Compared with your own baseline. No account; your data stays on your phone.">
<meta property="og:url" content="${appUrl}/">
<meta property="og:image" content="https://anonacondacodelab.com/social/og-still-point.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">` : ''}
${title}
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon-192.png" type="image/png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<style>html{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}[hidden]{display:none!important}</style>
${css}
</head><body>
${body}
${js}
</body></html>
`;

mkdirSync(join(root, 'dist'), { recursive: true });
const fragment = process.argv.includes('--fragment');
const out = fragment ? `${title}\n<meta name="claude:viewport-fit-sides" content="cover">\n${css}\n${body}\n${js}\n` : page;
const file = join(root, 'dist', fragment ? 'fragment.html' : 'index.html');
writeFileSync(file, out);

/* installable app: manifest, offline service worker and icons, next to index.html */
if (!fragment) {
  // the licence texts beside the page (and so inside the APK): licences.txt for everyone, licences-android.txt for the app
  writeFileSync(join(root, 'dist', 'licences.txt'), licencesTxt);
  writeFileSync(join(root, 'dist', 'licences-android.txt'), licencesAndroidTxt);
  const icons = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];
  for (const f of icons) copyFileSync(join(root, 'src', 'icons', f), join(root, 'dist', f));
  /* search engines: the app is one page; its full description lives on the studio site */
  if (appUrl) {
    writeFileSync(join(root, 'dist', 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${appUrl}/sitemap.xml\n`);
    writeFileSync(join(root, 'dist', 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${appUrl}/</loc></url>\n  <url><loc>${appUrl}/android.html</loc></url>\n</urlset>\n`);
  }
  // the Android download page (also the target of the app's Check for updates button: android.html?v=<installed version>)
  writeFileSync(join(root, 'dist', 'android.html'), src('android.html').replace(/\{\{(VERSION|REPO|CERT|CONTACT_LINE|APP_NAME|APP_URL|FILE_PREFIX)\}\}/g, (_, k) =>
    ({ VERSION: APP.VERSION, REPO: repo, CERT: PROJECT.certSha256, APP_NAME: APP.APP_NAME, APP_URL: appUrl || '', FILE_PREFIX: APP.FILE_PREFIX,
       CONTACT_LINE: contact ? ` · Questions or problems: <a href="mailto:${contact}">${contact}</a>` : '' })[k]));
  // HTTP headers for Cloudflare Pages, which publishes dist/ as it is (see README)
  writeFileSync(join(root, 'dist', '_headers'), `# HTTP headers for Cloudflare Pages (generated by build.mjs). The pages keep their own Content Security Policy;
# the header adds what a <meta> tag can't (no framing by other sites) and a second block on connections.
/*
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000

/
  Content-Security-Policy: connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'

/index.html
  Content-Security-Policy: connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'

/android
  Content-Security-Policy: connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'

/android.html
  Content-Security-Policy: connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'

# the offline helper fetches newer copies of the app's own files, and nothing else
/sw.js
  Content-Security-Policy: default-src 'none'; connect-src 'self'
  Cache-Control: no-cache

# the project's own *.pages.dev address is a duplicate of the real one: keep it out of search engines
https://:project.pages.dev/*
  X-Robots-Tag: noindex
`);
  writeFileSync(join(root, 'dist', 'manifest.webmanifest'), JSON.stringify({
    name: APP.APP_NAME, short_name: APP.APP_NAME, description: 'Morning HRV, standing test and calm breathing with a Polar H10 or other chest strap. Everything stays on your device.',
    start_url: './', scope: './', display: 'standalone', orientation: 'portrait', background_color: '#0e1416', theme_color: '#2b6f68',
    icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
  }, null, 2));
  /* network first for the page so updates arrive straight away; the cached copy is used offline */
  writeFileSync(join(root, 'dist', 'sw.js'), `/* ${APP.APP_NAME} ${APP.VERSION} offline support. GPL-3.0-or-later */
const CACHE = 'stillpoint-${APP.VERSION}';
const FILES = ['./', './index.html', './manifest.webmanifest', ${icons.map(f => `'./${f}'`).join(', ')}];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.mode === 'navigate') { e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(CACHE).then(x => x.put('./index.html', c)); return res; }).catch(() => caches.match('./index.html'))); return; }
  e.respondWith(caches.match(r).then(m => m || fetch(r)));
});
`);
}

// sanity checks: script parses, no remote resources
new Function(js.slice(8, -9));
const stripped = out.replace(/<code>[^<]*<\/code>/g, '');
// anything the page would load by itself (scripts, styles, images, frames) must be local; plain <a href> links are allowed
const remote = stripped.match(/\bsrc\s*=\s*["']https?:|<link\b(?![^>]*rel="canonical")[^>]*href\s*=\s*["']https?:|url\(\s*["']?https?:/gi);
if (remote) { console.error('Remote resource reference found:', remote); process.exit(1); }
console.log(`${APP.APP_NAME} ${APP.VERSION} -> ${file} (${(out.length / 1024).toFixed(0)} KB)`);

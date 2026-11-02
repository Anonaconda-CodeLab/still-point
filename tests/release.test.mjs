// Copyright (C) 2026 Anonaconda Code Lab · SPDX-License-Identifier: GPL-3.0-or-later
// The release pipeline and Android build settings (adapted from Rounds' tests/release.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const r = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('release workflow: three jobs; only publish can write, only sign sees the key, no tag trigger', () => {
  const w = r('.github/workflows/android.yml');
  const job = name => { const m = w.match(new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z]+:\\n|$)`)); assert.ok(m, name + ' job'); return m[1]; };
  const build = job('build'), sign = job('sign'), publish = job('publish');
  assert.equal((w.match(/contents: write/g) || []).length, 1, 'contents: write appears once');
  assert.match(publish, /contents: write/);
  for (const j of [build, sign]) assert.match(j, /contents: read/);
  assert.match(w.split('jobs:')[0], /permissions:\n  contents: read\n/, 'read-only by default');
  assert.ok(!/secrets\./.test(build) && !/secrets\./.test(publish), 'the signing key is used in the sign job only');
  assert.match(sign, /secrets\.LEADONE_KEYSTORE_B64/);
  assert.match(sign, /\n    environment: signing\n/, 'the sign job uses the protected signing environment');
  assert.match(sign, /signing environment/, 'the missing-key message points to the signing environment');
  assert.ok(!/repository secrets/i.test(w.replace(/not as repository secrets/gi, '')), 'help text never points to repository secrets');
  for (const j of [build, publish]) assert.ok(!/environment:/.test(j), 'only the sign job uses an environment');
  assert.match(build, /persist-credentials: false/);
  assert.match(build, /run: node build\.mjs/);
  assert.match(build, /retention-days: 30\b/, 'the unsigned APK outlives a late approval');
  assert.match(sign, /tr -d '\[:space:\]'/, 'all whitespace stripped from the stored key');
  assert.ok(!/tags:/.test(w.split('jobs:')[0]), 'no tag trigger');
  assert.match(w, /APK_NAME: StillPoint/);
  assert.match(sign, /APKVER=\$\("\$BT\/aapt2" dump badging "\$APK"[\s\S]*if \[ "\$APKVER" != "\$VER" \]; then[\s\S]*exit 1;/, 'the APK version is checked');
  assert.match(publish, /if response=\$\(gh api --include "repos\/\$GH_REPO\/git\/ref\/tags\/\$TAG"[\s\S]*?then[\s\S]*?Tag \$TAG already exists without a release[\s\S]*?exit 1[\s\S]*?HTTP\/\[0-9\.\]\+ 404[\s\S]*?exit 1/, 'an existing tag without a release is refused, and so is an unclear answer');
  const validate = build.search(/- uses: gradle\/actions\/wrapper-validation@[0-9a-f]{40}/), gradle = build.indexOf('./gradlew --no-daemon assembleRelease');
  assert.ok(validate >= 0 && gradle > validate, 'the Gradle wrapper is validated before the build runs it');
  assert.match(publish, /android-preview/);
  assert.match(publish, /android-test/);
});

test('workflows: every action is pinned to a full commit (a moved tag cannot change what runs)', () => {
  for (const f of ['.github/workflows/android.yml', '.github/workflows/ci.yml']) {
    const uses = [...r(f).matchAll(/uses:\s*(\S+)/g)].map(m => m[1]);
    assert.ok(uses.length > 0, f);
    for (const u of uses) assert.match(u, /^[\w.-]+\/[\w.-]+(\/[\w.-]+)*@[0-9a-f]{40}$/, `${f}: ${u}`);
  }
});

test('Android: no file provider (nothing shares files), Gradle download checked against its hash', () => {
  assert.ok(!/FileProvider|<provider\b/.test(r('mobile/android/app/src/main/AndroidManifest.xml')), 'no provider in the manifest');
  assert.ok(!existsSync(new URL('../mobile/android/app/src/main/res/xml/file_paths.xml', import.meta.url)), 'template file_paths.xml removed');
  assert.match(r('mobile/android/gradle/wrapper/gradle-wrapper.properties'), /^distributionSha256Sum=[0-9a-f]{64}$/m);
});

test('Android: writeChunk writes only to the place the save screen returned', () => {
  const j = r('mobile/android/app/src/main/java/com/anonacondacodelab/stillpoint/AppPlugin.java');
  assert.match(j, /saveTarget/);
  const wc = j.slice(j.indexOf('public void writeChunk'), j.indexOf('\n    }\n', j.indexOf('public void writeChunk')));
  assert.match(wc, /saveTarget/, 'writeChunk checks the address against the one from the save screen');
});

test('no Netlify leftovers', () => {
  assert.ok(!existsSync(new URL('../netlify.toml', import.meta.url)));
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { isSafeExternalUrl } = require('./security.cjs');
const { isAppNavigation, registerAppProtocol, registerAppScheme } = require('./app-protocol.cjs');

const page = path.resolve(__dirname, '../mobile/index.html');

test('only trusted HTTPS destinations without embedded credentials may open externally', () => {
  assert.equal(isSafeExternalUrl('https://example.com/help'), true);
  assert.equal(isSafeExternalUrl('https://fonts.googleapis.com/css?family=Inter'), true);
  assert.equal(isSafeExternalUrl('http://example.com'), false);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('file:///etc/passwd'), false);
  assert.equal(isSafeExternalUrl('https://user:pass@example.com'), false);
  assert.equal(isSafeExternalUrl('not a URL'), false);
});

test('internal navigation stays on the stable bundled app origin', () => {
  assert.equal(isAppNavigation('app://draftlab/index.html'), true);
  assert.equal(isAppNavigation('app://draftlab/index.html#help'), true);
  assert.equal(isAppNavigation('https://example.com'), false);
  assert.equal(isAppNavigation('app://other/index.html'), false);
  assert.equal(isAppNavigation('app://draftlab/other.html'), false);
});

test('custom app origin serves only the two bundled UI assets', async () => {
  const handlers = new Map();
  const mockProtocol = {
    registerSchemesAsPrivileged(schemes) { this.schemes = schemes; },
    handle(scheme, handler) { handlers.set(scheme, handler); }
  };
  registerAppScheme(mockProtocol);
  registerAppProtocol(mockProtocol, path.dirname(page));
  assert.equal(mockProtocol.schemes[0].scheme, 'app');
  assert.equal(mockProtocol.schemes[0].privileges.secure, true);
  const handler = handlers.get('app');
  const html = await handler({ method: 'GET', url: 'app://draftlab/index.html' });
  assert.equal(html.status, 200);
  assert.match(html.headers.get('content-type'), /text\/html/);
  assert.match(await html.text(), /DraftLab/);
  const logo = await handler({ method: 'GET', url: 'app://draftlab/draftlab-logo.png' });
  assert.equal(logo.status, 200);
  assert.equal(logo.headers.get('content-type'), 'image/png');
  assert.equal((await handler({ method: 'POST', url: 'app://draftlab/index.html' })).status, 404);
  assert.equal((await handler({ method: 'GET', url: 'app://draftlab/../../etc/passwd' })).status, 404);
  assert.equal((await handler({ method: 'GET', url: 'app://other/index.html' })).status, 404);
});

test('packaged app uses the current shared editor UI and stable product identity', () => {
  const pkg = require('./package.json');
  assert.equal(pkg.build.productName, 'DraftLab');
  assert.equal(pkg.build.appId, 'com.draftlab.desktop');
  assert.equal(pkg.build.win.artifactName, 'DraftLab-Windows.${ext}');
  assert.equal(pkg.build.linux.artifactName, 'DraftLab-Linux.${ext}');
  assert.ok(fs.statSync(page).size > 100_000, 'shared editor HTML should be bundled');
  assert.match(fs.readFileSync(page, 'utf8'), /<html/);
  assert.ok(pkg.build.files.includes('mobile/index.html'));
});

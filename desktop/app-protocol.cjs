'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const MIME_TYPES = new Map([
  ['/index.html', 'text/html; charset=utf-8'],
  ['/draftlab-logo.png', 'image/png']
]);

function registerAppScheme(protocol) {
  protocol.registerSchemesAsPrivileged([{
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }]);
}

function isAppNavigation(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'app:'
      && url.hostname === 'draftlab'
      && url.pathname === '/index.html';
  } catch {
    return false;
  }
}

function registerAppProtocol(protocol, uiDirectory) {
  const assets = new Map([
    ['/index.html', path.join(uiDirectory, 'index.html')],
    ['/draftlab-logo.png', path.join(uiDirectory, 'draftlab-logo.png')]
  ]);

  protocol.handle('app', async request => {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.hostname !== 'draftlab') {
      return new Response('Not found', { status: 404 });
    }
    const source = assets.get(url.pathname);
    const contentType = MIME_TYPES.get(url.pathname);
    if (!source || !contentType) return new Response('Not found', { status: 404 });

    try {
      const body = await fs.readFile(source);
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-cache'
        }
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

module.exports = { isAppNavigation, registerAppProtocol, registerAppScheme };

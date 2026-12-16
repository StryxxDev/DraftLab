'use strict';

const path = require('node:path');
const { app, BrowserWindow, protocol } = require('electron');
const { registerAppProtocol, registerAppScheme } = require('./app-protocol.cjs');

registerAppScheme(protocol);
const errors = [];
let finished = false;
const timeout = setTimeout(() => finish(new Error('Timed out loading DraftLab desktop UI')), 30_000);

function finish(error) {
  if (finished) return;
  finished = true;
  clearTimeout(timeout);
  if (error) errors.push(error.message || String(error));
  void app.whenReady().then(() => app.quit());
  setTimeout(() => {
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('Desktop UI smoke test passed.');
    }
  }, 100);
}

app.whenReady().then(async () => {
  registerAppProtocol(protocol, path.resolve(__dirname, '../mobile'));
  const win = new BrowserWindow({
    show: false,
    width: 1440,
    height: 920,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });
  win.webContents.on('console-message', (_event, details) => {
    if (details.level === 3 && /Uncaught|SyntaxError|ReferenceError|TypeError/.test(details.message)) {
      errors.push(`Renderer exception: ${details.message}`);
    }
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    errors.push(`Renderer process exited: ${details.reason}`);
  });

  try {
    await win.loadURL('app://draftlab/index.html');
    const result = await win.webContents.executeJavaScript(`(() => {
      const secureStorage = (() => {
        try {
          localStorage.setItem('__draftlab_smoke_test__', 'ok');
          const value = localStorage.getItem('__draftlab_smoke_test__');
          localStorage.removeItem('__draftlab_smoke_test__');
          return value === 'ok';
        } catch { return false; }
      })();
      const fields = document.querySelector('#fields');
      const previousHidden = fields.hidden;
      fields.hidden = false;
      const search = document.querySelector('#prop-search');
      search.value = 'largura';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      const dimensionSection = document.querySelector('#fields details[data-t="Posição e tamanho"]');
      const propertySearchWorks = Boolean(search.getAttribute('aria-label')
        && dimensionSection?.open
        && [...dimensionSection.querySelectorAll('label')].some(label =>
          label.textContent.toLowerCase().includes('largura') && !label.hasAttribute('data-prop-hidden'))
        && document.querySelector('#prop-no-results').hidden);
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      fields.hidden = previousHidden;
      return {
        title: document.title,
        ready: document.readyState,
        editor: Boolean(document.querySelector('#top') && document.querySelector('#stage')),
        organizedProperties: Boolean(document.querySelector('#prop-searchbar')
          && document.querySelectorAll('#fields details.sec > summary').length >= 6
          && propertySearchWorks),
        secureContext: window.isSecureContext,
        localStorage: secureStorage
      };
    })()`);
    if (!result.title || result.ready !== 'complete' || !result.editor) {
      throw new Error(`Editor did not initialize: ${JSON.stringify(result)}`);
    }
    if (!result.organizedProperties) {
      throw new Error(`Property inspector search or section layout failed: ${JSON.stringify(result)}`);
    }
    if (!result.secureContext || !result.localStorage) {
      throw new Error(`Required browser features unavailable: ${JSON.stringify(result)}`);
    }
    await new Promise(resolve => setTimeout(resolve, 1_000));
    if (errors.length) throw new Error(errors.join('\n'));
    win.destroy();
    finish();
  } catch (error) {
    win.destroy();
    finish(error);
  }
});

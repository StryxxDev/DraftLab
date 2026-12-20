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
        backgroundControls: Boolean(document.querySelector('#bg-toggle')
          && document.querySelector('#bg-panel')
          && document.querySelector('#bg-file')?.accept === 'image/*'
          && document.querySelector('#bg-mode')
          && document.querySelector('#bg-zoom')
          && document.querySelector('#bg-opacity')
          && document.querySelector('#bg-remove')),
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
    if (!result.backgroundControls) {
      throw new Error(`Custom canvas background controls are missing: ${JSON.stringify(result)}`);
    }
    const backgroundTest = await win.webContents.executeJavaScript(`(async () => {
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const until = async (fn, label) => {
        for (let i = 0; i < 60; i++) { if (fn()) return; await wait(100); }
        throw new Error('Timed out: ' + label);
      };
      const stage = document.querySelector('#stage');
      const gridBefore = getComputedStyle(stage).backgroundImage;
      document.querySelector('#hn').value = 'Background smoke project';
      document.querySelector('#hb').click();
      if (!document.querySelector('#home').hidden) throw new Error('Could not open a new project');
      document.querySelector('#bg-toggle').click();
      const input = document.querySelector('#bg-file');
      const importImage = async (color, width, height, mime, name) => {
        const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext('2d'); ctx.fillStyle = color; ctx.fillRect(0, 0, width, height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, mime, 0.9));
        if (!blob) throw new Error('Could not encode ' + mime);
        const transfer = new DataTransfer(); transfer.items.add(new File([blob], name, { type: mime }));
        input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => !document.querySelector('#bg-plane').hidden
          && document.querySelector('#bg-image').naturalWidth === width, 'background import ' + name);
      };
      await importImage('#e43d51', 16, 12, 'image/png', 'reference.png');
      const firstSrc = document.querySelector('#bg-image').src;
      const setValue = (id, value) => { const el = document.querySelector('#' + id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
      const mode = document.querySelector('#bg-mode');
      for (const [value, expected] of [['cover', 'cover'], ['contain', 'contain'], ['original', 'fill']]) {
        mode.value = value; mode.dispatchEvent(new Event('change', { bubbles: true }));
        if (document.querySelector('#bg-image').style.objectFit !== expected) throw new Error('Image fit mode failed: ' + value);
      }
      setValue('bg-zoom', '150'); setValue('bg-x', '12'); setValue('bg-y', '-10'); setValue('bg-opacity', '40');
      if (document.querySelector('#bg-image').style.opacity !== '0.4') throw new Error('Background opacity control failed');
      if (getComputedStyle(document.querySelector('#bg-plane')).pointerEvents !== 'none'
          || document.querySelector('#bg-plane').parentElement !== stage
          || document.querySelector('#world').contains(document.querySelector('#bg-plane'))) {
        throw new Error('Background is not isolated from canvas hit testing and project nodes');
      }
      await wait(700);
      let projects = JSON.parse(localStorage.getItem('ligma-projects-v1') || '[]');
      const projectId = projects[0]?.id;
      let saved = projects.find(project => project.id === projectId)?.background;
      if (!saved || saved.src !== firstSrc || saved.mode !== 'original' || saved.zoom !== 1.5
          || saved.x !== 12 || saved.y !== -10 || saved.opacity !== 0.4) {
        throw new Error('Background settings were not persisted in the project');
      }
      document.querySelector('#hm').click();
      await until(() => !document.querySelector('#home').hidden, 'return to project list');
      document.querySelector('.pc').click();
      await until(() => document.querySelector('#home').hidden && !document.querySelector('#bg-plane').hidden,
        'restore project background');
      if (document.querySelector('#bg-image').src !== firstSrc
          || document.querySelector('#bg-image').style.opacity !== '0.4') throw new Error('Saved background was not restored');
      await importImage('#2575d6', 320, 180, 'image/jpeg', 'replacement.jpg');
      const secondSrc = document.querySelector('#bg-image').src;
      if (secondSrc === firstSrc) throw new Error('Replacing the image did not update the background');
      await importImage('#3cb875', 8, 16, 'image/webp', 'portrait.webp');
      if (document.querySelector('#bg-image').src === secondSrc) throw new Error('WebP background replacement failed');
      const dev = document.querySelector('#dev'); dev.value = '0'; dev.dispatchEvent(new Event('change', { bubbles: true }));
      if (!document.querySelector('#world .nd')) throw new Error('Canvas elements cannot be created over the background');
      const fill = document.querySelector('#pfillOn'); fill.checked = false; fill.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#ex').click();
      await until(() => !document.querySelector('#modal').hidden, 'open export dialog');
      const exportToggle = [...document.querySelectorAll('#mb label')]
        .find(label => label.textContent.includes('Incluir imagem de fundo'))?.querySelector('input');
      if (!exportToggle || !exportToggle.checked) throw new Error('Export does not offer the background image');
      await until(() => document.querySelector('#mb img')?.complete
        && document.querySelector('#mb img').naturalWidth > 0, 'background export preview');
      const preview = document.querySelector('#mb img');
      const sample = document.createElement('canvas'); sample.width = sample.height = 1;
      const sampleCtx = sample.getContext('2d');
      sampleCtx.drawImage(preview, Math.floor(preview.naturalWidth / 2), Math.floor(preview.naturalHeight / 2), 1, 1, 0, 0, 1, 1);
      if (sampleCtx.getImageData(0, 0, 1, 1).data[1] < 100) throw new Error('Export preview omitted the custom background pixels');
      document.querySelector('#mc').click();
      document.querySelector('#bg-remove').click();
      if (!document.querySelector('#bg-plane').hidden || getComputedStyle(stage).backgroundImage !== gridBefore) {
        throw new Error('Removing the background did not restore the original grid');
      }
      await wait(600);
      projects = JSON.parse(localStorage.getItem('ligma-projects-v1') || '[]');
      if (projects.find(project => project.id === projectId)?.background !== null) {
        throw new Error('Background removal was not saved');
      }
      return { importFormats: ['PNG', 'JPEG', 'WebP'], replacement: true, fitModes: 3,
        persistedAndRestored: true, independentLayer: true, exportToggle: true, removalRestoresGrid: true };
    })()`);
    console.log('Custom background smoke test:', JSON.stringify(backgroundTest));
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRbxmx } from '../lib/rbxmx.js';

test('builds an importable RBXMX tree with escaped text and properties', () => {
  const xml = createRbxmx({
    name: 'HUD & Menu',
    screenGuiProperties: { ResetOnSpawn: false },
    elements: [{
      className: 'Frame',
      name: 'Painel',
      properties: {
        Size: { xScale: 0, xOffset: 320, yScale: 0, yOffset: 180 },
        BackgroundColor3: '#202840'
      },
      children: [{
        className: 'TextLabel',
        name: 'Título',
        properties: { Text: 'Olá <Roblox> & amigos', TextSize: 24, TextColor3: '#FFFFFF' }
      }]
    }]
  });
  assert.match(xml, /^<\?xml version="1\.0" encoding="utf-8"\?>/);
  assert.match(xml, /<Item class="ScreenGui" referent="RBX0">/);
  assert.match(xml, /<string name="Name">HUD &amp; Menu<\/string>/);
  assert.match(xml, /<UDim2 name="Size"><XS>0<\/XS><XO>320<\/XO><YS>0<\/YS><YO>180<\/YO><\/UDim2>/);
  assert.match(xml, /Olá &lt;Roblox&gt; &amp; amigos/);
  assert.equal((xml.match(/<Item class=/g) || []).length, 3);
});

test('rejects unsupported classes and invalid properties instead of writing broken XML', () => {
  assert.throws(() => createRbxmx({ elements: [{ className: 'Script', name: 'bad' }] }), /Classe não suportada/);
  assert.throws(() => createRbxmx({ elements: [{ className: 'Frame', properties: { MadeUpProperty: true } }] }), /Propriedade não suportada/);
});

test('enforces hierarchy and element limits', () => {
  assert.throws(() => createRbxmx({ elements: [{ className: 'Frame', children: [{ className: 'UIStroke', children: [{ className: 'Frame' }] }] }] }), /não aceita filhos/);
  assert.throws(() => createRbxmx({ elements: Array.from({ length: 201 }, () => ({ className: 'Frame' })) }), /excede 200 elementos/);
});

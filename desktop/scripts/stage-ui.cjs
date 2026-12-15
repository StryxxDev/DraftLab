'use strict';

const fs = require('node:fs');
const path = require('node:path');

const sourceDirectory = path.resolve(__dirname, '../../mobile');
const targetDirectory = path.resolve(__dirname, '../mobile');
const files = ['index.html', 'draftlab-logo.png'];

for (const filename of files) {
  const source = path.join(sourceDirectory, filename);
  if (!fs.existsSync(source) || fs.statSync(source).size === 0) {
    throw new Error(`Required DraftLab UI asset is missing or empty: ${source}`);
  }
}
fs.mkdirSync(targetDirectory, { recursive: true });
for (const filename of files) {
  fs.copyFileSync(path.join(sourceDirectory, filename), path.join(targetDirectory, filename));
}
console.log(`Staged the shared UI and logo in ${targetDirectory}`);

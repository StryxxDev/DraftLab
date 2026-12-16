'use strict';

const fs = require('node:fs');
const path = require('node:path');
async function main() {
  const { default: pngToIco } = await import('png-to-ico');
  const source = path.resolve(__dirname, '../../mobile/draftlab-logo.png');
  const outputDirectory = path.resolve(__dirname, '../generated');
  const output = path.join(outputDirectory, 'draftlab.ico');
  if (!fs.existsSync(source)) throw new Error(`App icon is missing: ${source}`);
  fs.mkdirSync(outputDirectory, { recursive: true });
  const ico = await pngToIco(source);
  if (ico.length < 32 || ico.readUInt16LE(2) !== 1) {
    throw new Error('Generated Windows icon is invalid.');
  }
  fs.writeFileSync(output, ico);
  console.log(`Generated ${output}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

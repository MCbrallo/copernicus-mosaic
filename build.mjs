// Stitches src/index.html, the stylesheet, the script and the embedded picture
// back into one file, dist/index.html, which is what gets deployed.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');
const types = { '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };

const inlineAssets = (text) =>
  text.replace(/@asset\(([^)]+)\)/g, (_, p) =>
    `data:${types[extname(p)]};base64,` + readFileSync(join(root, p)).toString('base64'));

const html = read('src/index.html').replace(/\/\*@include ([^*]+)\*\//g, (_, p) => inlineAssets(read(p.trim())));

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/index.html'), html);
console.log('dist/index.html', (html.length / 1024).toFixed(0), 'KB');

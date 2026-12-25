import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(__dirname, 'public');

const bundled = await esbuild.build({
  entryPoints: [path.join(pub, 'js', 'main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: true,
  write: false,
});

const jsCode = bundled.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>');
const cssCode = await fs.readFile(path.join(pub, 'style.css'), 'utf8');
const template = await fs.readFile(path.join(__dirname, 'src', 'template.html'), 'utf8');

// Embed real field-recorded ocean waves & seagull calls as base64 so standalone file:// HTML plays real audio!
const wavesB64 = (await fs.readFile(path.join(pub, 'audio', 'sea_waves.m4a'))).toString('base64');
const gullsB64 = (await fs.readFile(path.join(pub, 'audio', 'gull_calls.m4a'))).toString('base64');
const audioBootstrap = `window.__PIER_AUDIO__={waves:"${wavesB64}",gulls:"${gullsB64}"};\n`;

const finalHtml = template
  .replace('/*__INLINE_CSS__*/', () => cssCode)
  .replace('/*__INLINE_JS__*/', () => audioBootstrap + jsCode);

await fs.writeFile(path.join(pub, 'index.html'), finalHtml, 'utf8');
await fs.writeFile(path.join(__dirname, 'index.html'), finalHtml, 'utf8');
const stat = await fs.stat(path.join(__dirname, 'index.html'));
console.log(`Built standalone index.html & public/index.html (${Math.round(stat.size / 1024)} KB)`);

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = new URL('./dist/', import.meta.url);
const read = (path) => readFileSync(new URL(path, dist), 'utf8');
const importPattern = /(\b(?:from\s+|import\s*(?:\(\s*)?))(['"])(\.{1,2}\/[^'"\r\n]+)\2/g;
const externalScript = /<script type="module" src="[^"]+"><\/script>/;
const modules = {};
const loading = new Set();

function collect(name) {
  if (Object.hasOwn(modules, name)) return;
  if (loading.has(name)) throw new Error('Circular dependency in offline bundle: ' + name);
  loading.add(name);
  const source = read(name);
  const imports = [...source.matchAll(importPattern)].map((match) =>
    new URL(match[3], 'https://scara.invalid/' + name).pathname.slice(1));
  for (const dependency of imports) collect(dependency);
  modules[name] = { source, imports };
  loading.delete(name);
}

collect('app.mjs');
collect('charts.mjs');

const charts = read('charts.html').match(/<body[^>]*>([\s\S]*)<\/body>/)[1]
  .replace(externalScript, '')
  .replace('href="./"', 'href="?view=3d"');
const favicon = Buffer.from(read('favicon.svg')).toString('base64');
const loader = readFileSync(new URL('./offline-loader.js', import.meta.url), 'utf8');

const footer = [
  '<template id="scara-offline-charts">' + charts + '</template>',
  '<script type="application/json" id="scara-offline-modules">' + JSON.stringify(modules).replaceAll('<', '\\u003c') + '</script>',
  '<script type="text/plain" id="scara-three-license">' + read('vendor/THREE-LICENSE.txt') + '</script>',
  '<script>' + loader + '</script>',
].join('\n');
const page = read('index.html')
  .replace('href="favicon.svg"', 'href="data:image/svg+xml;base64,' + favicon + '"')
  .replace(/<link rel="stylesheet" href="styles\.css[^"]*">/, '<style>\n' + read('styles.css') + '\n</style>')
  .replace('href="charts.html?run=1"', 'href="?view=charts&amp;run=1"')
  .replace(externalScript, () => footer);

const output = resolve(process.argv[2] ?? 'SCARA-Lab-Mo-Truc-Tiep.html');
writeFileSync(output, page, 'utf8');
console.log('SCARA Lab: ' + output);

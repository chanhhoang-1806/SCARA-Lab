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
const loader = String.raw`
(async () => {
  const files = JSON.parse(document.getElementById('scara-offline-modules').textContent);
  const isCharts = new URLSearchParams(location.search).get('view') === 'charts';
  if (isCharts) {
    const chartView = document.getElementById('scara-offline-charts').content.cloneNode(true);
    document.body.className = 'charts-page';
    document.body.replaceChildren(chartView);
    document.title = 'Đồ thị theo thời gian · SCARA Lab';
  }

  const assetUrl = new Map();
  function moduleUrl(name) {
    if (assetUrl.has(name)) return assetUrl.get(name);
    const asset = files[name];
    const deps = asset.imports.map(moduleUrl);
    let index = 0;
    let text = asset.source.replace(${importPattern}, (_match, prefix) => prefix + JSON.stringify(deps[index++]));
    if (name === 'code-progress.mjs') {
      const original = URL.createObjectURL(new Blob([files['simulation.mjs'].source], { type: 'text/plain' }));
      text = text.replace("new URL('./simulation.mjs', import.meta.url)", JSON.stringify(original));
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    assetUrl.set(name, url);
    return url;
  }
  await import(moduleUrl(isCharts ? 'charts.mjs' : 'app.mjs'));
})().catch(error => {
  console.error('SCARA Lab', error);
  const message = document.createElement('p');
  message.className = 'notice notice-danger';
  message.setAttribute('role', 'alert');
  message.textContent = 'SCARA Lab chưa thể khởi động trên trình duyệt này. ' + error.message;
  (document.querySelector('main') ?? document.body).prepend(message);
});
`;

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

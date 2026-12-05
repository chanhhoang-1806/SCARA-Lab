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
  const importPattern = /(\b(?:from\s+|import\s*(?:\(\s*)?))(['"])(\.{1,2}\/[^'"\r\n]+)\2/g;
  function moduleUrl(name) {
    if (assetUrl.has(name)) return assetUrl.get(name);
    const asset = files[name];
    const deps = asset.imports.map(moduleUrl);
    let index = 0;
    let text = asset.source.replace(importPattern, (_match, prefix) => prefix + JSON.stringify(deps[index++]));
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

import { createReadStream } from 'node:fs';
import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./dist/', import.meta.url));
const port = Number(process.argv[2] ?? 8080);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
};

if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  console.error('Cổng phải là số nguyên từ 1024 đến 65535.');
  process.exit(1);
}

createServer(async (request, response) => {
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    const path = resolve(root, '.' + decodeURIComponent(pathname === '/' ? '/index.html' : pathname));
    const local = relative(root, path);
    if (!local || local === '..' || local.startsWith('..' + sep) || isAbsolute(local) || /[:\u0000]/u.test(local)) {
      response.writeHead(404).end('Not found');
      return;
    }
    const info = await stat(path);
    const type = types[extname(path)];
    if (!info.isFile() || !type) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': info.size,
      'Cache-Control': 'no-cache',
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(path).on('error', () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? 'Cổng ' + port + ' đang được dùng. Thử một cổng khác, ví dụ node serve.mjs 8081.'
    : error.message);
  process.exitCode = 1;
}).listen(port, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + port + '/';
  console.log('SCARA Lab: ' + url);
  if (process.platform === 'win32' && process.argv.includes('--open')) {
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], error => {
      if (error) console.error('Mở địa chỉ này trong trình duyệt: ' + url);
    });
  }
});

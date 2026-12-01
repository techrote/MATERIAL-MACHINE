import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.MM_PORT ?? 8080);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const relative = pathname === '/' ? 'web/index.html' : pathname.slice(1);
    const path = resolve(root, relative);
    if (!path.startsWith(resolve(root) + sep) || !/^(web|src|dist)\//.test(relative) || relative.split('/').some(p => p.startsWith('.'))) {
      response.writeHead(404); response.end('Not found'); return;
    }
    const content = await readFile(path);
    response.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(content);
  } catch { response.writeHead(404); response.end('Not found'); }
});
server.on('error', error => { console.error(`Cannot start laboratory: ${error.message}. Set MM_PORT to choose another port.`); process.exitCode = 1; });
server.listen(port, '127.0.0.1', () => console.log(`MATERIAL-MACHINE laboratory: http://127.0.0.1:${server.address().port}\nCtrl+C stops the local server.`));

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL(process.argv.includes('--dist') ? '../dist/' : '../', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.otf': 'font/otf', '.svg': 'image/svg+xml' };
export const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    if (['/about', '/programs', '/custom-program', '/privacy'].includes(pathname)) {
      response.writeHead(301, { Location: pathname + '/' + url.search });
      response.end();
      return;
    }
    const target = pathname.slice(1) + (pathname.endsWith('/') ? 'index.html' : '');
    const relative = target === 'custom-program/index.html' && !process.argv.includes('--dist') ? 'programs.html' : target;
    if (!['index.html', '404.html', 'privacy/index.html', 'about/index.html', 'about.html', 'programs.html', 'programs/index.html', 'custom-program/index.html', 'styles.css', 'home.css', 'app.js', 'experience.js', 'robots.txt', 'sitemap.xml'].includes(relative) && !/^assets\/(?:[a-zA-Z0-9_./-]+)$/.test(relative)) throw new Error('Not found');
    if (relative.includes('..')) throw new Error('Not found');
    const file = path.join(root, relative);
    const body = await readFile(file);
    const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': body.length };
    response.writeHead(200, headers);
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    const page = await readFile(path.join(root, '404.html')).catch(() => null);
    response.writeHead(404, {
      'Content-Type': page ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    response.end(request.method === 'HEAD' ? undefined : page ?? 'Page not found');
  }
}).listen(Number(process.env.PORT) || (process.argv.includes('--dist') ? 4177 : 4176), '127.0.0.1', () => console.log('Shoshin Movement: http://127.0.0.1:' + server.address().port));

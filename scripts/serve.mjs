import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL(process.argv.includes('--dist') ? '../dist/' : '../', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.otf': 'font/otf', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };
export const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    if (pathname === '/programs' || pathname === '/custom-program') {
      response.writeHead(301, { Location: pathname + '/' + url.search });
      response.end();
      return;
    }
    const relative = pathname.slice(1) + (pathname.endsWith('/') ? 'index.html' : '');
    if (!['index.html', 'about.html', 'programs/index.html', 'custom-program/index.html', 'styles.css', 'home.css', 'app.js', 'experience.js', 'robots.txt', 'sitemap.xml'].includes(relative) && !/^assets\/(?:[a-zA-Z0-9_./-]+)$/.test(relative)) throw new Error('Not found');
    if (relative.includes('..')) throw new Error('Not found');
    const file = path.join(root, relative);
    const body = await readFile(file);
    const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': body.length };
    if (path.extname(file) === '.mp4') {
      headers['Accept-Ranges'] = 'bytes';
      if (request.headers.range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
        const start = match?.[1] ? Number(match[1]) : Math.max(0, body.length - Number(match?.[2]));
        const end = match?.[1] && match[2] ? Math.min(body.length - 1, Number(match[2])) : body.length - 1;
        if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= body.length) {
          response.writeHead(416, { 'Content-Range': 'bytes */' + body.length });
          response.end();
          return;
        }
        headers['Content-Range'] = `bytes ${start}-${end}/${body.length}`;
        headers['Content-Length'] = end - start + 1;
        response.writeHead(206, headers);
        response.end(request.method === 'HEAD' ? undefined : body.subarray(start, end + 1));
        return;
      }
    }
    response.writeHead(200, headers);
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain' });
    response.end('Page not found');
  }
}).listen(Number(process.env.PORT) || (process.argv.includes('--dist') ? 4177 : 4176), '127.0.0.1', () => console.log('Shoshin Movement: http://127.0.0.1:' + server.address().port));

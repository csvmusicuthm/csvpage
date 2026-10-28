// Local-only diagnostic server. Serves the unstyled poc-web folder and its Pages headers.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../poc-web');
const port = Number(process.argv[2] || 8787);
const headers = Object.fromEntries(fs.readFileSync(path.join(root, '_headers'), 'utf8')
  .split(/\r?\n/).filter(line => /^  [A-Za-z-]+:/.test(line)).map(line => {
    const separator = line.indexOf(':');
    return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
  }));
http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const files = { '/': 'index.html', '/index.html': 'index.html', '/test-runner.js': 'test-runner.js',
    '/test-image.png': 'test-image.png' };
  if (!files[pathname]) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { ...headers, 'Content-Type': pathname.endsWith('.js') ? 'text/javascript; charset=utf-8' : pathname.endsWith('.png') ? 'image/png' : 'text/html; charset=utf-8' });
  res.end(fs.readFileSync(path.join(root, files[pathname])));
}).listen(port, '127.0.0.1', () => console.log('P0 diagnostic server: http://127.0.0.1:' + port + '/'));

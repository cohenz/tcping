// Static server for dist/ that behaves like the .htaccess: CSP header, unknown paths -> index.html,
// asset rewrite under command URLs. Usage: node server.js <dist> <port>
const http = require('http'), fs = require('fs'), path = require('path');
const [, , root, port] = process.argv;
const ht = fs.readFileSync(path.join(root, '.htaccess'), 'utf8');
const csp = /Content-Security-Policy "([^"]+)"/.exec(ht)[1];
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  const m = /^\/.+\/(assets\/(?:app|webmcp)\.[a-f0-9]+\.(js|css)|fonts\/[a-z-]+\.woff2)$/.exec(p);
  if (m) p = '/' + m[1];
  let f = path.join(root, p);
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  let status = 200;
  if (!fs.existsSync(f)) f = path.join(root, 'index.html');
  res.writeHead(status, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'content-security-policy': csp });
  /* the Google key is set only for the live site: give the page a stand-in, so its calls reach the mocks */
  if (/app\.[a-f0-9]+\.js$/.test(f)) return res.end(fs.readFileSync(f, 'utf8').replace("const KEY = '';", "const KEY = 'test';"));
  fs.createReadStream(f).pipe(res);
}).listen(+port);

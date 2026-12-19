import http from 'node:http';
import {readFile} from 'node:fs/promises';
// Local preview server: serves only the files listed here, with the site's security headers.
const portArg = process.argv.indexOf('--port');
const PORT = Number(portArg > -1 ? process.argv[portArg + 1] : process.env.PORT) || 5173;
const files = new Map([['/', ['index.html','text/html']], ['/index.html',['index.html','text/html']]]);
const add = (path, type) => files.set('/' + path, [path, type]);
add('style.css','text/css');
for (const js of ['boot.js','script.js','world.js','vendor/three.module.min.js','vendor/three.core.min.js','vendor/FontLoader.js','vendor/TextGeometry.js','vendor/Reflector.js']) add(js,'text/javascript');
add('assets/portrait.jpeg','image/jpeg');
add('assets/favicon.svg','image/svg+xml');
add('assets/vatsal-garg-resume.pdf','application/pdf');
add('profile.txt','text/plain');
for (const font of ['sora-latin-wght-normal.woff2','dm-mono-latin-400-normal.woff2','dm-mono-latin-500-normal.woff2']) add('assets/fonts/' + font,'font/woff2');
add('assets/fonts/sora-extrabold.typeface.json','application/json');
const server = http.createServer(async (req,res) => {
  const item = files.get(new URL(req.url, 'http://localhost').pathname);
  if (!['GET','HEAD'].includes(req.method)) {res.writeHead(405, {Allow:'GET, HEAD'});return res.end();}
  if (!item) {res.writeHead(404);return res.end('Not found');}
  try {
    const data = await readFile(new URL(item[0], import.meta.url));
    res.writeHead(200, {'Content-Type':item[1], 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'strict-origin-when-cross-origin', 'Cache-Control':'no-store', 'Content-Security-Policy':"default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self' https://cloudflareinsights.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {res.writeHead(500);res.end('Unable to load file');}
});
server.listen(PORT,'127.0.0.1',()=>console.log(`Portfolio: http://127.0.0.1:${PORT}`));

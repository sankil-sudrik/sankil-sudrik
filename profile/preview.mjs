// Writes preview.html (light and dark, at GitHub's README width) and serves it.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const themed = (theme) =>
  readme.replace(/<picture>.*?srcset="([^"]+)".*?(<img [^>]*>)<\/picture>/gs, (_, dark, img) =>
    theme === 'dark' ? img.replace(/src="[^"]+"/, `src="${dark}"`) : img);

fs.writeFileSync(path.join(root, 'preview.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Profile README preview</title>
<meta name="claude:search" content="Preview of a GitHub profile README made of animated SVG cards, shown in light and dark at GitHub's README width.">
<style>
*{box-sizing:border-box}
body{margin:0;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;display:flex;flex-wrap:wrap}
section{flex:1 1 900px;min-width:0;padding:32px 16px}
.light{background:#fff;color:#1f2328}.dark{background:#0d1117;color:#f0f6fc}
h2{font-size:16px;font-weight:600;margin:0 auto 16px;max-width:846px}
article{max-width:846px;margin:auto}
p{margin:0 0 16px}img{max-width:100%;vertical-align:middle}
</style>
</head>
<body>
<section class="light"><h2>Light</h2><article>
${themed('light')}</article></section>
<section class="dark"><h2>Dark</h2><article>
${themed('dark')}</article></section>
</body>
</html>
`);

if (!process.argv.includes('--write')) {
  const port = process.env.PORT ?? 3000;
  const types = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml' };
  http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'preview.html';
    if (name !== 'preview.html' && !/^profile\/cards\/[\w-]+\.svg$/.test(name)) return res.writeHead(404).end();
    fs.readFile(path.join(root, name), (err, body) =>
      err ? res.writeHead(404).end() : res.writeHead(200, { 'Content-Type': types[path.extname(name)] }).end(body));
  }).listen(port, '127.0.0.1', () => console.log(`Preview: http://localhost:${port}`));
}

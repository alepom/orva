// Offre l'app compilata alla rete di casa, per provarla sul telefono. Solo lettura, solo la cartella dist.
// node strumenti/telefono.mjs [porta]   (da avviare con il Node di Windows: quello di Linux non è visibile dal telefono)
import { createServer } from 'node:http'; import { createReadStream, statSync } from 'node:fs'; import { extname, resolve, sep } from 'node:path'; import { networkInterfaces } from 'node:os'; import { fileURLToPath } from 'node:url'
const base = fileURLToPath(new URL('../dist', import.meta.url)), porta = Number(process.argv[2] ?? 8028)
const TIPI = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.wasm': 'application/wasm' }
createServer((q, r) => {
  try {
    const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = resolve(base, '.' + (u.endsWith('/') ? u + 'index.html' : u)); if (!f.startsWith(base + sep) || !/^(GET|HEAD)$/.test(q.method)) throw 0
    const s = statSync(f); if (!s.isFile()) throw 0; r.writeHead(200, { 'Content-Type': TIPI[extname(f)] ?? 'application/octet-stream', 'Content-Length': s.size, 'Cache-Control': 'no-cache' }); q.method === 'HEAD' ? r.end() : createReadStream(f).pipe(r)
  } catch { r.writeHead(404).end('Non trovato') }
}).listen(porta, '0.0.0.0', () => { for (const [n, l] of Object.entries(networkInterfaces())) for (const i of l) if (i.family === 'IPv4' && !i.internal) console.log(`${n}: http://${i.address}:${porta}/`) })

import { defineConfig } from 'vite'
import { readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
// solo in sviluppo: la pagina può salvare i propri fotogrammi nella cartella indicata da SCATTI
const scatti = () => ({ name: 'scatti', configureServer(s: any) { const dove = process.env.SCATTI; if (!dove) return; mkdirSync(dove, { recursive: true })
  s.middlewares.use('/__scatto', (q: any, r: any) => { const n = (q.url ?? '').replace(/[^a-z0-9_-]/gi, '') || 'scatto', b: Buffer[] = []; q.on('data', (c: Buffer) => b.push(c)); q.on('end', () => { writeFileSync(`${dove}/${n}.png`, Buffer.concat(b)); r.end('ok') }) }) } })
// nella versione compilata modelli e panorami viaggiano in gzip (si veda src/scarica.ts)
const stringi = () => ({ name: 'stringi', apply: 'build' as const, closeBundle() { for (const f of readdirSync('dist/modelli', { recursive: true }) as string[]) if (/\.(glb|hdr)$/.test(f)) { const p = `dist/modelli/${f}`; writeFileSync(`${p}.gz`, gzipSync(readFileSync(p), { level: 9 })); rmSync(p) } } })
export default defineConfig({ base: './', plugins: [scatti(), stringi()], build: { target: 'es2022', chunkSizeWarningLimit: 1200 } })

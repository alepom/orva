// Comprime i GLB esportati da Blender: unisce le parti ferme con lo stesso materiale, quantizza e applica meshopt.
// node strumenti/ottimizza.mjs <cartella esportata> [sottocartella di public/modelli, per gli altri modelli]
import { Logger, NodeIO, Verbosity } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, flatten, join, weld, prune, resample, meshopt } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'; import { copyFileSync, mkdirSync, readdirSync, statSync } from 'node:fs'
const da = process.argv[2], a = new URL(`../public/modelli/${process.argv[3] ? process.argv[3] + '/' : ''}`, import.meta.url).pathname; mkdirSync(a, { recursive: true })
await MeshoptDecoder.ready; await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const unisci = join({ keepNamed: false, keepMeshes: false }), moto = resample({ tolerance: 1e-5 })
// studio e parti conservano i nomi dei nodi: l'app li cerca uno per uno
const passi = n => n === 'studio' ? [] : n === 'parti' ? [moto, unisci] : [moto, flatten(), unisci]
let tot = 0
for (const f of readdirSync(da).filter(f => f.endsWith('.glb'))) {
  const nome = f.slice(0, -4), d = (await io.read(`${da}/${f}`)).setLogger(new Logger(Verbosity.ERROR)); const prima = d.getRoot().listNodes().length
  await d.transform(dedup(), ...passi(nome), weld(), prune({ keepAttributes: true, keepLeaves: nome === 'parti' }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 12 }))
  await io.write(a + f, d); const mb = statSync(a + f).size / 1e6; tot += mb; console.log(nome, 'nodi', prima, '→', d.getRoot().listNodes().length, 'primitive', d.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0), mb.toFixed(2), 'MB')
}
console.log('totale', tot.toFixed(2), 'MB')
for (const f of readdirSync(da).filter(f => process.argv[3] ? f === 'cuciture.json' : /\.(json|hdr|png)$/.test(f))) copyFileSync(`${da}/${f}`, a + f)

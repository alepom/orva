import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import type { DataTexture } from 'three'
/** La rete non ha consegnato un file: si può riprovare. */
export class ErroreRete extends Error {}
/** Nella versione compilata modelli e panorami sono in gzip: pesano circa la metà e li scioglie il browser. */
const scarica = async (u: string) => {
  let r: Response; try { r = await fetch(import.meta.env.PROD ? `${u}.gz` : u) } catch { throw new ErroreRete(u) } if (!r.ok) throw new ErroreRete(`${u}: ${r.status}`)
  let b: ArrayBuffer; try { b = await r.arrayBuffer() } catch { throw new ErroreRete(u) } const [x, y] = new Uint8Array(b, 0, 2)   // alcuni server lo sciolgono già da soli
  return x === 31 && y === 139 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b
}
export class Glb extends GLTFLoader { override async loadAsync(u: string): Promise<GLTF> { this.manager.itemStart(u); try { return await this.parseAsync(await scarica(u), '') } finally { this.manager.itemEnd(u) } } }
export class Hdr extends HDRLoader { override async loadAsync(u: string): Promise<DataTexture> { const q = URL.createObjectURL(new Blob([await scarica(u)])); try { return await super.loadAsync(q) as DataTexture } finally { URL.revokeObjectURL(q) } } }

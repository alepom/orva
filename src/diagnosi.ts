import * as T from 'three'
import type { Carico } from './carico'
import type { Motore, Posa, Terna } from './motore'
const NOMI: Record<string, string> = { ROTATION: 'verso non consentito', ZONE: 'vano non adatto', MARGIN: 'esce dal vano', SHOULDER: 'tocca la spalla', RESERVED: 'entra nello spazio della tasca alta', OVERLAP: 'si sovrappone a un altro oggetto', STRAP: 'le cinghie non si chiudono', SUPPORT: 'non è appoggiato' }
export interface Riga { testo: string; male: boolean }
/** Vista di controllo: contorni dei vani e degli ingombri, con gli sconfinamenti misurati sui modelli veri. */
export class Diagnosi {
  private linee: T.LineSegments[] = []; attiva = false
  constructor(private c: Carico, private m: Motore) {}
  private scatola(zona: string, a: Terna, b: Terna, colore: number, taglio?: number) {
    const v: number[] = [], P = (x: number, y: number, z: number) => new T.Vector3(x, y, z), q: [T.Vector3, T.Vector3][] = []
    const c: [number, number][] = taglio ? [[a[0], a[1]], [b[0], a[1]], [b[0], taglio - b[0]], [taglio - b[1], b[1]], [b[1] - taglio, b[1]], [a[0], taglio - b[0]]] : [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]
    c.forEach(([x, y], i) => { const [u, w] = c[(i + 1) % c.length]; q.push([P(x, y, a[2]), P(u, w, a[2])], [P(x, y, b[2]), P(u, w, b[2])], [P(x, y, a[2]), P(x, y, b[2])]) }); for (const [s, e] of q) v.push(s.x / 1000, s.y / 1000, s.z / 1000, e.x / 1000, e.y / 1000, e.z / 1000)
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.applyMatrix4(this.c.nelNodo(zona, new T.Matrix4())); const l = new T.LineSegments(g, new T.LineBasicMaterial({ color: colore, depthTest: false, transparent: true })); l.renderOrder = 9; this.c.nodo(this.m.vano(zona).frame).add(l); this.linee.push(l)
  }
  togli() { for (const l of this.linee) { l.removeFromParent(); l.geometry.dispose(); (l.material as T.Material).dispose() } this.linee = [] }
  mostra(pose: Posa[]): Riga[] {
    this.togli(); const righe: Riga[] = []; for (const z of this.m.zaino.zones) this.scatola(z.id, z.min, z.max, 0x3fa7b5, z.upperLimitAbsXPlusY)
    const guasto = this.m.verifica(pose)
    for (const p of pose) {
      const b = this.m.scatola(p), male = guasto?.uid === p.uid; this.scatola(p.zone, b.min, b.max, male ? 0xff2a1a : 0xffb05c); const o = this.m.oggetto(p.item), g = this.c.cose.get(p.uid)?.g; let fuori = 0
      if (g) { const k = new T.Box3(), t = new T.Box3(), inv = new T.Matrix4().copy(g.matrixWorld).invert(), r = new T.Matrix4(); g.updateMatrixWorld(true); g.traverse(x => { const m = x as T.Mesh; if (!m.isMesh) return; m.geometry.boundingBox ?? m.geometry.computeBoundingBox(); t.copy(m.geometry.boundingBox!).applyMatrix4(r.multiplyMatrices(inv, m.matrixWorld)); k.union(t) }); fuori = Math.max(...o.size.map((s, i) => Math.max(k.max.getComponent(i) * 1000 - s / 2, -s / 2 - k.min.getComponent(i) * 1000))) }
      righe.push({ testo: `${o.label}: ${this.m.vano(p.zone).label.toLowerCase()}, ${male ? NOMI[guasto!.motivo] : fuori > .3 ? `il modello esce di ${fuori.toFixed(1).replace('.', ',')} mm dalle sue misure` : 'nei limiti'}`, male: male || fuori > .3 })
    }
    if (guasto && !guasto.uid) righe.push({ testo: `${this.m.zaino.compressionStrapsY.length > 1 ? 'Cinghie' : 'Cinghia'}: ${NOMI[guasto.motivo]}`, male: true }); return righe
  }
}

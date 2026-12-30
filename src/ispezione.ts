import * as T from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Carico } from './carico'
import { ombraVelata, ombraTaglio, TAGLIABILE, uni, type Materiali } from './materiali'
import { tr, voce } from './lingua'
import type { Motore, Posa, Terna } from './motore'
export type Veste = 'normale' | 'raggi' | 'esploso'
const APRI: Record<string, string> = { main_zip: 'apri la zip principale', lid_180: 'ribalta il coperchio', straps_off: 'sgancia le due cinghie', base_zip: 'apri lo sportello in basso', mesh_zip: 'apri la zip della rete', top_zip: 'apri la zip della tasca alta', rear_zip: 'apri la zip sul dorso', elastic: 'non serve aprire lo zaino' }
const APRI_EN: Record<string, string> = { main_zip: 'open the main zipper', lid_180: 'fold back the lid', straps_off: 'unclip the two straps', base_zip: 'open the bottom hatch', mesh_zip: 'unzip the mesh pocket', top_zip: 'unzip the top pocket', rear_zip: 'open the zipper on the back', elastic: 'no need to open the backpack' }
/** Di quanto si allontana ogni strato, in metri lungo gli assi dello zaino: serve solo a leggere, non entra nei calcoli. */
function strato(p: Posa, piano: number): Terna { switch (p.zone) { case 'notebook': return [0, 0, .115]; case 'tablet': return [0, 0, .165]; case 'main': case 'base': return [0, 0, .20 + .075 * piano]; case 'organizer': return [0, 0, -.06]; case 'top': return [0, 0, -.09]; case 'side_l': return [-.14, 0, 0]; case 'side_r': return [.14, 0, 0]; default: return [0, .42, 0] } }
/** Raggi X, vista esplosa, contorni dell'oggetto scelto e dei suoi ostacoli. */
export class Ispezione {
  veste: Veste = 'normale'; velo = 0; esploso = 0; scelto = ''
  private ossa: { o: T.Object3D; z: number }[] = []; private segni: LineSegments2[] = []; private dep = ombraVelata(); private tagliata = ombraTaglio(); private taglio = false; private pelle: T.Mesh[] = []
  constructor(radici: T.Object3D[], private c: Carico, private mat: Materiali, private m: Motore) {
    for (const r of radici) { const h = r.getObjectByName('hinge'); if (h) this.ossa.push({ o: h, z: h.position.z }); r.traverse(o => { if ((o as T.Mesh).isMesh && !/^cosa_/.test(o.parent?.name ?? '') && !(o as unknown as { isLineSegments2?: boolean }).isLineSegments2) this.pelle.push(o as T.Mesh) }) }
    c.scarto = p => this.esploso ? strato(p, this.piani.get(p.uid) ?? 0).map(k => k * T.MathUtils.smootherstep(this.esploso, 0, 1)) as Terna : null
  }
  private piani = new Map<string, number>(); private coperchio = .42
  /** A zaino disteso ogni oggetto sale di un piano sopra quelli che copre: l'ordine è lo stesso che si vede aprendolo. */
  strati(pose: Posa[]) {
    this.piani.clear(); let cima = 0; const s = pose.filter(p => p.zone === 'main' || p.zone === 'base').map(p => this.m.scatola(p)).sort((a, b) => a.min[2] - b.min[2])
    for (const b of s) { const sotto = s.filter(a => a !== b && a.max[2] <= b.min[2] + .5 && [0, 1].every(k => a.min[k] < b.max[k] && b.min[k] < a.max[k])); const n = Math.max(-1, ...sotto.map(a => this.piani.get(a.uid) ?? 0)) + 1; this.piani.set(b.uid, n); cima = Math.max(cima, b.max[2] / 1000 + strato(b, n)[2]) }
    this.coperchio = Math.max(.42, cima); if (this.esploso) this.stendi()
  }
  private stendi() { const k = T.MathUtils.smootherstep(this.esploso, 0, 1); for (const { o, z } of this.ossa) o.position.z = z + this.coperchio * k; this.c.cinghie.sposta((this.coperchio - .115) * k); this.c.rifai() }
  /** Porta velo ed esplosione verso la veste chiesta; vero finché qualcosa cambia. L'esploso si apre solo a zaino chiuso. */
  passo(dt: number, chiuso: boolean, subito: boolean) {
    const v = this.veste === 'raggi' && (this.velo > 0 || this.pronto()) ? 1 : 0, e = this.veste === 'esploso' && chiuso ? 1 : 0; if (this.velo === v && this.esploso === e) return false
    const verso = (a: number, b: number, d: number) => subito ? b : a < b ? Math.min(b, a + dt / d) : Math.max(b, a - dt / d); this.velo = verso(this.velo, v, .7); const e0 = this.esploso; this.esploso = verso(e0, e, 1.6)
    uni.velo.value = T.MathUtils.smoothstep(this.velo, 0, 1); this.mat.velo(this.velo > 0); this.ombre()
    if (e0 !== this.esploso) this.stendi(); return true
  }
  /** Gli shader della trasparenza sono pronti? Finché non lo sono lo zaino resta pieno, senza bloccare la scena. */
  pronto = () => true
  private ombre() { for (const q of this.pelle) q.customDepthMaterial = this.velo > 0 ? this.dep : q.userData.ombra ?? (this.taglio && TAGLIABILE(q.material as T.Material) ? this.tagliata : undefined) }
  /** In sezione anche l'ombra è quella dello zaino tagliato. */
  sezione(si: boolean) { this.taglio = si; this.ombre() }
  /** Contorna l'oggetto scelto e, in rosso, ciò che va tolto prima; `solo`: soltanto ciò che va tolto. */
  segna(uid: string, pose: Posa[], solo = false) {
    for (const l of this.segni) { l.removeFromParent(); l.geometry.dispose(); l.material.dispose() } this.segni = []; const p = pose.find(q => q.uid === uid); this.scelto = p ? uid : ''; if (!p) return
    const linea = (q: Posa, colore: number) => { const g = this.c.cose.get(q.uid)?.g; if (!g) return; const d = this.m.oggetto(q.item).size.map(n => n / 1000 + .004) as Terna, b = new T.BoxGeometry(...d), e = new T.EdgesGeometry(b), l = new LineSegments2(new LineSegmentsGeometry().setPositions(e.attributes.position.array as Float32Array), new LineMaterial({ color: colore, linewidth: 2.5, depthTest: false, transparent: true })); b.dispose(); e.dispose(); l.renderOrder = 8; l.frustumCulled = false; g.add(l); this.segni.push(l) }
    if (!solo) linea(p, 0xffffff); for (const o of this.m.ostacoli(uid, pose)) linea(o, 0xff2a10)
  }
  /** Passi in ordine per riprendere un oggetto. */
  passi(p: Posa, pose: Posa[], nome: (id: string) => string) {
    const v = this.m.vano(p.zone), z = this.m.zaino, a = v.open.split('+').map(k => k === 'lid_180' && z.hinge.axis[0] ? tr('ribalta il pannello in avanti', 'fold the panel forward') : k === 'straps_off' && z.compressionStrapsY.length < 2 ? tr('sgancia la cinghia', 'unclip the strap') : tr(APRI, APRI_EN)[k] ?? k), o = this.m.ostacoli(p.uid, pose); return [...a, ...o.map(q => `${tr('togli', 'take out')} ${nome(q.item)}`), v.exit === '+Y' ? (v.frame === 'lid' || v.external ? tr('sfila verso l’alto', 'slide it up and out') : tr('sfila verso la maniglia', 'slide it out toward the handle')) : v.id === 'base' ? tr('tira verso di te', 'pull it toward you') : tr('solleva dal vano', 'lift it out')]
  }
}
/** Punti di ispezione: un pulsante per vano, tenuto sopra il suo centro. */
export class Punti {
  private p: { b: HTMLButtonElement; o: T.Object3D; c: T.Vector3 }[] = []; private v = new T.Vector3()
  constructor(private box: HTMLElement, c: Carico, m: Motore, scegli: (zona: string) => void) {
    box.replaceChildren(); for (const z of m.zaino.zones) { const b = document.createElement('button'); b.type = 'button'; const t = document.createElement('span'); t.textContent = voce(z.label); b.append(t); b.onclick = () => scegli(z.id); box.append(b); const q = new T.Matrix4().makeTranslation((z.min[0] + z.max[0]) / 2000, (z.min[1] + z.max[1]) / 2000, (z.min[2] + z.max[2]) / 2000); this.p.push({ b, o: c.nodo(z.frame), c: new T.Vector3().setFromMatrixPosition(c.nelNodo(z.id, q)) }) }
  }
  mostra(si: boolean) { this.box.hidden = !si }
  aggiorna(cam: T.Camera, w: number, h: number) { if (this.box.hidden) return; for (const { b, o, c } of this.p) { this.v.copy(c).applyMatrix4(o.matrixWorld).project(cam); b.style.transform = `translate(${((this.v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - this.v.y) / 2 * h).toFixed(1)}px)` } }
}

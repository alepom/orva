import * as T from 'three'
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Cinghie } from './cinghie'
import { gira, type Motore, type Posa, type Terna } from './motore'
import type { Materiali } from './materiali'
import { Aperture, durata, percorso } from './varchi'
/** Versi delle permutazioni, come in generatore/oggetti.py: rotazioni rigide, mai specchiate. */
const SEGNI: Record<string, Terna> = { xyz: [1, 1, 1], yxz: [-1, 1, 1], xzy: [1, -1, 1], zyx: [-1, 1, 1], yzx: [1, 1, 1], zxy: [1, 1, 1] }
const dolce = (k: number) => k * k * (3 - 2 * k), PASSO = .22
/** dentro: al suo posto. esce / entra: attraversa il varco (k da 0 a 1 e ritorno). vola: fuori, verso il varco nuovo. mano: segue il puntatore. via: sparisce. */
type Fase = 'dentro' | 'esce' | 'mano' | 'vola' | 'entra' | 'via'
interface Cosa { posa: Posa; g: T.Group; fase: Fase; k: number; u: number; attesa: number; dopo: Posa | 'mano' | 'via' | null; da: { p: T.Vector3; q: T.Quaternion }; tratto: number; scala: number; meta: { p: T.Vector3; q: T.Quaternion } | null }
export class Carico {
  cose = new Map<string, Cosa>(); readonly cinghie: Cinghie; private modelli = new Map<string, Promise<T.Object3D>>(); private lid0 = new T.Matrix4(); private tasche: { m: T.Mesh; zona: string }[] = []; private turno = 0; readonly varchi: Aperture
  /** Varco tenuto aperto perché lo si sta guardando, o perché un oggetto sta per entrarci. */
  tieni = ''; sopra = ''; /** Vero mentre lo zaino si sta aprendo: chi deve uscire o entrare aspetta. */
  attende: () => boolean = () => false
  /** Dove va, nel mondo, l'oggetto tenuto in mano. */
  readonly mano = { p: new T.Vector3(), q: new T.Quaternion() }
  /** Scostamento illustrativo della vista esplosa. */
  scarto: (p: Posa) => Terna | null = () => null
  constructor(private radice: T.Object3D, private gl: GLTFLoader, private mat: Materiali, private motore: Motore) {
    const n = (k: string) => radice.getObjectByName(k); this.cinghie = new Cinghie(motore.zaino, this.nodo('body'), n, mat.prendi('webbing')); radice.updateMatrixWorld(true)
    this.lid0.copy(this.nodo('bagRoot').matrixWorld).invert().multiply(this.nodo('lid').matrixWorld).invert()
    radice.traverse(o => { const m = o as T.Mesh; if (!m.isMesh || !m.morphTargetInfluences) return; const k = o.name + ' ' + (o.parent?.name ?? ''); for (const z of ['side_l', 'side_r']) if (k.includes(z)) this.tasche.push({ m, zona: z }) }); this.varchi = new Aperture(radice, motore.zaino.zones)
  }
  nodo(k: string) { const o = this.radice.getObjectByName(k); if (!o) throw new Error(`nodo assente: ${k}`); return o }
  private async modello(id: string) {
    let q = this.modelli.get(id); if (q) return q; const o = this.motore.oggetto(id)
    q = o.shape === 'misura' ? Promise.resolve().then(() => { const g = new T.Group(), s = o.size.map(n => n / 1000) as Terna, k = new T.Mesh(new RoundedBoxGeometry(...s, 5, Math.min(...s) * .12), this.mat.prendi('obj_leather')); const uv = k.geometry.attributes.uv as T.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(...o.size), uv.getY(i) * Math.max(...o.size)); g.add(k); return g }) : this.gl.loadAsync(`./modelli/oggetto-${id}.glb`).then(g => g.scene)
    q = q.then(async g => { g.traverse(x => { const m = x as T.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; if (!(m.material as T.MeshPhysicalMaterial).onBeforeCompile || (m.material as T.Material).name) m.material = this.mat.prendi((m.material as T.Material).name) }); await this.mat.pronte(); return g })
    q.catch(() => this.modelli.delete(id)); this.modelli.set(id, q); return q
  }
  /** Scarica in anticipo ciò che serve a una disposizione. */
  async prepara(pose: Posa[]) { await Promise.all([...new Set(pose.map(p => p.item))].map(i => this.modello(i))) }
  /** Scarica dei modelli e li raccoglie in un gruppo fuori scena, per prepararne gli shader prima che servano. */
  async anteprima(id: string[]) { const g = new T.Group(); for (const m of await Promise.all([...new Set(id)].map(i => this.modello(i)))) g.add(m.clone(true)); return g }
  dimentica(id: string) { this.modelli.delete(id) }
  private matrice(p: Posa) {
    const m = new T.Matrix4(), s = SEGNI[p.orientation], e = m.elements; [...p.orientation].forEach((k, i) => { for (let j = 0; j < 3; j++) e[j * 4 + i] = j === 'xyz'.indexOf(k) ? s[i] : 0 })
    const d = gira(this.motore.oggetto(p.item).size, p.orientation); return m.setPosition((p.min[0] + d[0] / 2) / 1000, (p.min[1] + d[1] / 2) / 1000, (p.min[2] + d[2] / 2) / 1000)
  }
  private padre(p: Posa) { return this.motore.vano(p.zone).frame === 'lid' ? this.nodo('lid') : this.nodo('body') }
  /** Dalle quote dello zaino chiuso al riferimento del nodo che porta il vano. */
  nelNodo(zona: string, m: T.Matrix4) { return this.motore.vano(zona).frame === 'lid' ? m.premultiply(this.lid0) : m }
  /** Posizione nel nodo che porta il vano, a qualunque punto del percorso. */
  private locale(p: Posa, k: number) {
    const b = this.motore.scatola(p), f = this.scarto(p), m = this.nelNodo(p.zone, this.matrice(p).premultiply(percorso(this.motore.vano(p.zone), b.min, b.max, k, this.varchi.custodia(p.zone)))); if (f) { m.elements[12] += f[0]; m.elements[13] += f[1]; m.elements[14] += f[2] } return m
  }
  /** Centro dell'oggetto quando sta al suo posto, nel mondo. */
  centro(uid: string) { const c = this.cose.get(uid)!, n = this.padre(this.destinazione(c)); return new T.Vector3().setFromMatrixPosition(this.locale(this.destinazione(c), 0)).applyMatrix4(n.matrixWorld) }
  private destinazione(c: Cosa) { return c.dopo && typeof c.dopo === 'object' ? c.dopo : c.posa }
  /** Dalle quote di progetto, in metri, al mondo: per il corpo o per il coperchio. */
  quoteMondo(frame: 'body' | 'lid') { const n = this.nodo(frame); n.updateWorldMatrix(true, false); return frame === 'lid' ? new T.Matrix4().multiplyMatrices(n.matrixWorld, this.lid0) : n.matrixWorld.clone() }
  /** Altezza del bordo del corpo nel mondo, a zaino disteso. */
  bordo() { const z = this.motore.zaino; return new T.Vector3(0, z.body.max[1] / 2000, (z.hinge.point[2] + 4) / 1000).applyMatrix4(this.quoteMondo('body')).y }
  /** Orientamento nel mondo di una posa: serve all'oggetto tenuto in mano. */
  verso(p: Posa) { return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().extractRotation(new T.Matrix4().multiplyMatrices(this.padre(p).matrixWorld, this.nelNodo(p.zone, this.matrice(p))))) }
  /** Porta la scena alla disposizione indicata; con `mosso` gli oggetti entrano ed escono dal loro varco. */
  async disponi(pose: Posa[], mosso: boolean) {
    const mio = ++this.turno; await this.prepara(pose); if (mio !== this.turno) return false
    const vivi = new Set(pose.map(p => p.uid)); let i = 0
    for (const [uid, c] of this.cose) if (!vivi.has(uid) && c.fase !== 'via') { if (!mosso) { c.g.removeFromParent(); this.cose.delete(uid) } else if (c.fase === 'dentro' || c.fase === 'entra' || c.fase === 'esce') { c.fase = 'esce'; c.dopo = 'via'; c.meta = null } else this.sparisci(c) }
    for (const p of [...pose].sort((a, b) => a.min[2] - b.min[2] || a.min[1] - b.min[1])) {
      let c = this.cose.get(p.uid)
      if (!c) { c = await this.crea(p); if (mosso) { c.fase = 'entra'; c.k = 1; c.scala = 0; c.attesa = i++ * PASSO } }
      else if (!mosso) { this.sposta(c, p); c.fase = 'dentro'; c.k = 0; c.scala = 1; c.dopo = null }
      else if (c.fase === 'mano' || c.fase === 'vola' || c.fase === 'via') this.decolla(c, p)
      else { const d = this.destinazione(c); if (d.zone === p.zone && d.orientation === p.orientation && d.min.every((n, j) => Math.abs(n - p.min[j]) < .01)) { if (c.dopo === 'via' || c.dopo === 'mano') { c.fase = 'entra'; c.dopo = null; c.meta = null } if (!c.dopo) c.posa = p } else { c.fase = 'esce'; c.dopo = p; c.meta = null } }
      this.metti(c)
    }
    if (!mosso) for (const z of Object.keys(this.varchi.w) as (keyof Aperture['w'])[]) this.varchi.w[z] = z === this.tieni ? 1 : 0
    this.cinghie.carico(pose.filter(p => p.zone === 'main').map(p => this.motore.scatola(p))); this.rifai(); this.forme(); return true
  }
  private async crea(p: Posa) { const m = await this.modello(p.item), g = new T.Group(); g.name = `cosa_${p.uid}`; g.add(m.clone(true)); const c: Cosa = { posa: p, g, fase: 'dentro', k: 0, u: 0, attesa: 0, dopo: null, da: { p: new T.Vector3(), q: new T.Quaternion() }, tratto: .4, scala: 1, meta: null }; this.padre(p).add(g); this.cose.set(p.uid, c); return c }
  private sposta(c: Cosa, p: Posa) { c.meta = null; const n = this.padre(p); if (c.g.parent !== n) n.attach(c.g); c.posa = p }
  /** Da dove si trova ora verso il varco del posto nuovo. */
  private decolla(c: Cosa, p: Posa) { c.g.updateWorldMatrix(true, false); const s = new T.Vector3(); c.g.matrixWorld.decompose(c.da.p, c.da.q, s); this.sposta(c, p); c.dopo = null; c.fase = 'vola'; c.k = 1; c.u = 0; c.tratto = T.MathUtils.clamp(c.da.p.distanceTo(this.fuori(c).p) * 1.1, .22, .7) }
  /** Porta fuori un oggetto e lo lascia in un punto della scena, che poi segue lo zaino se gira. */
  esponi(uid: string, w: { p: T.Vector3; q: T.Quaternion }) { const c = this.cose.get(uid); if (!c) return; this.radice.updateWorldMatrix(true, false); c.meta = { p: this.radice.worldToLocal(w.p.clone()), q: this.radice.getWorldQuaternion(new T.Quaternion()).invert().multiply(w.q) }; if (c.fase === 'mano') this.parti(c); else { c.fase = 'esce'; c.dopo = 'mano' } }
  /** Rimette al suo posto un oggetto portato fuori con `esponi`. */
  rientra(uid: string) { const c = this.cose.get(uid); if (c && c.fase !== 'dentro') this.decolla(c, c.posa) }
  /** Fermo: al suo posto, oppure nel punto in cui è stato esposto. */
  arrivato(uid: string) { const c = this.cose.get(uid); return !c || c.fase === 'dentro' || c.fase === 'mano' && !!c.meta && c.u >= 1 }
  private parti(c: Cosa) { c.g.updateWorldMatrix(true, false); c.g.matrixWorld.decompose(c.da.p, c.da.q, new T.Vector3()); c.u = 0; c.tratto = T.MathUtils.clamp(c.da.p.distanceTo(this.radice.localToWorld(c.meta!.p.clone())) * 1.9, .5, 1.1) }
  private sparisci(c: Cosa) { c.g.updateWorldMatrix(true, false); c.g.matrixWorld.decompose(c.da.p, c.da.q, new T.Vector3()); c.fase = 'via'; c.u = 0; c.dopo = null }
  private fuori(c: Cosa) { const m = new T.Matrix4().multiplyMatrices(c.g.parent!.matrixWorld, this.locale(c.posa, 1)), p = new T.Vector3(), q = new T.Quaternion(); m.decompose(p, q, new T.Vector3()); return { p, q } }
  /** Prende in mano un oggetto già nello zaino, che esce dal suo varco, o uno nuovo. */
  async afferra(p: Posa, subito: boolean) {
    let c = this.cose.get(p.uid); if (c) c.meta = null; if (!c) { c = await this.crea(p); c.fase = 'mano'; c.scala = 0; this.nelMondo(c, this.mano.p, this.mano.q) } else if (subito || c.fase === 'vola' || c.fase === 'via') { c.fase = 'mano'; c.dopo = null } else { c.fase = 'esce'; c.dopo = 'mano' }
    this.metti(c)
  }
  /** Toglie dalla scena un oggetto nuovo lasciato fuori dallo zaino. */
  lascia(uid: string) { const c = this.cose.get(uid); if (c) this.sparisci(c) }
  private nelMondo(c: Cosa, p: T.Vector3, q: T.Quaternion) { const n = c.g.parent!, qn = n.getWorldQuaternion(new T.Quaternion()).invert(); c.g.position.copy(n.worldToLocal(p.clone())); c.g.quaternion.copy(q).premultiply(qn) }
  private metti(c: Cosa) {
    if (c.fase === 'vola') { const f = this.fuori(c), k = dolce(c.u), p = c.da.p.clone().lerp(f.p, k); p.y += .06 * Math.sin(Math.PI * k) * Math.min(1, c.tratto * 2); this.nelMondo(c, p, c.da.q.clone().slerp(f.q, k)) }
    else if (c.fase !== 'mano' && c.fase !== 'via') { const s = new T.Vector3(); this.locale(c.posa, dolce(c.k)).decompose(c.g.position, c.g.quaternion, s) }
    c.g.scale.setScalar(Math.max(1e-4, dolce(c.scala))); c.g.visible = c.scala > 0
  }
  rifai() { for (const c of this.cose.values()) this.metti(c) }
  /** Le tasche elastiche si allargano mentre l'oggetto entra; quella alta si gonfia. */
  private forme() {
    const v: Record<string, Record<string, number>> = { side_l: {}, side_r: {} }; let piena = 0
    for (const c of this.cose.values()) { if (c.fase !== 'dentro' && c.fase !== 'esce' && c.fase !== 'entra') continue; const k = dolce(c.k); if (c.posa.zone === 'top') piena = Math.max(piena, 1 - T.MathUtils.smoothstep(k, .3, .75)); const z = v[c.posa.zone]; if (z) z[c.posa.item] = Math.max(z[c.posa.item] ?? 0, 1 - dolce(Math.min(1, k * 1.3))) }
    for (const { m, zona } of this.tasche) { const d = m.morphTargetDictionary ?? {}; for (const k in d) m.morphTargetInfluences![d[k]] = v[zona][k] ?? 0 } this.varchi.forma(piena)
  }
  /** Qualcosa sta ancora entrando, uscendo o volando? */
  get inMoto() { for (const c of this.cose.values()) if (c.fase !== 'dentro') return true; return false }
  /** Avanza i movimenti; vero finché qualcosa si sposta. */
  passo(dt: number) {
    const chiesti = new Set([this.tieni, this.sopra]); for (const c of this.cose.values()) if (!this.attende() && (c.fase === 'esce' || c.fase === 'entra' || c.fase === 'vola')) chiesti.add(c.posa.zone)
    const ferma = this.attende(), via = [...this.cose.values()].some(c => c.fase === 'via' || c.fase === 'esce' && c.dopo === 'via')   // prima esce il carico vecchio, poi entra il nuovo
    let vivo = this.varchi.passo(chiesti, dt); if (vivo) this.rifai()
    for (const [uid, c] of this.cose) {
      if (c.fase === 'dentro') continue; if (c.fase === 'entra' && c.scala === 0 && (ferma || via) || c.fase === 'esce' && c.k === 0 && ferma) { vivo = true; continue } let mosso = c.fase !== 'mano'; if (c.attesa > 0 || mosso) vivo = true; if (c.attesa > 0) { c.attesa -= dt; continue }
      const apri = this.varchi.pronto(c.posa.zone); if (c.fase !== 'via' && c.scala < 1) c.scala = Math.min(1, c.scala + dt / .2)
      switch (c.fase) {
        case 'esce': if (c.k > 0 || apri) c.k = Math.min(1, c.k + dt / durata(c.posa.zone)); if (c.k >= 1) { const d = c.dopo; if (d === 'mano') { c.fase = 'mano'; c.dopo = null; if (c.meta) this.parti(c) } else if (d && d !== 'via') this.decolla(c, d); else this.sparisci(c) } break
        case 'entra': if (c.k < 1 || apri) c.k = Math.max(0, c.k - dt / durata(c.posa.zone)); if (c.k <= 0) c.fase = 'dentro'; break
        case 'vola': c.u = Math.min(1, c.u + dt / c.tratto); if (c.u >= 1) { c.fase = 'entra'; c.k = 1 } break
        case 'mano': if (c.meta) { if (c.u >= 1) continue; c.u = Math.min(1, c.u + dt / c.tratto); const k = dolce(c.u), p = c.da.p.clone().lerp(this.radice.localToWorld(c.meta.p.clone()), k); p.y += .10 * Math.sin(Math.PI * k); mosso = true; this.nelMondo(c, p, c.da.q.clone().slerp(this.radice.getWorldQuaternion(new T.Quaternion()).multiply(c.meta.q), k)); break } { c.g.updateWorldMatrix(true, false); const p = c.g.getWorldPosition(new T.Vector3()), q = c.g.getWorldQuaternion(new T.Quaternion()), a = 1 - Math.exp(-dt * 16); if (c.scala >= 1 && p.distanceTo(this.mano.p) < 2e-4 && q.angleTo(this.mano.q) < 1e-3) continue; mosso = true; this.nelMondo(c, p.lerp(this.mano.p, a), q.slerp(this.mano.q, a)); break }
        case 'via': c.scala = Math.max(0, c.scala - dt / .22); if (c.scala <= 0) { c.g.removeFromParent(); this.cose.delete(uid); continue } break
      }
      vivo ||= mosso; this.metti(c)
    }
    if (vivo) this.forme(); return vivo
  }
}

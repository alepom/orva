import * as T from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Carico } from './carico'
import type { Ispezione } from './ispezione'
import { tr } from './lingua'
import type { Motore, Posa, Terna } from './motore'
import { Passaggi, soglia, type Sosta } from './passaggi'
import { percorso } from './varchi'
/** Istante dell'apertura in cui il coperchio è socchiuso: denti separati, cinghie ancora chiuse. */
export const VARCO = 64 / 30
export type Fase = 'fuori' | 'avvicina' | 'dentro' | 'esce' | 'sezione'
interface Meta { id: string; nome: string; uid?: string }
export interface Uso {
  camera: T.PerspectiveCamera; tela: HTMLCanvasElement; cose: Carico; motore: Motore; esame: Ispezione; radice: T.Object3D; fermo: boolean
  pose(): Posa[]; nome(p: Posa): string; col(p: Posa): string
  /** Socchiude lo zaino e lo gira verso il sole; per la sezione lo distende chiuso. */
  prepara(come: 'dentro' | 'sezione'): void
  /** Lo zaino e la camera sono arrivati? */
  pronto(): boolean
  /** Riporta zaino e camera dov'erano prima di entrare. */
  torna(): void
  sezione(si: boolean): void; recupera(uid: string): void; toccato(forma?: boolean): void
}
const $ = (id: string) => document.getElementById(id)!, dolce = (k: number) => k * k * (3 - 2 * k), SU = new T.Vector3(0, 1, 0)
/** «Entra nello zaino»: la camera passa dalla zip socchiusa e si muove solo dove c'è posto. */
export class Visita {
  fase: Fase = 'fuori'; /** quanto si è dentro, da 0 a 1: regola luce, sfondo e aria */ dentro = 0
  private pas: Passaggi | null = null; private W = new T.Matrix4(); private mete: Meta[] = []; private qui = ''; private dove: Terna = [0, 0, 0]; private linea: Line2; private punta: T.Mesh; private mostra = false; private dopo: (() => void) | null = null
  private volo: { c: T.CatmullRomCurve3 | null; t: number; d: number; ya: number; yb: number; pa: number; pb: number; fa: number; fb: number; fine: () => void } | null = null
  private yaw = 0; private pitch = 0; private yaw2 = 0; private pitch2 = 0; private fov2 = 58; private dita = new Map<number, [number, number]>(); private giu: [number, number, number] | null = null; private raggio = new T.Raycaster(); private daFuoco = false; private fissa = 0
  constructor(private u: Uso) {
    const m = new LineMaterial({ color: 0xffffff, linewidth: 4, depthTest: false, transparent: true, dashed: true, dashSize: .008, gapSize: .005 }); this.linea = new Line2(new LineGeometry(), m); this.linea.renderOrder = 9; this.linea.frustumCulled = false
    this.punta = new T.Mesh(new T.ConeGeometry(.006, .014, 24), new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true })); this.punta.renderOrder = 9
    $('visita-esci').onclick = () => this.esci(); const t = u.tela
    t.addEventListener('pointerdown', e => { if (this.fase === 'sezione') this.giu = [e.clientX, e.clientY, performance.now()]; if (!this.libero) return; this.dita.set(e.pointerId, [e.clientX, e.clientY]); t.setPointerCapture(e.pointerId); this.giu = this.dita.size === 1 ? [e.clientX, e.clientY, performance.now()] : null })
    t.addEventListener('pointermove', e => {
      const a = this.dita.get(e.pointerId); if (!a || !this.libero) return; const q = [...this.dita.values()], k = 2 * Math.tan(u.camera.fov * Math.PI / 360) / u.camera.zoom / t.clientHeight, prima = q.length === 2 ? Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]) : 0, dx = e.clientX - a[0], dy = e.clientY - a[1]; a[0] = e.clientX; a[1] = e.clientY
      if (q.length === 2) this.stringi(prima / Math.max(1, Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1]))); else { this.yaw2 += dx * k; this.pitch2 = T.MathUtils.clamp(this.pitch2 + dy * k, -1.45, 1.45) } })
    const via = (e: PointerEvent) => { if (!this.dita.delete(e.pointerId) && this.fase !== 'sezione') return; const g = this.giu; this.giu = null; if (e.type === 'pointerup' && g && Math.hypot(e.clientX - g[0], e.clientY - g[1]) < 6 && performance.now() - g[2] < 600) { const c = this.colpito(e.clientX, e.clientY); if (c) this.va(c) } }; t.addEventListener('pointerup', via); t.addEventListener('pointercancel', via)
    t.addEventListener('wheel', e => { if (this.fase === 'fuori') return; e.preventDefault(); e.stopImmediatePropagation(); if (this.libero) this.stringi(Math.exp(e.deltaY * .0011)) }, { passive: false, capture: true })
    addEventListener('keydown', e => {
      if (this.fase === 'fuori') return; if (e.key === 'Escape') { e.preventDefault(); return this.esci() } if (!this.libero || (e.target as HTMLElement).closest('button') && !e.key.startsWith('Arrow')) return; const p = .11
      if (e.key === 'ArrowLeft') this.yaw2 += p; else if (e.key === 'ArrowRight') this.yaw2 -= p; else if (e.key === 'ArrowUp') this.pitch2 = Math.min(1.45, this.pitch2 + p); else if (e.key === 'ArrowDown') this.pitch2 = Math.max(-1.45, this.pitch2 - p); else if (e.key === '+' || e.key === '=') this.stringi(.9); else if (e.key === '-') this.stringi(1.11); else return; e.preventDefault() })
  }
  get attiva() { return this.fase !== 'fuori' }
  /** La camera è guidata da qui, non dai comandi della vista esterna. */
  get guida() { return !!this.volo || this.fase === 'dentro' }
  private get soglia() { return soglia(this.u.motore.zaino) }
  private get libero() { return this.fase === 'dentro' && !this.volo }
  private stringi(k: number) { this.fov2 = T.MathUtils.clamp(this.fov2 * k, 22, 72) }
  private mondo(p: Terna) { return new T.Vector3(p[0] / 1000, p[1] / 1000, p[2] / 1000).applyMatrix4(this.W) }
  private angoli(da: T.Vector3, a: T.Vector3) { const d = a.clone().sub(da).normalize(); return [Math.atan2(-d.x, -d.z), Math.asin(T.MathUtils.clamp(d.y, -1, 1))] as const }
  private punta2() { const c = this.u.camera; c.quaternion.setFromEuler(new T.Euler(this.pitch, this.yaw, 0, 'YXZ')) }

  entra(sezione = this.u.fermo) {
    if (this.attiva) return; const { pose, nome } = this.u; this.mete = [{ id: 'panoramica', nome: tr('Tutto l’interno', 'The whole interior') }, ...pose().filter(p => !this.u.motore.vano(p.zone).external).map(p => ({ id: p.uid, uid: p.uid, nome: nome(p) })), { id: 'apertura', nome: tr('La zip', 'The zipper') }]
    this.mostra = false; this.pas = null; document.body.classList.add('visita'); $('visita').hidden = false; this.bottoni(); this.scrivi(''); $('visita-esci').focus({ preventScroll: true })
    if (sezione) return this.taglia(this.u.fermo ? tr('Hai chiesto meno movimento: ecco lo zaino in sezione, a camera ferma.', 'You asked for less motion: here’s the backpack cut open, with a still camera.') : ''); this.fase = 'avvicina'; this.u.prepara('dentro')
  }
  /** Vista equivalente a camera ferma: lo zaino tagliato di lato. */
  private taglia(testo: string, uid = '') { this.togliSegni(); this.fase = 'sezione'; this.volo = null; this.qui = uid; this.nota = testo; this.u.sezione(true); this.u.prepara('sezione'); this.bottoni(); this.racconta(); if (uid) this.dopo = () => this.segna(uid); this.u.toccato(true) }
  private nota = ''
  /** Va a una meta: da dentro se c'è un punto libero da cui si vede, altrimenti in sezione. */
  va(id: string) {
    const p = this.u.pose().find(q => q.uid === id); this.nota = ''
    if (this.fase === 'sezione') { if (!p) return this.rientra(id); this.qui = id; this.segna(id); this.bottoni(); this.racconta(); return }
    if (this.fase !== 'dentro' || !this.pas) return; if (this.qui === id && p) { this.mostra = !this.mostra; this.mostra ? this.segna(id) : this.togliSegni(); this.racconta(); return }
    const s = this.cerca(id); if (!s) return this.taglia(p?.zone === 'top' ? tr('Sta nella tasca alta, che è chiusa: da dentro non si vede, quindi ecco la sezione.', 'It’s in the top pocket, which is closed: you can’t see it from inside, so here’s the cutaway.') : p && /notebook|tablet/.test(p.zone) ? tr('Da dentro la custodia lo nasconde: ecco la sezione.', 'From inside, the sleeve hides it: here’s the cutaway.') : tr('Fra gli oggetti non c’è un punto libero da cui vederlo: ecco la sezione.', 'There’s no free spot among the items to see it from: here’s the cutaway.'), id)
    this.togliSegni(); this.qui = id; this.bottoni(); this.racconta(); this.parti(s, () => { if (this.mostra && p) this.segna(id) })
  }
  private cerca(id: string): Sosta | null { const a = this.pas!; return id === 'panoramica' ? a.panoramica(this.dove) : id === 'apertura' ? a.apertura(this.dove) : a.verso(id, this.dove) }
  private rientra(id = 'panoramica') { this.togliSegni(); this.u.sezione(false); this.fase = 'avvicina'; this.qui = ''; this.prima = id; this.nota = ''; this.bottoni(); this.racconta(); this.u.prepara('dentro') }
  private prima = 'panoramica'
  /** Volo lungo il percorso libero, girando lo sguardo verso la meta. */
  private parti(s: Sosta, fine: () => void, da?: T.Vector3) {
    const c = this.u.camera, v = s.via.map(p => this.mondo(p)); if (da) v.unshift(da); const ultimo = v[v.length - 1], [y, p] = this.angoli(ultimo, this.mondo(s.verso)); let l = 0; for (let i = 1; i < v.length; i++) l += v[i].distanceTo(v[i - 1])
    if (!this.guida) { const e = new T.Euler().setFromQuaternion(c.quaternion, 'YXZ'); this.yaw = e.y; this.pitch = e.x } const giro = Math.atan2(Math.sin(y - this.yaw), Math.cos(y - this.yaw)), curva = this.curva(v)
    const q = s.fuoco && this.mondo(s.fuoco).distanceTo(ultimo); this.dove = s.p; this.fov2 = 58; this.volo = { c: l > .002 ? curva : null, t: 0, d: this.u.fermo ? .001 : T.MathUtils.clamp(l / .17, Math.max(.7, Math.abs(giro) / 1.5), 3.5), ya: this.yaw, yb: this.yaw + giro, pa: this.pitch, pb: p, fa: c.fov, fb: 58, fine: () => { this.fissa = q ?? 0; fine() } }
  }
  /** Curva morbida se resta nello spazio libero, altrimenti sempre più aderente alla spezzata. */
  private curva(v: T.Vector3[]) {
    const inv = this.W.clone().invert(); for (const k of [.5, .25, .1, 0]) { const c = new T.CatmullRomCurve3(v, false, 'catmullrom', k); let ok = true; for (let i = 0; i <= 90 && ok; i++) { const q = c.getPointAt(i / 90).applyMatrix4(inv).multiplyScalar(1000); if (q.x < 300 && this.pas!.distanza([q.x, q.y, q.z]) < 11) ok = false } if (ok || k === 0) return c } return null }
  private fuori: T.Vector3 | null = null
  esci(poi?: () => void) {
    if (!this.attiva || this.fase === 'esce') return; this.togliSegni(); this.dita.clear(); const fine = () => { this.fase = 'fuori'; this.volo = null; this.u.sezione(false); document.body.classList.remove('visita'); $('visita').hidden = true; this.u.torna(); poi?.(); if (!poi) $('entra').focus({ preventScroll: true }) }
    if (this.fase !== 'dentro' || this.u.fermo || !this.pas || !this.fuori) return fine(); const v = this.pas.percorso(this.dove, this.soglia); if (!v) return fine(); this.fase = 'esce'; const f = this.fuori, inv = f.clone().applyMatrix4(this.W.clone().invert()).multiplyScalar(1000)
    const e = this.mondo([0, this.u.motore.zaino.body.max[1] / 2 - 5, this.u.motore.zaino.hinge.point[2] - 10]), [y, p] = this.angoli(f, e), l = v.reduce((n, q, i) => i ? n + this.mondo(q).distanceTo(this.mondo(v[i - 1])) : 0, 0) + f.distanceTo(this.mondo(this.soglia)), g = Math.atan2(Math.sin(y - this.yaw), Math.cos(y - this.yaw)), c = this.u.camera
    this.volo = { c: this.curva([...v.map(q => this.mondo(q)), new T.Vector3(inv.x, inv.y, inv.z).multiplyScalar(.001).applyMatrix4(this.W)]), t: 0, d: T.MathUtils.clamp(l / .5, 1.1, 2.2), ya: this.yaw, yb: this.yaw + g, pa: this.pitch, pb: p, fa: c.fov, fb: this.fovFuori, fine }
  }
  private fovFuori = 40
  /** Ogni fotogramma; vero se qualcosa si è mosso. */
  passo(dt: number) {
    const { u } = this, c = u.camera; if (this.dopo && u.pronto()) { const f = this.dopo; this.dopo = null; f() }
    if (this.fase === 'avvicina' && !this.volo && u.pronto()) {
      u.radice.updateMatrixWorld(true); this.W = u.cose.quoteMondo('body'); const a = this.W.clone().invert().multiply(u.cose.quoteMondo('lid')).elements; this.pas = new Passaggi(u.motore, u.pose(), u.motore.zaino.hinge.axis[0] ? Math.atan2(a[6], a[5]) : Math.atan2(a[2], a[0])); this.dove = this.soglia; const s = this.pas.praticabile ? this.cerca(this.prima) ?? this.cerca('panoramica') : null
      if (!s) { this.taglia(tr('Lo zaino è troppo pieno per passare fra gli oggetti: ecco la sezione.', 'The backpack is too full to move between the items: here’s the cutaway.')); return true }
      this.fuori = c.position.clone(); this.fovFuori = c.fov; this.qui = this.prima; this.prima = 'panoramica'; this.bottoni(); this.racconta(); this.parti(s, () => { this.fase = 'dentro' }, this.fuori) }
    const k0 = this.dentro, v = this.volo
    if (v) {
      v.t = Math.min(1, v.t + dt / v.d); const k = dolce(v.t), g = dolce(Math.min(1, this.fase === 'esce' ? T.MathUtils.clamp((v.t - .12) / .7, 0, 1) : v.t * 1.08)); if (v.c) c.position.copy(v.c.getPointAt(k)); this.yaw = this.yaw2 = v.ya + (v.yb - v.ya) * g; this.pitch = this.pitch2 = v.pa + (v.pb - v.pa) * g; c.fov = v.fa + (v.fb - v.fa) * k; c.updateProjectionMatrix(); this.punta2()
      if (v.t >= 1) { this.volo = null; v.fine() } this.daFuoco = true }
    else if (this.fase === 'dentro') {
      const a = u.fermo ? 1 : 1 - Math.exp(-dt * 14), dy = this.yaw2 - this.yaw, dp = this.pitch2 - this.pitch, df = this.fov2 - c.fov; if (Math.abs(dy) + Math.abs(dp) + Math.abs(df) * .02 > 2e-4) { this.yaw += dy * a; this.pitch += dp * a; c.fov += df * a; c.updateProjectionMatrix(); this.punta2(); this.daFuoco = true; return true } }
    if (this.guida) { const x = c.position.clone().applyMatrix4(this.W.clone().invert()).x * 1000; this.dentro = T.MathUtils.clamp(1 - (x - u.motore.zaino.body.max[0] + 30) / 260, 0, 1) } else this.dentro = 0
    return !!v || k0 !== this.dentro
  }
  /** Distanza da mettere a fuoco, cercata una volta sola quando lo sguardo si ferma. */
  fuoco(): number | null { if (!this.daFuoco || this.volo) return null; this.daFuoco = false; if (this.fissa) { const d = this.fissa; this.fissa = 0; return d } const c = this.u.camera; c.updateMatrixWorld(); let m = Infinity; for (const [x, y] of [[0, 0], [.12, 0], [-.12, 0], [0, .12], [0, -.12]]) { this.raggio.setFromCamera(new T.Vector2(x, y), c); const q = this.raggio.intersectObject(this.u.radice, true).find(h => (h.object as T.Mesh).isMesh && ((h.object as T.Mesh).material as T.Material).colorWrite && !(h.object as unknown as { isLine2?: boolean }).isLine2 && h.object !== this.punta); if (q) { m = q.distance; break } } return T.MathUtils.clamp(m, .05, .6) }
  private colpito(x: number, y: number) {
    const k = this.u.tela.getBoundingClientRect(); this.raggio.setFromCamera(new T.Vector2((x - k.left) / k.width * 2 - 1, 1 - (y - k.top) / k.height * 2), this.u.camera); let id = '', d = Infinity; const v = new T.Vector3()
    for (const [uid, c] of this.u.cose.cose) { if (!this.mete.some(q => q.uid === uid)) continue; const s = this.u.motore.oggetto(c.posa.item).size, m = c.g.matrixWorld, r = this.raggio.ray.clone().applyMatrix4(m.clone().invert()), b = new T.Box3(new T.Vector3(...s).multiplyScalar(-.0005), new T.Vector3(...s).multiplyScalar(.0005)); if (r.intersectBox(b, v)) { const n = v.applyMatrix4(m).distanceTo(this.raggio.ray.origin); if (n < d) { d = n; id = uid } } } return id }
  private togliSegni() { this.u.esame.segna('', this.u.pose()); this.linea.removeFromParent(); this.punta.removeFromParent(); this.u.toccato() }
  /** Contorna l'oggetto, in rosso ciò che lo copre, e traccia la strada per uscire. */
  private segna(uid: string) {
    this.togliSegni(); const { u } = this, p = u.pose().find(q => q.uid === uid); if (!p) return; const sez = this.fase === 'sezione'; u.esame.segna(uid, u.pose(), !sez); const b = u.motore.scatola(p), m = u.motore.vano(p.zone), n = u.cose.nodo(m.frame), c = new T.Vector3((b.min[0] + b.max[0]) / 2000, (b.min[1] + b.max[1]) / 2000, (b.min[2] + b.max[2]) / 2000), g = new T.Matrix4(), v: T.Vector3[] = []
    for (let i = 0; i <= 24; i++) v.push(c.clone().applyMatrix4(u.cose.nelNodo(p.zone, percorso(m, b.min, b.max, i / 24 * (sez ? .8 : .36), 0).premultiply(g)))); this.linea.geometry.dispose(); this.linea.geometry = new LineGeometry().setPositions(v.flatMap(q => [q.x, q.y, q.z])); this.linea.computeLineDistances(); this.punta.position.copy(v[24]); this.punta.quaternion.setFromUnitVectors(SU, v[24].clone().sub(v[22]).normalize()); n.add(this.linea, this.punta); u.toccato()
  }
  private bottoni() {
    const f = (document.activeElement as HTMLElement | null)?.dataset.meta; $('visita-mete').replaceChildren(...this.mete.filter(m => this.fase !== 'sezione' || m.uid).map(m => { const b = document.createElement('button'); b.type = 'button'; b.dataset.meta = m.id; b.textContent = m.nome; b.setAttribute('aria-pressed', String(m.id === this.qui)); b.onclick = () => this.va(m.id); return b }))
    const riga = $('visita-mete'), ora = riga.querySelector<HTMLElement>('[aria-pressed="true"]'); if (ora) riga.scrollLeft = ora.offsetLeft - (riga.clientWidth - ora.offsetWidth) / 2
    if (f) $('visita-mete').querySelector<HTMLElement>(`[data-meta="${CSS.escape(f)}"]`)?.focus()
  }
  private scrivi(t: string, azioni: [string, () => void, boolean?][] = []) { const s = document.createElement('p'); s.textContent = t; const d = document.createElement('div'); for (const [n, f, premuto] of azioni) { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; if (premuto !== undefined) b.setAttribute('aria-pressed', String(premuto)); b.onclick = f; d.append(b) } $('visita-testo').replaceChildren(...(t ? [s] : []), ...(azioni.length ? [d] : [])) }
  private racconta() {
    const { u } = this, p = u.pose().find(q => q.uid === this.qui), n = this.nota ? this.nota + ' ' : '', sez = this.fase === 'sezione', torna: [string, () => void][] = this.pas?.praticabile === false ? [] : [[tr('Guarda da dentro', 'Look from inside'), () => this.rientra()]]
    if (!p) return this.scrivi(sez ? n + tr('Scegli un oggetto per vedere che cosa lo copre e da che parte esce.', 'Pick an item to see what covers it and which way it comes out.') : this.fase === 'avvicina' && !this.qui ? '' : tr('Trascina per guardarti attorno. Tocca un oggetto per andarci vicino.', 'Drag to look around. Tap an item to get closer.'), sez ? torna : u.pose().length ? [[tr('Vedi in sezione', 'See the cutaway'), () => this.taglia('')]] : [])
    const o = u.motore.ostacoli(p.uid, u.pose()).map(q => u.col(q)), t = o.length ? tr(`Per prendere ${u.col(p)} devi prima togliere ${o.join(o.length > 2 ? ', ' : ' e ')}.`, `To get ${u.col(p)} you first need to take out ${o.join(o.length > 2 ? ', ' : ' and ')}.`) : tr(`Per prendere ${u.col(p)} non devi togliere altro.`, `You can get ${u.col(p)} without taking anything else out.`)
    this.scrivi(n + t, [...(sez ? [] : [[this.mostra ? tr('Nascondi il percorso', 'Hide the path') : tr('Mostra il percorso', 'Show the path'), () => this.va(p.uid)] as [string, () => void]]), [tr('Come lo recupero?', 'How do I get it?'), () => this.esci(() => u.recupera(p.uid))], ...(sez ? torna : [[tr('Vedi in sezione', 'See the cutaway'), () => this.taglia('', p.uid)] as [string, () => void]])])
  }
}

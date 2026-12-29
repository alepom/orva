import * as T from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { Carico } from './carico'
import { gira, type Motore, type Posa, type Terna, type Zaino } from './motore'
import { tr } from './lingua'
import { col, dove } from './pannello'

/** Bocche viste da sopra a zaino aperto: rettangolo X, Y e quota Z del piano su cui si legge il puntatore, in mm. */
interface Bocca { vani: string[]; frame: 'body' | 'lid'; x: [number, number]; y: [number, number]; z: number }
function bocche(z: Zaino): Bocca[] {
  const [W, H] = z.body.max, c = z.hinge.point[2], v = (id: string) => z.zones.find(q => q.id === id), rete = v('organizer')!, alta = v('top'), basso = v('base'), su = rete.max[1] + 32, x: [number, number] = [2 - W, W - 2], lx: [number, number] = [10 - W, W - 10]
  const o: Bocca[] = [{ vani: ['main', 'notebook', 'tablet'], frame: 'body', x, y: [basso ? basso.max[1] + 2 : 2, H - 2], z: c - 10 }, { vani: ['side_r'], frame: 'body', x: [W, W + 102], y: [0, 330], z: 56 }, { vani: ['organizer'], frame: 'lid', x: lx, y: [basso ? basso.max[1] : 2, alta ? su : H - 10], z: rete.min[2] - 14 }]
  if (basso) o.push({ vani: ['base', 'notebook', 'tablet'], frame: 'body', x, y: [2, basso.max[1] + 2], z: c - 10 }); if (alta) o.push({ vani: ['top'], frame: 'lid', x: lx, y: [su, H - 10], z: c + 30 }); return o
}
interface Uso {
  tela: HTMLCanvasElement; camera: T.PerspectiveCamera; oc: OrbitControls; cose: Carico; motore: Motore; scena: T.Scene
  pose(): Posa[]; aperto(): boolean; fermo(): boolean; subito: boolean; nuovo(id: string): string
  /** Chiede di aprire lo zaino; falso se non può. */
  apri(): boolean
  messo(n: Posa[]): void; tolto(uid: string): void; annullato(): void; daSolo(id: string): void; avvisa(t: string): void; toccato(): void
  /** Clic senza trascinare: su un oggetto, oppure su una bocca vuota. */
  clic(uid: string | null, vano: string | null): void
}
interface Presa { uid: string; item: string; da: Posa | null; id: number; x0: number; y0: number; x: number; y: number; mossa: boolean; verso: string; posto: Posa | null; dentro: boolean; tela: boolean; mouse: boolean }

/** Trascinamento degli oggetti: dalla scena, o dalla riga dell'elenco. Il contorno mostra dove l'oggetto finirà davvero. */
export class Trascina {
  private p: Presa | null = null; private raggio = new T.Raycaster(); private guida = document.getElementById('guida')!; private sagoma: LineSegments2; private velo: T.Mesh; private firma = ''; private visto = ''
  constructor(private u: Uso) {
    this.velo = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .16, depthTest: false, depthWrite: false })); this.velo.renderOrder = 7
    const e = new T.EdgesGeometry(this.velo.geometry); this.sagoma = new LineSegments2(new LineSegmentsGeometry().setPositions(e.attributes.position.array as Float32Array), new LineMaterial({ color: 0xffffff, linewidth: 2.5, depthTest: false, transparent: true })); e.dispose(); this.sagoma.renderOrder = 8; this.sagoma.frustumCulled = this.sagoma.visible = this.velo.visible = false; u.scena.add(this.velo, this.sagoma)
    const { tela } = u
    tela.addEventListener('pointerdown', e => {
      if (e.button || this.p) return; const k = this.colpito(e); this.p = null; if (!k) { this.vuoto = [e.clientX, e.clientY]; return } this.vuoto = null; e.stopImmediatePropagation()
      const da = u.pose().find(q => q.uid === k)!; this.inizia(e, { uid: k, item: da.item, da, verso: da.orientation })
    }, { capture: true })
    tela.addEventListener('pointerup', e => { const v = this.vuoto; this.vuoto = null; if (v && Math.hypot(e.clientX - v[0], e.clientY - v[1]) < 5) { const b = u.aperto() ? this.bocca(e.clientX, e.clientY) : null; u.clic(null, b?.b.vani[0] ?? null) } })
    tela.addEventListener('pointermove', e => { if (!this.p && !e.buttons && e.pointerType === 'mouse') tela.style.cursor = this.colpito(e) ? 'pointer' : '' })
    document.getElementById('oggetti')!.addEventListener('pointerdown', e => {
      const r = (e.target as HTMLElement).closest<HTMLElement>('.riga'), id = r?.closest<HTMLElement>('li')?.dataset.id; if (!id || e.button || this.p || e.pointerType === 'touch' || (e.target as HTMLElement).closest('button')) return
      if (u.pose().filter(q => q.item === id).length >= 3) return; this.inizia(e, { uid: '', item: id, da: null, verso: u.motore.oggetto(id).orientations[0] })
    })
    addEventListener('pointermove', e => { if (e.pointerId === this.p?.id) this.muovi(e) }); addEventListener('pointerup', e => { if (e.pointerId === this.p?.id) this.lascia() }); addEventListener('pointercancel', e => { if (e.pointerId === this.p?.id) this.annulla() }); addEventListener('blur', () => this.annulla())
    addEventListener('keydown', e => { const p = this.p; if (!p?.mossa) return; if (e.key === 'Escape') { e.preventDefault(); this.annulla() } else if (e.key.toLowerCase() === 'r') { e.preventDefault(); const o = u.motore.oggetto(p.item).orientations; p.verso = o[(o.indexOf(p.verso) + 1) % o.length]; this.firma = ''; this.passo() } }, { capture: true })
  }
  private vuoto: number[] | null = null
  get attivo() { return !!this.p?.mossa }
  private inizia(e: PointerEvent, q: Pick<Presa, 'uid' | 'item' | 'da' | 'verso'>) { this.p = { ...q, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mossa: false, posto: null, dentro: false, tela: false, mouse: e.pointerType === 'mouse' }; this.firma = ''; if (!q.da) e.preventDefault(); else { this.u.oc.enabled = false; this.u.tela.setPointerCapture(e.pointerId) } }
  private punta(x: number, y: number) { const k = this.u.tela.getBoundingClientRect(); this.raggio.setFromCamera(new T.Vector2((x - k.left) / k.width * 2 - 1, 1 - (y - k.top) / k.height * 2), this.u.camera); return this.raggio.ray }
  /** Oggetto sotto il puntatore, cercato sulle scatole: veloce anche con modelli molto fitti. */
  private colpito(e: PointerEvent) {
    if (!this.u.aperto() || this.u.fermo()) return null; const r = this.punta(e.clientX, e.clientY), v = new T.Vector3(); let uid: string | null = null, d = Infinity
    for (const [k, c] of this.u.cose.cose) { if (c.fase !== 'dentro') continue; const s = this.u.motore.oggetto(c.posa.item).size, m = new T.Matrix4().copy(c.g.matrixWorld), q = r.clone().applyMatrix4(m.clone().invert()), b = new T.Box3(new T.Vector3(...s).multiplyScalar(-.0005), new T.Vector3(...s).multiplyScalar(.0005)); if (q.intersectBox(b, v)) { const n = v.applyMatrix4(m).distanceTo(r.origin); if (n < d) { d = n; uid = k } } }
    return uid
  }
  /** Bocca dello zaino sotto il puntatore, con il punto nelle quote di progetto. */
  private bocca(x: number, y: number) {
    const r = this.punta(x, y); let meglio: { b: Bocca; p: [number, number]; d: number } | null = null
    for (const b of bocche(this.u.motore.zaino)) { const m = this.u.cose.quoteMondo(b.frame), q = r.clone().applyMatrix4(m.clone().invert()), t = (b.z / 1000 - q.origin.z) / q.direction.z; if (!(t > 0)) continue; const v = q.at(t, new T.Vector3()), k: [number, number] = [v.x * 1000, v.y * 1000]; if (k[0] < b.x[0] || k[0] > b.x[1] || k[1] < b.y[0] || k[1] > b.y[1]) continue; const d = v.applyMatrix4(m).distanceTo(r.origin); if (!meglio || d < meglio.d) meglio = { b, p: k, d } }
    return meglio
  }
  private muovi(e: PointerEvent) {
    const p = this.p!; p.x = e.clientX; p.y = e.clientY; if (p.mossa || Math.hypot(p.x - p.x0, p.y - p.y0) < 6) return
    const { u } = this; if (p.da) {
      const o = u.motore.ostacoli(p.uid, u.pose()); if (o.length) { u.avvisa(tr(`Prima sposta ${o.map(k => col(u.motore.oggetto(k.item))).join(', ')}: sta sopra ${col(u.motore.oggetto(p.item))}.`, `Move ${o.map(k => col(u.motore.oggetto(k.item))).join(', ')} first: ${o.length > 1 ? 'they’re' : 'it’s'} on top of ${col(u.motore.oggetto(p.item))}.`)); return this.fine() }
    } else { if (!u.aperto() && !u.apri()) return this.fine(); p.uid = u.nuovo(p.item) }
    p.mossa = true; u.cose.tieni = ''; u.avvisa(''); document.body.classList.add('trascina'); this.passo(); const s = p.da ?? this.finta(p); u.cose.prepara([s]).then(() => { if (this.p === p) return u.cose.afferra(s, u.subito).then(() => { if (this.p !== p && !u.pose().some(q => q.uid === p.uid)) u.cose.lascia(p.uid) }) }).catch(er => { console.error(er); if (this.p === p) { this.annulla(); u.avvisa(tr('Non riesco a scaricare questo oggetto. Riprova.', 'I can’t download this item. Please try again.')) } })
  }
  /** Posa provvisoria: serve solo a dare un orientamento all'oggetto non ancora sistemato. */
  private finta(p: Presa): Posa { return { uid: p.uid, item: p.item, zone: 'main', orientation: p.verso, min: [0, 100, 60] } }
  /** A ogni fotogramma: posizione in mano e posto proposto. Vero se la scena è cambiata. */
  passo() {
    const p = this.p; if (!p?.mossa) return false; const { u } = this, k = u.tela.getBoundingClientRect(), su = document.elementFromPoint(p.x, p.y); p.tela = p.x >= k.left && p.x <= k.right && p.y >= k.top && p.y <= k.bottom && (su === u.tela || !!su?.closest('#palco'))
    const f = `${p.x} ${p.y} ${p.verso} ${u.aperto()} ${u.camera.matrixWorld.elements.join()}`; if (f === this.firma && u.aperto()) return false; this.firma = f
    const b = p.tela && u.aperto() ? this.bocca(p.x, p.y) : null, o = u.motore.oggetto(p.item), altri = u.pose().filter(q => q.uid !== p.uid); p.dentro = !!b; p.posto = null
    if (b) for (const z of u.motore.preferenza(o)) { if (!b.b.vani.includes(z)) continue; p.posto = u.motore.vicino({ uid: p.uid, item: p.item, vano: z }, b.p, altri, p.verso); if (p.posto) break }
    u.cose.sopra = p.posto?.zone ?? ''; this.disegna(p.posto)
    // in mano: sul piano appena sopra il bordo, sotto il puntatore
    const r = this.punta(p.x, p.y), s = gira(o.size, p.posto?.orientation ?? p.verso), h = u.cose.bordo() + .08 + s[2] / 2000, t = Math.min(2.6, r.direction.y < -.05 ? (h - r.origin.y) / r.direction.y : 2.6); r.at(Math.max(.25, t), u.cose.mano.p); u.cose.mano.q.copy(u.cose.verso(p.posto ?? { ...(p.da ?? this.finta(p)), orientation: p.verso }))
    const n = col(o), gir = p.mouse && o.orientations.length > 1 ? tr(' Premi R per girarlo.', ' Press R to turn it.') : ''; this.scrivi(!u.aperto() ? tr('Apro lo zaino.', 'Opening the backpack.') : !p.tela ? tr('Lascia qui per annullare.', 'Drop here to cancel.') : p.posto ? tr(`Lascia: va ${dove(p.posto.zone)}.`, `Drop it: it goes ${dove(p.posto.zone)}.`) + gir : b ? tr(`Qui non c’è posto per ${n}.`, `There’s no room here for ${n}.`) : p.da ? tr('Lascia qui per toglierlo dallo zaino.', 'Drop here to take it out of the backpack.') : tr('Portalo sopra lo zaino.', 'Bring it over the backpack.')); return true
  }
  private scrivi(t: string) { if (t === this.visto) return; this.visto = t; this.guida.textContent = t; this.guida.hidden = !t }
  /** Suggerimento iniziale, finché non si trascina qualcosa. */
  suggerisci(testo: string) { if (!this.p?.mossa) this.scrivi(testo) }
  private disegna(q: Posa | null) {
    const l = this.sagoma, v = this.velo; l.visible = v.visible = !!q; if (!q) return; const s = this.u.motore.scatola(q), d = s.max.map((n, i) => (n - s.min[i]) / 1000) as Terna, c = s.max.map((n, i) => (n + s.min[i]) / 2000) as Terna
    this.u.cose.quoteMondo(this.u.motore.vano(q.zone).frame).multiply(new T.Matrix4().makeTranslation(...c)).decompose(l.position, l.quaternion, l.scale); l.scale.set(...d); v.position.copy(l.position); v.quaternion.copy(l.quaternion); v.scale.copy(l.scale)
  }
  private lascia() {
    const p = this.p!, { u } = this; if (!p.mossa) { this.fine(); if (p.da) u.clic(p.uid, null); return } this.firma = ''; this.passo(); const { posto, dentro, tela } = p, aperto = u.aperto(); this.fine()
    if (posto) return u.messo([...u.pose().filter(q => q.uid !== p.uid), posto]); if (!p.da) { u.cose.lascia(p.uid); if (tela && !aperto) u.daSolo(p.item); else if (dentro) u.avvisa(tr(`Lì non c’è posto per ${col(u.motore.oggetto(p.item))}.`, `There’s no room there for ${col(u.motore.oggetto(p.item))}.`)); return }
    if (tela && !dentro) u.tolto(p.uid); else u.annullato()
  }
  annulla() { const p = this.p; if (!p) return; this.fine(); if (!p.mossa) return; if (p.da) this.u.annullato(); else this.u.cose.lascia(p.uid) }
  private fine() { this.p = null; this.u.oc.enabled = true; this.u.cose.sopra = ''; this.disegna(null); this.scrivi(''); document.body.classList.remove('trascina'); this.u.tela.style.cursor = ''; this.u.toccato() }
}

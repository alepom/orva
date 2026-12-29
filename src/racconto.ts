import * as T from 'three'
import type { Carico } from './carico'
import type { Ispezione } from './ispezione'
import type { Motore, Posa } from './motore'
/** Fine di zip, coperchio e cinghie, in secondi: le fasi di generatore/interno.py. */
const FASI: Record<string, number> = { main_zip: 54 / 30, lid_180: 93 / 30, straps_off: 110 / 30 }
/** Sul tavolo questi oggetti stanno in piedi, gli altri distesi. */
const DRITTI = new Set(['camera', 'lens', 'wash'])
export interface Scena {
  /** Dove si appoggiano gli oggetti tolti: punti liberi dell'inquadratura. */
  posti: [number, number][]
  cose: Carico; motore: Motore; esame: Ispezione; camera: T.PerspectiveCamera; pose(): Posa[]; tempo(): number; aperto(): boolean; fermo(): boolean
  /** Porta lo zaino nello stato giusto e inquadra; falso se non si può. */
  prepara(p: Posa): boolean
  passi(p: Posa): string[]; scrivi(p: Posa, passi: string[], ora: number): void; fine(p: Posa, passi: string[]): void
}
class Fermato extends Error {}
/** «Come lo recupero?»: apre lo zaino, toglie ciò che sta sopra, mostra l'oggetto e rimette tutto a posto. */
export class Racconto {
  attivo = false; private turno = 0; private attese: { ok: () => boolean; si: () => void; no: (e: Error) => void; mio: number }[] = []
  constructor(private u: Scena) {}
  /** A ogni fotogramma: fa proseguire chi aspettava. */
  passo() { if (!this.attese.length) return; const q = this.attese; this.attese = []; for (const a of q) if (a.mio !== this.turno) a.no(new Fermato()); else if (a.ok()) a.si(); else this.attese.push(a) }
  private quando(ok: () => boolean) { const mio = this.turno; return new Promise<void>((si, no) => this.attese.push({ ok, si, no, mio })) }
  private pausa(s: number) { const t = performance.now() + s * 1000; return this.quando(() => performance.now() >= t) }
  /** Interrompe; gli oggetti fuori posto li riporta chi chiama, con `cose.disponi`. */
  ferma() { if (!this.attivo) return false; this.turno++; this.attivo = false; this.passo(); this.u.esame.segna('', this.u.pose()); return true }
  private raggio(x: number, y: number) { const c = this.u.camera; c.updateMatrixWorld(); return new T.Vector3(x, y, .5).unproject(c).sub(c.position).normalize() }
  /** L'i-esimo oggetto tolto, appoggiato sul tavolo. */
  private tavolo(p: Posa, i: number) {
    const s = this.u.motore.oggetto(p.item).size, c = this.u.camera.position, d = this.raggio(...this.u.posti[i % this.u.posti.length]), q = new T.Quaternion(), k = DRITTI.has(p.item) ? 1 : s.indexOf(Math.min(...s))
    if (k === 2) q.setFromAxisAngle(new T.Vector3(1, 0, 0), -Math.PI / 2); else if (k === 0) q.setFromAxisAngle(new T.Vector3(0, 0, 1), Math.PI / 2)
    q.premultiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), .30 - .22 * i)); const h = s[k] / 2000 + .0005; return { p: c.clone().addScaledVector(d, (h - c.y) / d.y), q }
  }
  /** Davanti a chi guarda, inclinato verso di lui. */
  private mostra(p: Posa) {
    const c = this.u.camera, da = this.u.cose.centro(p.uid), l = c.position.distanceTo(da), m = Math.max(...this.u.motore.oggetto(p.item).size) / 1000, dx = new T.Vector3().setFromMatrixColumn(c.matrixWorld, 0), est = !!this.u.motore.vano(p.zone).external
    return { p: c.position.clone().addScaledVector(this.raggio(est ? .1 : 0, est ? .1 : .22), Math.max(l * .62, m * 2.6)), q: this.u.cose.verso(p).premultiply(new T.Quaternion().setFromAxisAngle(dx, est ? .12 : .55)) }
  }
  async avvia(uid: string) {
    this.ferma(); const u = this.u, p = u.pose().find(q => q.uid === uid); if (!p || !u.prepara(p)) return; this.turno++; this.attivo = true
    const v = u.motore.vano(p.zone), chiavi = v.open.split('+'), passi = u.passi(p), ost = u.motore.ostacoli(uid, u.pose()), fuori: string[] = [], a = (i: number) => u.scrivi(p, passi, i)
    try {
      a(0); await this.quando(() => !u.cose.inMoto); u.esame.segna(uid, u.pose())
      for (const [i, k] of chiavi.entries()) { a(i); if (k in FASI) await this.quando(() => u.tempo() >= FASI[k] || u.aperto() && u.fermo()); else if (!v.external) { await this.quando(() => u.fermo()); u.cose.tieni = p.zone; await this.pausa(.7) } }
      await this.quando(() => u.fermo()); await this.pausa(.5)
      for (const [i, o] of ost.entries()) { a(chiavi.length + i); fuori.push(o.uid); u.cose.esponi(o.uid, this.tavolo(o, i)); await this.quando(() => u.cose.arrivato(o.uid)); await this.pausa(.25) }
      a(passi.length - 1); u.cose.esponi(uid, this.mostra(p)); await this.quando(() => u.cose.arrivato(uid)); u.esame.segna('', u.pose()); await this.pausa(2.2); a(passi.length)
      for (const k of [uid, ...fuori.reverse()]) { u.cose.rientra(k); await this.quando(() => u.cose.arrivato(k)) }
      this.attivo = false; u.cose.tieni = ''; u.fine(p, passi)
    } catch (e) { if (!(e instanceof Fermato)) throw e }
  }
}

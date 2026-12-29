/** Motore di riempimento: solo numeri, nessuna scena. Quote in millimetri, zaino chiuso, assi del kit (X destra, Y alto, Z fronte). */
export type Terna = [number, number, number]
export interface Oggetto { id: string; label: string; size: Terna; estimatedMassG: number | null; shape: string; allowedZones: string[]; orientations: string[] }
export interface Vano { id: string; label: string; min: Terna; max: Terna; exit: string; open: string; frame: 'body' | 'lid'; upperLimitAbsXPlusY?: number; subtract?: string[]; external?: boolean }
export interface Zaino { id: string; version: string; nominalLitres: number; body: { min: number[]; max: number[] }; hinge: { point: number[]; axis: number[] }; shape: { door?: { min: number[]; max: number[]; hinge: number[]; openDegrees: number }; feet: number }; clearance: number; estimatedEmptyMassG: number; zones: Vano[]; compressionStrapsY: number[] }
export interface Posa { uid: string; item: string; zone: string; min: Terna; orientation: string }
export type Motivo = 'ROTATION' | 'ZONE' | 'MARGIN' | 'SHOULDER' | 'RESERVED' | 'OVERLAP' | 'STRAP' | 'SUPPORT'
interface Scatola extends Posa { max: Terna }
export interface Richiesta { uid: string; item: string; vano?: string }
export interface Escluso { uid: string; item: string; motivo: 'misura' | 'spazio' }
export interface Esito { pose: Posa[]; esclusi: Escluso[]; nodi: number; completo: boolean }

const ASSI = [0, 1, 2] as const
export const gira = (v: Terna, o: string) => [...o].map(k => v['xyz'.indexOf(k)]) as Terna

/** Percorso teso di una cinghia fra le due pareti, sopra ciò che incontra: involucro superiore nel piano XZ. */
export function cammino(y: number, scatole: { min: Terna; max: Terna }[], vano: { min: Terna; max: Terna }): [number, number][] {
  const A = vano.max[0] + 2, Z = vano.min[2] + 1.4, p: [number, number][] = [[-A, Z], [A, Z]]
  for (const b of scatole) if (b.min[1] < y + 14 && b.max[1] > y - 14) p.push([b.min[0] - 1, b.max[2] + 2.6], [b.max[0] + 1, b.max[2] + 2.6])
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const h: [number, number][] = []
  for (const c of p) { while (h.length > 1) { const a = h[h.length - 2], b = h[h.length - 1]; if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= 0) h.pop(); else break } h.push(c) }
  return h
}
const quota = (h: [number, number][], x: number) => { for (let i = 1; i < h.length; i++) if (x <= h[i][0]) { const [a, b] = [h[i - 1], h[i]]; return b[0] === a[0] ? Math.max(a[1], b[1]) : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]) } return h[h.length - 1][1] }
/** A meno di questa distanza dal fondo del vano, attorno al centro, la fibbia tocca la rete del coperchio (misurato con interno.urti). */
const FIBBIA = 8

export class Motore {
  private vani: Map<string, Vano>; private cat: Map<string, Oggetto>
  readonly zaino: Zaino
  constructor(zaino: Zaino, catalogo: Oggetto[]) { this.zaino = zaino; this.vani = new Map(zaino.zones.map(z => [z.id, z])); this.cat = new Map(catalogo.map(o => [o.id, o])) }
  aggiungi(o: Oggetto) { this.cat.set(o.id, o) }
  togli(id: string) { this.cat.delete(id) }
  oggetto(id: string) { const o = this.cat.get(id); if (!o) throw new Error(`oggetto sconosciuto: ${id}`); return o }
  ha(id: string) { return this.vani.has(id) }
  /** I vani di questo modello che possono ospitare l'oggetto; lo scomparto basso accetta ciò che va nel vano principale. */
  zone(o: Oggetto) { const z = o.allowedZones.filter(q => this.vani.has(q)); return this.vani.has('base') && z.includes('main') ? [...z, 'base'] : z }
  vano(id: string) { const v = this.vani.get(id); if (!v) throw new Error(`vano sconosciuto: ${id}`); return v }
  scatola(p: Posa): Scatola { const s = gira(this.oggetto(p.item).size, p.orientation); return { ...p, max: p.min.map((n, i) => n + s[i]) as Terna } }
  private urta(a: { min: Terna; max: Terna }, b: { min: Terna; max: Terna }, assi: readonly number[] = ASSI) { const g = this.zaino.clearance; return assi.every(k => a.min[k] < b.max[k] + g && b.min[k] < a.max[k] + g) }

  /** Regole del kit per una posa, dato ciò che c'è già. */
  regola(b: Scatola, altri: Scatola[]): Motivo | null {
    const o = this.oggetto(b.item), z = this.vano(b.zone), g = this.zaino.clearance
    if (!o.orientations.includes(b.orientation)) return 'ROTATION'
    if (!this.zone(o).includes(b.zone)) return 'ZONE'
    if (ASSI.some(k => b.min[k] < z.min[k] + g || b.max[k] > z.max[k] - g)) return 'MARGIN'
    if (z.upperLimitAbsXPlusY && Math.max(Math.abs(b.min[0]), Math.abs(b.max[0])) + b.max[1] + 2 * g > z.upperLimitAbsXPlusY) return 'SHOULDER'
    if (z.subtract?.some(id => this.urta(b, this.vano(id)))) return 'RESERVED'
    if (altri.some(a => this.urta(a, b))) return 'OVERLAP'
    return null
  }
  /** Le due cinghie si chiudono senza spingere le fibbie contro la rete? */
  cinghie(s: Scatola[]) { const m = s.filter(b => b.zone === 'main'); return this.zaino.compressionStrapsY.every(y => { const v = this.vano('main'), h = cammino(y, m, v), f = v.max[2] - FIBBIA; return quota(h, -25) <= f && quota(h, 25) <= f }) }
  /** In piedi sul tavolo: appoggiato al fondo, a un altro oggetto, oppure premuto da una cinghia contro ciò che ha dietro. */
  sostegno(b: Scatola, altri: Scatola[]): 'fondo' | 'oggetto' | 'cinghia' | null {
    const z = this.vano(b.zone); if (b.zone !== 'main' && b.zone !== 'base') return 'fondo'
    if (b.min[1] - z.min[1] <= 6) return 'fondo'
    const sotto = altri.filter(a => a.zone === b.zone), lato = (a: Scatola, k: number) => Math.max(0, Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]))
    if (sotto.filter(a => b.min[1] - a.max[1] >= 0 && b.min[1] - a.max[1] <= 6).reduce((n, a) => n + lato(a, 0) * lato(a, 2), 0) >= .4 * (b.max[0] - b.min[0]) * (b.max[2] - b.min[2])) return 'oggetto'
    const dietro = sotto.filter(a => b.min[2] - a.max[2] >= 0 && b.min[2] - a.max[2] <= 6).reduce((n, a) => n + lato(a, 0) * lato(a, 1), 0) >= .4 * (b.max[0] - b.min[0]) * (b.max[1] - b.min[1])
    return dietro && b.zone === 'main' && this.zaino.compressionStrapsY.some(y => b.min[1] <= y - 12 && b.max[1] >= y + 12) ? 'cinghia' : null
  }
  /** Controlla un carico intero; null se è tutto a posto. */
  verifica(pose: Posa[]): { uid: string; motivo: Motivo } | null {
    const fatti: Scatola[] = []
    for (const p of pose) { const b = this.scatola(p), m = this.regola(b, fatti); if (m) return { uid: p.uid, motivo: m }; fatti.push(b) }
    if (!this.cinghie(fatti)) return { uid: '', motivo: 'STRAP' }
    for (const b of fatti) if (!this.sostegno(b, fatti.filter(a => a !== b))) return { uid: b.uid, motivo: 'SUPPORT' }
    return null
  }
  /** Oggetti da togliere, in ordine, per prenderne uno: chi occupa il corridoio di uscita del suo vano. */
  ostacoli(uid: string, pose: Posa[]): Posa[] {
    const s = pose.map(p => this.scatola(p)), b = s.find(q => q.uid === uid); if (!b) return []
    const e = this.vano(b.zone).exit, k = 'XYZ'.indexOf(e[1]), g = this.zaino.clearance, piani = ASSI.filter(i => i !== k), frame = this.vano(b.zone).frame
    return s.filter(a => a !== b && this.vano(a.zone).frame === frame && !this.vano(a.zone).external && a.min[k] >= b.max[k] - g && this.urta(a, b, piani)).sort((a, c) => c.max[k] - a.max[k])
  }
  /** Dopo aver tolto o spostato qualcosa: chi resta senza appoggio trova un nuovo posto, muovendo il meno possibile. */
  assesta(pose: Posa[]): { pose: Posa[]; fuori: Posa[] } {
    let ferme = pose; const mosse: Posa[] = []; for (let g = this.verifica(ferme); g; g = this.verifica(ferme)) { const u = ferme.find(p => p.uid === g!.uid) ?? ferme.filter(p => p.zone === 'main').at(-1); if (!u) break; mosse.push(u); ferme = ferme.filter(p => p !== u) }
    if (!mosse.length) return { pose, fuori: [] }; const r = (q: Posa[]) => q.map(p => ({ uid: p.uid, item: p.item })), valida = (e: { pose: Posa[]; esclusi: unknown[] }) => !e.esclusi.length && !this.verifica(e.pose)
    const a = this.disponi(r(mosse), ferme); if (valida(a)) return { pose: a.pose, fuori: [] }
    for (const n of [900, 6000]) { const b = this.disponi(r(pose), [], n); if (valida(b)) return { pose: b.pose, fuori: [] } }
    const via = new Set(a.esclusi.map(k => k.uid)); return { pose: a.pose, fuori: pose.filter(p => via.has(p.uid)) }
  }
  /** Il coperchio che ruota a sinistra si ferma verso 144° contro ciò che sta in quella tasca (misurato con interno.urti). */
  fermaCoperchio(pose: Posa[]) { return pose.filter(p => p.zone === 'side_l') }
  peso(pose: Posa[]) { let g = this.zaino.estimatedEmptyMassG, ignoti = 0; for (const p of pose) { const m = this.oggetto(p.item).estimatedMassG; m == null ? ignoti++ : g += m } return { g, ignoti } }
  /** Litri ancora liberi nel vano principale, come differenza di scatole. */
  residuo(pose: Posa[]) { return this.libero('main', pose) + (this.ha('base') ? this.libero('base', pose) : 0) }
  private libero(id: string, pose: Posa[]) { const z = this.vano(id), d = z.max.map((n, i) => n - z.min[i]), l = z.upperLimitAbsXPlusY ? Math.max(0, z.max[0] + z.max[1] - z.upperLimitAbsXPlusY) : 0, t = z.subtract?.length ? this.vano(z.subtract[0]) : null; return Math.max(0, (d[0] * d[1] * d[2] - l * l * d[2] - (t ? ASSI.reduce<number>((n, k) => n * (Math.min(t.max[k], z.max[k]) - Math.max(t.min[k], z.min[k])), 1) : 0) - pose.filter(p => p.zone === id).reduce((n, p) => n + this.oggetto(p.item).size.reduce((a, b) => a * b, 1), 0)) / 1e6) }

  /** Ordine dei vani: prima quelli dedicati, poi il principale; la tasca sinistra per ultima perché blocca il coperchio. */
  preferenza(o: Oggetto) { const v = (z: string) => z === 'side_l' ? 9 : z === 'main' ? 5 : z === 'base' ? 3 : 1; return this.zone(o).sort((a, b) => v(a) - v(b)) }
  private candidati(r: Richiesta, fatti: Scatola[], presso?: [number, number]) {
    const o = this.oggetto(r.item), g = this.zaino.clearance, out: { b: Scatola; c: number }[] = [], vani = r.vano ? [r.vano] : this.preferenza(o)
    vani.forEach((id, iv) => {
      const z = this.vano(id), qui = fatti.filter(a => a.zone === id)
      for (const or of o.orientations) {
        const s = gira(o.size, or); if (ASSI.some(k => s[k] + 2 * g > z.max[k] - z.min[k])) continue
        const agio = id === 'main' ? g : g + 1   // nelle custodie e nelle tasche il tessuto ha uno spessore
        const lista = (k: 0 | 1 | 2, cent: boolean) => {
          if (z.external && k !== 1) return [k === 2 ? (z.min[2] + z.max[2] - s[2]) / 2 : z.min[0] < 0 ? z.max[0] - agio - s[0] : z.min[0] + agio]   // la tasca elastica stringe l'oggetto contro il fianco
          const v = [z.min[k] + (s[k] + agio + g > z.max[k] - z.min[k] ? g : agio)]; for (const a of qui) { v.push(a.max[k] + g); if (cent) v.push(a.min[k] - g - s[k], (a.min[k] + a.max[k] - s[k]) / 2) } if (cent) v.push(z.max[k] - g - s[k], (z.min[k] + z.max[k] - s[k]) / 2); if (presso && k !== 2) v.push(presso[k] - s[k] / 2); return [...new Set(v.map(n => Math.round(n * 2) / 2))].filter(n => n >= z.min[k] + g && n + s[k] <= z.max[k] - g) }
        const Y = lista(1, false); if (id === 'main') for (const y of this.zaino.compressionStrapsY) { const q = Math.round(y - s[1] / 2); if (q >= z.min[1] + g) Y.push(q) }
        for (const y of Y) for (const zz of lista(2, false)) for (const x of lista(0, true)) {
          const b: Scatola = { uid: r.uid, item: r.item, zone: id, orientation: or, min: [x, y, zz], max: [x + s[0], y + s[1], zz + s[2]] }
          if (this.regola(b, fatti)) continue
          const sos = this.sostegno(b, fatti); if (!sos) continue
          const copre = qui.filter(a => zz >= a.max[2] - g && this.urta(a, b, [0, 1])).length
          out.push({ b, c: iv * 400 + (y - z.min[1]) + 1.6 * (zz - z.min[2]) + .12 * Math.abs(x + s[0] / 2) + 90 * copre + (sos === 'cinghia' ? 60 : 0) })
        }
      }
    })
    out.sort((a, b) => a.c - b.c || a.b.min[0] - b.b.min[0] || a.b.min[1] - b.b.min[1] || a.b.min[2] - b.b.min[2]); return out
  }
  /** Il posto valido più vicino a un punto (X, Y) del vano, per chi trascina un oggetto; null se lì attorno non ce n'è. */
  vicino(r: Richiesta & { vano: string }, punto: [number, number], fissi: Posa[], verso: string, raggio = 95): Posa | null {
    const base = fissi.map(p => this.scatola(p)), z = this.vano(r.vano), libero = r.vano === 'main' || r.vano === 'base'; let meglio: Scatola | null = null, costo = Infinity
    for (const { b } of this.candidati(r, base, libero ? punto : undefined)) { const d = libero ? Math.hypot((b.min[0] + b.max[0]) / 2 - punto[0], (b.min[1] + b.max[1]) / 2 - punto[1]) : 0; if (d > raggio) continue; const c = d + (b.orientation === verso ? 0 : 70) + .5 * (b.min[2] - z.min[2]) + (libero ? 0 : .1 * (b.min[1] - z.min[1])); if (c < costo && this.cinghie([...base, b])) { meglio = b; costo = c } }
    return meglio && { uid: meglio.uid, item: meglio.item, zone: meglio.zone, min: meglio.min, orientation: meglio.orientation }
  }
  /** Dispone gli oggetti richiesti attorno a quelli già fissati. Stesso ingresso, stesso risultato: il limite è un numero di tentativi, non un tempo. */
  disponi(richieste: Richiesta[], fissi: Posa[] = [], limite = 900): Esito {
    const base = fissi.map(p => this.scatola(p)), vol = (id: string) => this.oggetto(id).size.reduce((a, b) => a * b, 1), esclusi: Escluso[] = [], lista: Richiesta[] = []
    for (const r of richieste) { if (this.candidati(r, []).length) lista.push(r); else esclusi.push({ uid: r.uid, item: r.item, motivo: 'misura' }) }
    const opzioni = (r: Richiesta) => r.vano ? 1 : this.zone(this.oggetto(r.item)).some(z => z !== 'main' && z !== 'base') ? 2 : 3
    lista.sort((a, b) => opzioni(a) - opzioni(b) || vol(b.item) - vol(a.item) || (a.uid < b.uid ? -1 : 1))
    let nodi = 0, meglio: { s: Scatola[]; v: number; c: number } = { s: base, v: -1, c: 0 }, finito = true
    const resto = lista.map((_, i) => lista.slice(i).reduce((n, r) => n + 1e9 + vol(r.item), 0)); resto.push(0)
    const prova = (i: number, s: Scatola[], v: number, c: number): boolean => {
      if (i === lista.length) { if (v > meglio.v || (v === meglio.v && c < meglio.c)) meglio = { s, v, c }; return v === resto[0] }
      if (v + resto[i] <= meglio.v) return false
      if (nodi++ > limite) { finito = false; if (v > meglio.v) meglio = { s, v, c }; return false }
      let n = 0, ultimo = ''; for (const k of this.candidati(lista[i], s)) { const firma = `${k.b.zone}${k.b.orientation}${k.b.min[1]}${k.b.min[2]}`; if (firma === ultimo && n > 2) continue; ultimo = firma; const t = [...s, k.b]; if (!this.cinghie(t)) continue; if (prova(i + 1, t, v + 1e9 + vol(lista[i].item), c + k.c)) return true; if (++n >= 5 || !finito) break }
      return finito ? prova(i + 1, s, v, c) : false
    }
    prova(0, base, 0, 0); const dentro = new Set(meglio.s.map(b => b.uid)); for (const r of lista) if (!dentro.has(r.uid)) esclusi.push({ uid: r.uid, item: r.item, motivo: 'spazio' })
    return { pose: meglio.s.map(({ uid, item, zone, min, orientation }) => ({ uid, item, zone, min, orientation })), esclusi, nodi, completo: finito }
  }
}

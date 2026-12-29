import type { Motore, Oggetto, Posa, Terna } from './motore.ts'
import { eTaglia, type Cosa, type Taglia } from './confronto.ts'
import { tr } from './lingua.ts'
/**
 * Configurazione dentro il link, dopo il cancelletto: non arriva mai a nessun server.
 * v=1 & m=modello & c=colore & l=luce & o=oggetti & x=misure proprie
 * Ogni oggetto è id.vano.verso.x.y.z in mezzi millimetri; il solo id se è rimasto fuori. Un oggetto su misura è x0, x1…: si scrivono misure e peso, mai il nome.
 */
export const FORMATO = 1
export interface Stato { modello: Taglia; colore: string; luce: string; pose: Posa[]; fuori: Cosa[] }
export interface Letto extends Stato { propri: Oggetto[]; /** la disposizione scritta nel link è ancora valida */ esatta: boolean; note: string[] }
export const COLORI = ['salvia', 'grafite', 'sabbia', 'petrolio'], LUCI = ['mattino', 'tramonto', 'limbo']
const MASSIMO = 6000, VERSI = ['xyz', 'yxz', 'xzy', 'zyx', 'yzx', 'zxy']
export const suMisura = (id: string, size: Terna, g: number | null, label: string): Oggetto => ({ id, label, size, estimatedMassG: g, shape: 'misura', allowedZones: ['notebook', 'tablet', 'organizer', 'top', 'main'], orientations: VERSI })
export const eLink = (h: string) => /^#?v=/.test(h)

export function scrivi(s: Stato, m: Motore): string {
  const x: string[] = [], nomi = new Map<string, string>()
  const nome = (id: string) => { const o = m.oggetto(id); if (o.shape !== 'misura') return id; let n = nomi.get(id); if (!n) { n = `x${x.length}`; nomi.set(id, n); x.push([...o.size.map(k => Math.round(k * 2)), o.estimatedMassG ?? ''].join('.')) } return n }
  const o = [...s.pose.map(p => [nome(p.item), p.zone, p.orientation, ...p.min.map(k => Math.round(k * 2))].join('.')), ...s.fuori.map(f => nome(f.item))]
  return `v=${FORMATO}&m=${s.modello}&c=${s.colore}&l=${s.luce}${o.length ? `&o=${o.join('~')}` : ''}${x.length ? `&x=${x.join('~')}` : ''}`
}
/** Legge un link qualunque, anche rovinato: ciò che non si capisce si salta e si dice. Non lancia mai errori. */
export function leggi(testo: string, catalogo: Oggetto[], motori: Record<Taglia, Motore>, prefisso = 'link'): Letto {
  const note: string[] = [], vuoto: Letto = { modello: '28', colore: 'salvia', luce: 'mattino', pose: [], fuori: [], propri: [], esatta: true, note }
  const h = testo.replace(/^#/, ''); if (h.length > MASSIMO) { note.push(tr('Il link è troppo lungo e non l’ho aperto.', 'The link is too long, so I didn’t open it.')); return vuoto }
  const q = new URLSearchParams(h), v = q.get('v') ?? ''
  if (!/^\d{1,4}$/.test(v) || +v < 1) { note.push(tr('Il link non è valido.', 'The link isn’t valid.')); return vuoto } if (+v > FORMATO) { note.push(tr('Il link viene da una versione più recente di questa pagina e non so leggerlo.', 'The link comes from a newer version of this page and I can’t read it.')); return vuoto }
  const s = vuoto, mod = q.get('m'); if (eTaglia(mod)) s.modello = mod; else note.push(tr('Lo zaino del link non è più in catalogo: ti mostro il 28.', 'The backpack in the link is no longer in the catalog: here’s the 28.'))
  const c = q.get('c') ?? '', l = q.get('l') ?? ''; if (COLORI.includes(c)) s.colore = c; else if (c) note.push(tr('Il colore del link non esiste più.', 'The color in the link no longer exists.')); if (LUCI.includes(l)) s.luce = l
  const noti = new Map(catalogo.filter(o => o.shape !== 'misura').map(o => [o.id, o])), intero = (t: string | undefined, a: number, b: number) => { if (!t || !/^-?\d{1,5}$/.test(t)) return null; const n = Number(t); return n >= a && n <= b ? n : null }
  const propri = (q.get('x') ?? '').split('~').filter(Boolean).slice(0, 20).map((t, i) => { const p = t.split('.'), d = p.slice(0, 3).map(k => intero(k, 10, 1200)), g = p[3] ? intero(p[3], 1, 20000) : null; return p.length === 4 && d.every(k => k !== null) && (!p[3] || g !== null) ? suMisura(`${prefisso}-${i}`, d.map(k => k! / 2) as Terna, g, `Oggetto su misura ${i + 1}`) : null })
  let persi = 0, troppi = 0; const conta = new Map<string, number>()
  for (const [i, t] of (q.get('o') ?? '').split('~').filter(Boolean).entries()) {
    const p = t.split('.'), prop = /^x(\d{1,2})$/.exec(p[0]), o = prop ? propri[+prop[1]] ?? null : noti.get(p[0]) ?? null, n = o ? (conta.get(o.id) ?? 0) + 1 : 0
    if (o && (n > 3 || i >= 60)) { troppi++; continue } if (!o) { persi++; continue } conta.set(o.id, n); const uid = `${o.id}-${prefisso}${i}`, min = p.slice(3).map(k => intero(k, -2000, 2000))
    if (p.length === 6 && min.every(k => k !== null) && motori[s.modello].ha(p[1]) && o.orientations.includes(p[2])) s.pose.push({ uid, item: o.id, zone: p[1], orientation: p[2], min: min.map(k => k! / 2) as Terna }); else { s.fuori.push({ uid, item: o.id }); if (p.length > 1) s.esatta = false }
  }
  if (persi) note.push(persi === 1 ? tr('Ho saltato un oggetto del link che non riconosco.', 'I skipped one item in the link that I don’t recognize.') : tr(`Ho saltato ${persi} oggetti del link che non riconosco.`, `I skipped ${persi} items in the link that I don’t recognize.`))
  if (troppi) note.push(tr('Di ogni oggetto ne tengo al massimo tre.', 'I keep at most three of each item.'))
  s.propri = propri.filter((o): o is Oggetto => !!o && conta.has(o.id)); return s
}

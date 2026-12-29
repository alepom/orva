import type { Escluso, Motore, Posa } from './motore.ts'
/** Lo stesso elenco di oggetti provato in ogni modello: solo numeri, nessuna scena. */
export type Taglia = '20' | '28' | '35'
export const TAGLIE: Taglia[] = ['20', '28', '35']
export const eTaglia = (t: unknown): t is Taglia => TAGLIE.includes(t as Taglia)
export interface Cosa { uid: string; item: string }
export interface Voce { id: Taglia; pose: Posa[]; esclusi: Escluso[]; tutti: number; /** si prendono senza spostare altro */ subito: number; /** si prendono a zaino chiuso */ chiuso: number; grammi: number; ignoti: number }
/** Vani che si raggiungono senza aprire la zip principale. */
const ESTERNI = new Set(['base_zip', 'rear_zip', 'elastic'])
export const daChiuso = (m: Motore, p: Posa) => ESTERNI.has(m.vano(p.zone).open)
export function valuta(id: Taglia, m: Motore, pose: Posa[], esclusi: Escluso[]): Voce {
  const { g, ignoti } = m.peso(pose); return { id, pose, esclusi, tutti: pose.length + esclusi.length, subito: pose.filter(p => !m.ostacoli(p.uid, pose).length).length, chiuso: pose.filter(p => daChiuso(m, p) && !m.ostacoli(p.uid, pose).length).length, grammi: g, ignoti }
}
/** `gia`: disposizioni già note, come quella che si sta guardando; per gli altri modelli si ricalcola. */
export function confronta(lista: Cosa[], motori: Record<Taglia, Motore>, gia: (id: Taglia) => { pose: Posa[]; esclusi: Escluso[] } | null = () => null): Voce[] {
  return TAGLIE.map(id => { const q = gia(id); if (q) return valuta(id, motori[id], q.pose, q.esclusi); const e = motori[id].disponi(lista); return valuta(id, motori[id], e.pose, e.esclusi) })
}
/** Il modello più piccolo in cui ci sta tutto. */
export const basta = (v: Voce[]) => v.find(q => q.tutti > 0 && !q.esclusi.length)?.id ?? null

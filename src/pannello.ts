import type { Motore, Oggetto, Posa } from './motore'
import type { Cosa } from './confronto'
const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E, cm = (n: number) => (n / 10).toLocaleString('it-IT', { maximumFractionDigits: 1 })
export interface Azioni { piu(id: string): void; meno(id: string): void; vedi(uid: string): void; recupera(uid: string): void; sposta(uid: string, vano: string): void; via(id: string): void }
const VANI: Record<string, string> = { main: 'nel vano principale', base: 'nello scomparto basso', notebook: 'nella custodia del computer', tablet: 'nella custodia del tablet', organizer: 'nella rete del coperchio', top: 'nella tasca alta', side_l: 'nella tasca sinistra', side_r: 'nella tasca destra', back: 'nella tasca lombare' }
/** Nome con l'articolo, per le frasi. */
const ARTICOLI: Record<string, string> = { laptop16: 'il notebook da 16″', laptop13: 'il notebook da 13″', tablet: 'il tablet', phone: 'lo smartphone', headset: 'la custodia delle cuffie', camera: 'la fotocamera', lens: 'l’obiettivo', bottle: 'la borraccia', book: 'il libro', power: 'la batteria esterna', charger: 'il caricatore', glasses: 'la custodia degli occhiali', umbrella: 'l’ombrello', wash: 'il beauty case', sweat: 'la felpa' }
export const col = (o: Oggetto) => ARTICOLI[o.id] ?? `«${o.label}»`, maiuscola = (t: string) => t[0].toUpperCase() + t.slice(1)
export const dove = (z: string) => VANI[z] ?? z
/** Elenco degli oggetti: quantità, posto assegnato e come riprenderli. */
export function elenco(cat: Oggetto[], pose: Posa[], m: Motore, a: Azioni, fuori: Cosa[], modello: string) {
  const ul = $('oggetti'), fuoco = (document.activeElement as HTMLElement | null)?.dataset.chiave, el = (t: string, testo = '', cl = '') => { const e = document.createElement(t); e.textContent = testo; if (cl) e.className = cl; return e }
  const tasto = (testo: string, chiave: string, fa: () => void, nome?: string) => { const b = el('button', testo) as HTMLButtonElement; b.type = 'button'; b.dataset.chiave = chiave; if (nome) b.setAttribute('aria-label', nome); b.onclick = fa; return b }
  ul.replaceChildren(...cat.map(o => {
    const li = el('li'), qui = pose.filter(p => p.item === o.id), no = fuori.filter(p => p.item === o.id).length, tot = qui.length + no, r = el('div', '', 'riga'), p = el('p', o.label), q = el('div', '', 'quanti'); li.dataset.id = o.id; if (tot) li.className = 'dentro'
    p.append(el('small', `${o.size.map(cm).join(' × ')} cm${o.estimatedMassG == null ? ', peso non indicato' : `, ${o.estimatedMassG.toLocaleString('it-IT')} g`}`)); const giu = tasto('−', `${o.id}-`, () => a.meno(o.id), `Togli ${o.label}`), su = tasto('+', `${o.id}+`, () => a.piu(o.id), `Aggiungi ${o.label}`); giu.disabled = !tot; su.disabled = tot >= 3
    q.append(giu, el('output', String(tot)), su); r.append(p, q); li.append(r)
    if (no) { const d = el('div', '', 'posto'); d.append(el('span', `${no > 1 ? `${no} restano` : 'Resta'} fuori: nel ${modello} litri non c’è posto.`, 'ostacolo')); li.append(d) }
    for (const x of qui) {
      const d = el('div', '', 'posto'), ost = m.ostacoli(x.uid, pose), s = el('span', `Sta ${dove(x.zone)}.`); d.append(s)
      if (ost.length) { const t = el('span', `Prima devi togliere: ${ost.map(k => col(m.oggetto(k.item))).join(', ')}.`, 'ostacolo'); d.append(t) }
      d.append(tasto('Mostra', `${x.uid}vedi`, () => a.vedi(x.uid), `Mostra ${o.label}`), tasto('Come lo recupero?', `${x.uid}come`, () => a.recupera(x.uid), `Come recupero ${o.label}?`))
      for (const z of m.zone(o)) if (z !== x.zone && m.disponi([{ uid: x.uid, item: x.item, vano: z }], pose.filter(k => k !== x)).esclusi.length === 0) d.append(tasto(`Sposta ${dove(z)}`, `${x.uid}${z}`, () => a.sposta(x.uid, z)))
      li.append(d)
    }
    if (o.shape === 'misura' && !tot) { const d = el('div', '', 'posto'); d.append(tasto('Elimina', `${o.id}via`, () => a.via(o.id), `Elimina ${o.label}`)); li.append(d) }
    return li
  }))
  if (fuoco) (ul.querySelector(`[data-chiave="${CSS.escape(fuoco)}"]`) as HTMLElement | null)?.focus()
}
export function somma(pose: Posa[], m: Motore, fuori: Cosa[] = []) {
  const { g, ignoti } = m.peso(pose), p = $('somma'), b = document.createElement('b'); b.textContent = `${(g / 1000).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`
  if (!pose.length) return p.replaceChildren(b, ` a zaino vuoto. Nel vano principale ci sono circa ${m.residuo(pose).toLocaleString('it-IT', { maximumFractionDigits: 0 })} litri (stima).`)
  p.replaceChildren(b, ` ${ignoti ? 'più gli oggetti senza peso' : 'zaino compreso'}, ${pose.length === 1 ? 'un oggetto' : `${pose.length} oggetti`}${fuori.length ? ` su ${pose.length + fuori.length}` : ''}. Nel vano principale restano circa ${m.residuo(pose).toLocaleString('it-IT', { maximumFractionDigits: 0 })} litri (stima).`)
}
export interface Azione { nome: string; fa: () => void }
/** Messaggio sotto l'elenco; con `ora` i passi già fatti si spengono e quello in corso si accende. */
export function avvisa(testo: string, azione?: Azione | Azione[], passi?: string[], ora = -1) { const p = $('avviso'); p.hidden = !testo; const t = document.createElement('span'); t.textContent = testo; p.replaceChildren(t); if (passi) { const l = document.createElement('ol'); for (const [i, s] of passi.entries()) { const li = document.createElement('li'); li.textContent = s; if (ora >= 0) { if (i < ora) li.className = 'fatto'; else if (i === ora) li.setAttribute('aria-current', 'step') } l.append(li) } t.append(l) } for (const a of azione ? [azione].flat() : []) { const b = document.createElement('button'); b.type = 'button'; b.textContent = a.nome; b.onclick = a.fa; p.append(b) } }

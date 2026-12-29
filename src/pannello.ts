import type { Motore, Oggetto, Posa } from './motore'
import type { Cosa } from './confronto'
import { cm, kg, numero, tr, voce } from './lingua'
const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E
export interface Azioni { piu(id: string): void; meno(id: string): void; vedi(uid: string): void; recupera(uid: string): void; sposta(uid: string, vano: string): void; via(id: string): void }
const VANI: Record<string, string> = { main: 'nel vano principale', base: 'nello scomparto basso', notebook: 'nella custodia del computer', tablet: 'nella custodia del tablet', organizer: 'nella rete del coperchio', top: 'nella tasca alta', side_l: 'nella tasca sinistra', side_r: 'nella tasca destra', back: 'nella tasca lombare' }
const VANI_EN: Record<string, string> = { main: 'the main compartment', base: 'the bottom compartment', notebook: 'the laptop sleeve', tablet: 'the tablet sleeve', organizer: 'the lid mesh pocket', top: 'the top pocket', side_l: 'the left side pocket', side_r: 'the right side pocket', back: 'the back pocket' }
/** Nome con l'articolo, per le frasi. */
const ARTICOLI: Record<string, string> = { laptop16: 'il notebook da 16″', laptop13: 'il notebook da 13″', tablet: 'il tablet', phone: 'lo smartphone', headset: 'la custodia delle cuffie', camera: 'la fotocamera', lens: 'l’obiettivo', bottle: 'la borraccia', book: 'il libro', power: 'la batteria esterna', charger: 'il caricatore', glasses: 'la custodia degli occhiali', umbrella: 'l’ombrello', wash: 'il beauty case', sweat: 'la felpa' }
const ARTICOLI_EN: Record<string, string> = { laptop16: 'the 16″ laptop', laptop13: 'the 13″ laptop', tablet: 'the tablet', phone: 'the smartphone', headset: 'the headphone case', camera: 'the camera', lens: 'the lens', bottle: 'the bottle', book: 'the book', power: 'the power bank', charger: 'the charger', glasses: 'the glasses case', umbrella: 'the umbrella', wash: 'the toiletry bag', sweat: 'the hoodie' }
export const col = (o: Oggetto) => tr(ARTICOLI, ARTICOLI_EN)[o.id] ?? tr(`«${voce(o.label)}»`, `“${voce(o.label)}”`), maiuscola = (t: string) => t[0].toUpperCase() + t.slice(1)
export const dove = (z: string) => tr(VANI[z], VANI_EN[z] && `in ${VANI_EN[z]}`) ?? z
/** Il vano come destinazione: «sposta nella…», “move to the…”. */
export const alVano = (z: string) => tr(VANI[z], VANI_EN[z] && `to ${VANI_EN[z]}`) ?? z
/** Elenco degli oggetti: quantità, posto assegnato e come riprenderli. */
export function elenco(cat: Oggetto[], pose: Posa[], m: Motore, a: Azioni, fuori: Cosa[], modello: string) {
  const ul = $('oggetti'), fuoco = (document.activeElement as HTMLElement | null)?.dataset.chiave, el = (t: string, testo = '', cl = '') => { const e = document.createElement(t); e.textContent = testo; if (cl) e.className = cl; return e }
  const tasto = (testo: string, chiave: string, fa: () => void, nome?: string) => { const b = el('button', testo) as HTMLButtonElement; b.type = 'button'; b.dataset.chiave = chiave; if (nome) b.setAttribute('aria-label', nome); b.onclick = fa; return b }
  ul.replaceChildren(...cat.map(o => {
    const li = el('li'), qui = pose.filter(p => p.item === o.id), no = fuori.filter(p => p.item === o.id).length, tot = qui.length + no, r = el('div', '', 'riga'), nome = voce(o.label), p = el('p', nome), q = el('div', '', 'quanti'); li.dataset.id = o.id; if (tot) li.className = 'dentro'
    p.append(el('small', `${o.size.map(cm).join(' × ')} cm${o.estimatedMassG == null ? tr(', peso non indicato', ', weight not given') : `, ${numero(o.estimatedMassG)} g`}`)); const giu = tasto('−', `${o.id}-`, () => a.meno(o.id), tr(`Togli ${nome}`, `Remove ${nome}`)), su = tasto('+', `${o.id}+`, () => a.piu(o.id), tr(`Aggiungi ${nome}`, `Add ${nome}`)); giu.disabled = !tot; su.disabled = tot >= 3
    q.append(giu, el('output', String(tot)), su); r.append(p, q); li.append(r)
    if (no) { const d = el('div', '', 'posto'); d.append(el('span', tr(`${no > 1 ? `${no} restano` : 'Resta'} fuori: nel ${modello} litri non c’è posto.`, `${no > 1 ? `${no} are` : 'It’s'} left out: there’s no room in the ${modello}-liter model.`), 'ostacolo')); li.append(d) }
    for (const x of qui) {
      const d = el('div', '', 'posto'), ost = m.ostacoli(x.uid, pose), s = el('span', tr(`Sta ${dove(x.zone)}.`, `It’s ${dove(x.zone)}.`)); d.append(s)
      if (ost.length) { const t = el('span', `${tr('Prima devi togliere', 'First take out')}: ${ost.map(k => col(m.oggetto(k.item))).join(', ')}.`, 'ostacolo'); d.append(t) }
      d.append(tasto(tr('Mostra', 'Show'), `${x.uid}vedi`, () => a.vedi(x.uid), tr(`Mostra ${nome}`, `Show ${nome}`)), tasto(tr('Come lo recupero?', 'How do I get it?'), `${x.uid}come`, () => a.recupera(x.uid), tr(`Come recupero ${nome}?`, `How do I get ${col(o)}?`)))
      for (const z of m.zone(o)) if (z !== x.zone && m.disponi([{ uid: x.uid, item: x.item, vano: z }], pose.filter(k => k !== x)).esclusi.length === 0) d.append(tasto(`${tr('Sposta', 'Move')} ${alVano(z)}`, `${x.uid}${z}`, () => a.sposta(x.uid, z)))
      li.append(d)
    }
    if (o.shape === 'misura' && !tot) { const d = el('div', '', 'posto'); d.append(tasto(tr('Elimina', 'Delete'), `${o.id}via`, () => a.via(o.id), tr(`Elimina ${nome}`, `Delete ${nome}`))); li.append(d) }
    return li
  }))
  if (fuoco) (ul.querySelector(`[data-chiave="${CSS.escape(fuoco)}"]`) as HTMLElement | null)?.focus()
}
export function somma(pose: Posa[], m: Motore, fuori: Cosa[] = []) {
  const { g, ignoti } = m.peso(pose), p = $('somma'), l = numero(m.residuo(pose), 0), n = pose.length, su = n + fuori.length, b = document.createElement('b'); b.textContent = kg(g)
  if (!pose.length) return p.replaceChildren(b, tr(` a zaino vuoto. Nel vano principale ci sono circa ${l} litri (stima).`, ` when empty. The main compartment holds about ${l} liters (estimate).`))
  p.replaceChildren(b, tr(` ${ignoti ? 'più gli oggetti senza peso' : 'zaino compreso'}, ${n === 1 ? 'un oggetto' : `${n} oggetti`}${fuori.length ? ` su ${su}` : ''}. Nel vano principale restano circa ${l} litri (stima).`, ` ${ignoti ? 'plus the items with no weight' : 'including the backpack'}, ${fuori.length ? `${n} of ${su} items` : n === 1 ? 'one item' : `${n} items`}. About ${l} liters left in the main compartment (estimate).`))
}
export interface Azione { nome: string; fa: () => void }
/** Messaggio sotto l'elenco; con `ora` i passi già fatti si spengono e quello in corso si accende. */
export function avvisa(testo: string, azione?: Azione | Azione[], passi?: string[], ora = -1) { const p = $('avviso'); p.hidden = !testo; const t = document.createElement('span'); t.textContent = testo; p.replaceChildren(t); if (passi) { const l = document.createElement('ol'); for (const [i, s] of passi.entries()) { const li = document.createElement('li'); li.textContent = s; if (ora >= 0) { if (i < ora) li.className = 'fatto'; else if (i === ora) li.setAttribute('aria-current', 'step') } l.append(li) } t.append(l) } for (const a of azione ? [azione].flat() : []) { const b = document.createElement('button'); b.type = 'button'; b.textContent = a.nome; b.onclick = a.fa; p.append(b) } }

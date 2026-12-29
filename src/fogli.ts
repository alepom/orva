import dati from '../dati/prodotti.json'
import { Cesta } from './cesta'
import { basta, confronta, type Cosa, type Taglia, type Voce } from './confronto'
import type { Escluso, Motore, Posa } from './motore'
import { cm, euro, kg, numero, tr, voce } from './lingua'
interface Prodotto { id: Taglia; nome: string; uso: string; prezzo: number; frase: string; punti: string[] }
export interface UsoFogli {
  ora(): Taglia; colore(): string; nomeColore(c: string): string; motori: Record<Taglia, Motore>; lista(): Cosa[]; gia(t: Taglia): { pose: Posa[]; esclusi: Escluso[] } | null
  nomi(l: Cosa[]): string; vedi(t: Taglia): void; link(): string; /** ci sono oggetti a cui chi guarda ha dato un nome? */ propri(): boolean
}
const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E, nota = () => tr(dati.nota, dati.notaEn)
type Figlio = Node | string | null | false
const e = (t: string, attr: Record<string, string> = {}, ...f: Figlio[]) => { const x = document.createElement(t); for (const k in attr) x.setAttribute(k, attr[k]); x.append(...f.filter((q): q is Node | string => !!q)); return x }
const tasto = (testo: string, fa: () => void, attr: Record<string, string> = {}) => { const b = e('button', { type: 'button', ...attr }, testo); b.onclick = fa; return b }
const foto = (p: Prodotto, colore: string) => e('img', { src: `./prodotti/${p.id}-${colore}.webp`, alt: tr(`${p.nome} chiuso, visto di tre quarti`, `${p.nome} closed, three-quarter view`), width: '600', height: '800' })
/** Scheda, confronto, carrello e link: un solo foglio che cambia contenuto. */
export class Fogli {
  readonly cesta: Cesta; private u!: UsoFogli; private f = $<HTMLDialogElement>('foglio'); private da: HTMLElement | null = null; private quale = ''
  constructor() {
    let m: Storage | null = null; try { m = localStorage } catch { /* memoria vietata: il carrello vale fino alla chiusura */ } this.cesta = new Cesta(m); this.conta()
    $('foglio-chiudi').onclick = () => this.f.close(); this.f.addEventListener('click', q => { if (q.target === this.f) this.f.close() }); this.f.addEventListener('close', () => { this.quale = ''; this.da?.focus({ preventScroll: true }) })
    addEventListener('storage', () => { this.cesta.rileggi(); this.conta(); if (this.quale === 'carrello') this.carrello() })
  }
  usa(u: UsoFogli) { this.u = u; $('scheda').onclick = () => this.scheda(u.ora()); $('confronta').onclick = () => this.confronto(); $('carrello').onclick = () => this.carrello(); $('condividi').onclick = () => this.condividi() }
  prodotto(id: string) { const p = dati.prodotti.find(p => p.id === id); return p ? { ...p, ...tr<object>({}, p.en) } as unknown as Prodotto : null }
  /** La configurazione attuale, nel formato del link. */
  link() { return this.u.link() }
  /** Il pulsante del carrello, con i pezzi. */
  conta() { const n = this.cesta.vendibili(p => this.prodotto(p)?.prezzo ?? null); $('carrello').textContent = tr('Carrello', 'Cart') + (n ? ` (${n})` : '') }
  private apri(quale: string, titolo: string, ...corpo: Figlio[]) { if (!this.f.open) this.da = document.activeElement as HTMLElement | null; this.quale = quale; this.f.dataset.quale = quale; $('foglio-titolo').textContent = titolo; $('foglio-corpo').replaceChildren(...corpo.filter((q): q is Node | string => !!q)); if (!this.f.open) this.f.showModal(); this.f.scrollTop = 0 }
  private compra(p: Prodotto) { const c = this.u.colore(); return tasto(tr('Aggiungi al carrello', 'Add to cart'), () => { this.cesta.aggiungi(p.id, c); this.conta(); this.carrello(`${p.nome}, ${this.u.nomeColore(c).toLowerCase()}: ${tr('aggiunto', 'added')}.`) }, { class: 'pieno' }) }
  private vedi(p: Prodotto) { return p.id === this.u.ora() ? null : tasto(tr('Guardalo', 'View it'), () => { this.f.close(); this.u.vedi(p.id) }, { 'aria-label': tr(`Guarda ${p.nome} nella scena`, `View ${p.nome} in the scene`) }) }

  scheda(id: Taglia) {
    const p = this.prodotto(id); if (!p) return this.apri('scheda', tr('Prodotto non trovato', 'Product not found'), e('p', {}, tr('Questo zaino non è più in catalogo.', 'This backpack is no longer in the catalog.'))); const z = this.u.motori[id].zaino, [W, H, D] = z.body.max, c = this.u.colore()
    const riga = (a: string, b: string) => e('div', {}, e('dt', {}, a), e('dd', {}, b)), vani = z.zones.map(v => riga(voce(v.label), `${v.max.map((n, i) => cm(n - v.min[i])).join(' × ')} cm`))
    this.apri('scheda', `${p.nome}, ${p.uso.toLowerCase()}`, foto(p, c), e('div', {}, e('p', { class: 'prezzo' }, euro(p.prezzo), e('small', {}, tr(` colore ${this.u.nomeColore(c).toLowerCase()}`, ` in ${this.u.nomeColore(c).toLowerCase()}`))), e('p', {}, p.frase), e('ul', {}, ...p.punti.map(t => e('li', {}, t))), e('div', { class: 'azioni' }, this.compra(p), this.vedi(p), tasto(tr('Confronta i tre', 'Compare all three'), () => this.confronto())),
      e('dl', {}, riga('Volume', `${z.nominalLitres} ${tr('litri', 'liters')}`), riga(tr('Misure da chiuso', 'Size when closed'), `${cm(2 * W)} × ${cm(H)} × ${cm(D)} cm`), riga(tr('Peso da vuoto', 'Empty weight'), `${numero(z.estimatedEmptyMassG)} g`)), e('h3', {}, tr('Vani, larghezza × altezza × profondità', 'Compartments, width × height × depth')), e('dl', {}, ...vani), e('p', { class: 'nota' }, nota())))
  }
  confronto() {
    const { u } = this, l = u.lista(), v = confronta(l, u.motori, t => u.gia(t)), c = u.colore(), b = basta(v), n = l.length, P = v.map(q => this.prodotto(q.id)!)
    const riga = (nome: string, f: (q: Voce, p: Prodotto) => Figlio | Figlio[], cl = '') => e('tr', { role: 'row', ...(cl ? { class: cl } : {}) }, e('th', { scope: 'row', role: 'rowheader' }, nome), ...v.map((q, i) => e('td', { role: 'cell' }, ...[f(q, P[i])].flat())))
    const quanti = (k: number, tot: number) => tot ? `${k} ${tr('su', 'of')} ${tot}` : '–'
    this.apri('confronto', tr('I tre zaini a confronto', 'The three backpacks compared'), e('p', { class: 'esito' }, !n ? tr('Lo zaino è vuoto: scegli un esempio o aggiungi degli oggetti per vedere dove ci stanno.', 'The backpack is empty: pick an example or add some items to see where they fit.') : b ? tr(`Per ${n === 1 ? 'questo oggetto' : `questi ${n} oggetti`} basta ${this.prodotto(b)!.nome}: è il più piccolo in cui ci sta tutto.`, `For ${n === 1 ? 'this item' : `these ${n} items`}, ${this.prodotto(b)!.nome} is enough: it’s the smallest one that holds everything.`) : tr(`In nessuno dei tre ci stanno tutti e ${n} gli oggetti insieme.`, `None of the three holds all ${n} items together.`)),
      e('table', { role: 'table' }, e('thead', { role: 'rowgroup' }, e('tr', { role: 'row' }, e('td', { role: 'cell' }), ...P.map(p => e('th', { scope: 'col', role: 'columnheader', ...(p.id === u.ora() ? { class: 'ora' } : {}) }, foto(p, c), e('b', {}, p.nome), e('span', {}, p.id === u.ora() ? `${p.uso}, ${tr('lo stai guardando', 'you’re viewing it')}` : p.uso))))),
        e('tbody', { role: 'rowgroup' }, n ? riga(tr('Ci stanno', 'Items that fit'), q => [e('b', {}, quanti(q.pose.length, q.tutti)), e('small', {}, q.esclusi.length ? `${tr('fuori', 'left out')}: ${u.nomi(q.esclusi)}` : tr('ci sta tutto', 'everything fits'))]) : null, n ? riga(tr('Li prendi senza spostare altro', 'Within reach without moving anything'), q => quanti(q.subito, q.pose.length)) : null, n ? riga(tr('Li prendi senza aprire la zip principale', 'Within reach without opening the main zipper'), q => quanti(q.chiuso, q.pose.length)) : null,
          riga(n ? tr('Peso con ciò che ci sta', 'Weight with the items that fit') : tr('Peso da vuoto', 'Empty weight'), q => [kg(q.grammi), q.ignoti ? e('small', {}, tr('più gli oggetti senza peso', 'plus the items with no weight')) : null]), riga(tr('Misure da chiuso', 'Size when closed'), q => { const [W, H, D] = u.motori[q.id].zaino.body.max; return `${cm(2 * W)} × ${cm(H)} × ${cm(D)} cm` }), riga(tr('Si apre', 'Opens'), q => q.id === '20' ? tr('in avanti', 'forward') : q.id === '35' ? tr('a libro, più lo sportello in basso', 'like a book, plus the bottom hatch') : tr('a libro', 'like a book')), riga(tr('Prezzo', 'Price'), (_, p) => e('b', {}, euro(p.prezzo))),
          riga('', (_, p) => [this.vedi(p), tasto(tr('Scheda', 'Details'), () => this.scheda(p.id), { 'aria-label': tr(`Scheda di ${p.nome}`, `${p.nome} details`) })], 'tasti'))), e('p', { class: 'nota' }, nota()))
  }
  carrello(detto = '') {
    const { cesta, u } = this, tot = cesta.totale(p => this.prodotto(p)?.prezzo ?? null), rifai = () => { this.conta(); this.carrello() }
    const righe = cesta.righe.map(r => { const p = this.prodotto(r.p), nome = p ? `${p.nome}, ${u.nomeColore(r.c).toLowerCase()}` : tr('Prodotto non più in catalogo', 'Product no longer in the catalog')
      return e('li', {}, p ? foto(p, r.c) : e('i', {}), e('div', {}, e('b', {}, nome), e('span', {}, p ? euro(p.prezzo * r.q) : tr('Non conta nel totale.', 'Not counted in the total.'))), p ? e('div', { class: 'quanti' }, tasto('−', () => { cesta.cambia(r.p, r.c, r.q - 1); rifai() }, { 'aria-label': tr(`Togli un ${nome}`, `Remove one ${nome}`) }), e('output', {}, String(r.q)), (() => { const b = tasto('+', () => { cesta.cambia(r.p, r.c, r.q + 1); rifai() }, { 'aria-label': tr(`Aggiungi un ${nome}`, `Add one ${nome}`) }) as HTMLButtonElement; b.disabled = r.q >= 9; return b })()) : tasto(tr('Togli', 'Remove'), () => { cesta.cambia(r.p, r.c, 0); rifai() })) })
    this.apri('carrello', tr('Carrello', 'Cart'), detto && e('p', { class: 'esito', role: 'status' }, detto), righe.length ? e('ul', {}, ...righe) : e('p', {}, tr('Il carrello è vuoto.', 'Your cart is empty.')), righe.length ? e('p', { class: 'totale' }, tr('Totale ', 'Total '), e('b', {}, euro(tot))) : null, e('p', { class: 'nota' }, tr('È una dimostrazione: qui non si paga e non si spedisce nulla. Il carrello resta solo in questo browser. ', 'This is a demo: nothing is charged or shipped. The cart stays in this browser only. ') + nota()))
  }
  condividi() {
    const url = `${location.origin}${location.pathname}${tr('', '?lang=en')}#${this.u.link()}`, i = e('input', { type: 'text', readonly: '', value: url, 'aria-label': tr('Link alla configurazione', 'Link to this setup') }) as HTMLInputElement, s = e('p', { role: 'status', class: 'esito' }), copia = async () => { i.select(); let ok = false; try { await navigator.clipboard.writeText(url); ok = true } catch { try { ok = document.execCommand('copy') } catch { ok = false } } s.textContent = ok ? tr('Link copiato.', 'Link copied.') : tr('Non riesco a copiarlo da qui: il link è selezionato, copialo a mano.', 'I can’t copy it from here: the link is selected, copy it by hand.') }
    i.onfocus = () => i.select(); this.apri('condividi', tr('Condividi questa configurazione', 'Share this setup'), e('p', {}, tr('Chi apre il link trova lo stesso zaino, con gli stessi oggetti allo stesso posto, colore e luce.', 'Whoever opens the link finds the same backpack, with the same items in the same places, color and light.')), i, tasto(tr('Copia il link', 'Copy link'), () => { void copia() }, { class: 'pieno' }), s, e('p', { class: 'nota' }, this.u.propri() ? tr('I nomi che hai dato ai tuoi oggetti non entrano nel link: chi lo apre vede solo «Oggetto su misura», con misure e peso.', 'The names you gave your items are not part of the link: whoever opens it only sees “Custom item”, with size and weight.') : tr('Nel link ci sono solo scelte tecniche: zaino, colore, luce e oggetti.', 'The link only holds technical choices: backpack, color, light, items and language.')))
  }
}

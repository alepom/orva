import dati from '../dati/prodotti.json'
import { Cesta } from './cesta'
import { basta, confronta, type Cosa, type Taglia, type Voce } from './confronto'
import type { Escluso, Motore, Posa } from './motore'
interface Prodotto { id: Taglia; nome: string; uso: string; prezzo: number; frase: string; punti: string[] }
export interface UsoFogli {
  ora(): Taglia; colore(): string; nomeColore(c: string): string; motori: Record<Taglia, Motore>; lista(): Cosa[]; gia(t: Taglia): { pose: Posa[]; esclusi: Escluso[] } | null
  nomi(l: Cosa[]): string; vedi(t: Taglia): void; link(): string; /** ci sono oggetti a cui chi guarda ha dato un nome? */ propri(): boolean
}
const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E, euro = (n: number) => `${n.toLocaleString('it-IT')} €`, cm = (n: number) => (n / 10).toLocaleString('it-IT', { maximumFractionDigits: 1 }), kg = (g: number) => `${(g / 1000).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`
type Figlio = Node | string | null | false
const e = (t: string, attr: Record<string, string> = {}, ...f: Figlio[]) => { const x = document.createElement(t); for (const k in attr) x.setAttribute(k, attr[k]); x.append(...f.filter((q): q is Node | string => !!q)); return x }
const tasto = (testo: string, fa: () => void, attr: Record<string, string> = {}) => { const b = e('button', { type: 'button', ...attr }, testo); b.onclick = fa; return b }
const foto = (p: Prodotto, colore: string) => e('img', { src: `./prodotti/${p.id}-${colore}.webp`, alt: `${p.nome} chiuso, visto di tre quarti`, width: '600', height: '800' })
/** Scheda, confronto, carrello e link: un solo foglio che cambia contenuto. */
export class Fogli {
  readonly cesta: Cesta; private u!: UsoFogli; private f = $<HTMLDialogElement>('foglio'); private da: HTMLElement | null = null; private quale = ''
  constructor() {
    let m: Storage | null = null; try { m = localStorage } catch { /* memoria vietata: il carrello vale fino alla chiusura */ } this.cesta = new Cesta(m); this.conta()
    $('foglio-chiudi').onclick = () => this.f.close(); this.f.addEventListener('click', q => { if (q.target === this.f) this.f.close() }); this.f.addEventListener('close', () => { this.quale = ''; this.da?.focus({ preventScroll: true }) })
    addEventListener('storage', () => { this.cesta.rileggi(); this.conta(); if (this.quale === 'carrello') this.carrello() })
  }
  usa(u: UsoFogli) { this.u = u; $('scheda').onclick = () => this.scheda(u.ora()); $('confronta').onclick = () => this.confronto(); $('carrello').onclick = () => this.carrello(); $('condividi').onclick = () => this.condividi() }
  prodotto(id: string) { return (dati.prodotti as Prodotto[]).find(p => p.id === id) ?? null }
  /** La configurazione attuale, nel formato del link. */
  link() { return this.u.link() }
  private conta() { const n = this.cesta.vendibili(p => this.prodotto(p)?.prezzo ?? null); $('carrello').textContent = n ? `Carrello (${n})` : 'Carrello' }
  private apri(quale: string, titolo: string, ...corpo: Figlio[]) { if (!this.f.open) this.da = document.activeElement as HTMLElement | null; this.quale = quale; this.f.dataset.quale = quale; $('foglio-titolo').textContent = titolo; $('foglio-corpo').replaceChildren(...corpo.filter((q): q is Node | string => !!q)); if (!this.f.open) this.f.showModal(); this.f.scrollTop = 0 }
  private compra(p: Prodotto) { const c = this.u.colore(); return tasto('Aggiungi al carrello', () => { this.cesta.aggiungi(p.id, c); this.conta(); this.carrello(`${p.nome}, ${this.u.nomeColore(c).toLowerCase()}: aggiunto.`) }, { class: 'pieno' }) }
  private vedi(p: Prodotto) { return p.id === this.u.ora() ? null : tasto('Guardalo', () => { this.f.close(); this.u.vedi(p.id) }, { 'aria-label': `Guarda ${p.nome} nella scena` }) }

  scheda(id: Taglia) {
    const p = this.prodotto(id); if (!p) return this.apri('scheda', 'Prodotto non trovato', e('p', {}, 'Questo zaino non è più in catalogo.')); const z = this.u.motori[id].zaino, [W, H, D] = z.body.max, c = this.u.colore()
    const riga = (a: string, b: string) => e('div', {}, e('dt', {}, a), e('dd', {}, b)), vani = z.zones.map(v => riga(v.label.replace(' estesa', ''), `${v.max.map((n, i) => cm(n - v.min[i])).join(' × ')} cm`))
    this.apri('scheda', `${p.nome}, ${p.uso.toLowerCase()}`, foto(p, c), e('div', {}, e('p', { class: 'prezzo' }, euro(p.prezzo), e('small', {}, ` colore ${this.u.nomeColore(c).toLowerCase()}`)), e('p', {}, p.frase), e('ul', {}, ...p.punti.map(t => e('li', {}, t))), e('div', { class: 'azioni' }, this.compra(p), this.vedi(p), tasto('Confronta i tre', () => this.confronto())),
      e('dl', {}, riga('Volume', `${z.nominalLitres} litri`), riga('Misure da chiuso', `${cm(2 * W)} × ${cm(H)} × ${cm(D)} cm`), riga('Peso da vuoto', `${z.estimatedEmptyMassG.toLocaleString('it-IT')} g`)), e('h3', {}, 'Vani, larghezza × altezza × profondità'), e('dl', {}, ...vani), e('p', { class: 'nota' }, dati.nota)))
  }
  confronto() {
    const { u } = this, l = u.lista(), v = confronta(l, u.motori, t => u.gia(t)), c = u.colore(), b = basta(v), n = l.length, P = v.map(q => this.prodotto(q.id)!)
    const riga = (nome: string, f: (q: Voce, p: Prodotto) => Figlio | Figlio[], cl = '') => e('tr', { role: 'row', ...(cl ? { class: cl } : {}) }, e('th', { scope: 'row', role: 'rowheader' }, nome), ...v.map((q, i) => e('td', { role: 'cell' }, ...[f(q, P[i])].flat())))
    const quanti = (k: number, tot: number) => tot ? `${k} su ${tot}` : '–'
    this.apri('confronto', 'I tre zaini a confronto', e('p', { class: 'esito' }, !n ? 'Lo zaino è vuoto: scegli un esempio o aggiungi degli oggetti per vedere dove ci stanno.' : b ? `Per ${n === 1 ? 'questo oggetto' : `questi ${n} oggetti`} basta ${this.prodotto(b)!.nome}: è il più piccolo in cui ci sta tutto.` : `In nessuno dei tre ci stanno tutti e ${n} gli oggetti insieme.`),
      e('table', { role: 'table' }, e('thead', { role: 'rowgroup' }, e('tr', { role: 'row' }, e('td', { role: 'cell' }), ...P.map(p => e('th', { scope: 'col', role: 'columnheader', ...(p.id === u.ora() ? { class: 'ora' } : {}) }, foto(p, c), e('b', {}, p.nome), e('span', {}, p.id === u.ora() ? `${p.uso}, lo stai guardando` : p.uso))))),
        e('tbody', { role: 'rowgroup' }, n ? riga('Ci stanno', q => [e('b', {}, quanti(q.pose.length, q.tutti)), e('small', {}, q.esclusi.length ? `fuori: ${u.nomi(q.esclusi)}` : 'ci sta tutto')]) : null, n ? riga('Li prendi senza spostare altro', q => quanti(q.subito, q.pose.length)) : null, n ? riga('Li prendi senza aprire la zip principale', q => quanti(q.chiuso, q.pose.length)) : null,
          riga(n ? 'Peso con ciò che ci sta' : 'Peso da vuoto', q => [kg(q.grammi), q.ignoti ? e('small', {}, 'più gli oggetti senza peso') : null]), riga('Misure da chiuso', q => { const [W, H, D] = u.motori[q.id].zaino.body.max; return `${cm(2 * W)} × ${cm(H)} × ${cm(D)} cm` }), riga('Si apre', q => q.id === '20' ? 'in avanti' : q.id === '35' ? 'a libro, più lo sportello in basso' : 'a libro'), riga('Prezzo', (_, p) => e('b', {}, euro(p.prezzo))),
          riga('', (_, p) => [this.vedi(p), tasto('Scheda', () => this.scheda(p.id), { 'aria-label': `Scheda di ${p.nome}` })], 'tasti'))), e('p', { class: 'nota' }, dati.nota))
  }
  carrello(detto = '') {
    const { cesta, u } = this, tot = cesta.totale(p => this.prodotto(p)?.prezzo ?? null), rifai = () => { this.conta(); this.carrello() }
    const righe = cesta.righe.map(r => { const p = this.prodotto(r.p), nome = p ? `${p.nome}, ${u.nomeColore(r.c).toLowerCase()}` : 'Prodotto non più in catalogo'
      return e('li', {}, p ? foto(p, r.c) : e('i', {}), e('div', {}, e('b', {}, nome), e('span', {}, p ? euro(p.prezzo * r.q) : 'Non conta nel totale.')), p ? e('div', { class: 'quanti' }, tasto('−', () => { cesta.cambia(r.p, r.c, r.q - 1); rifai() }, { 'aria-label': `Togli un ${nome}` }), e('output', {}, String(r.q)), (() => { const b = tasto('+', () => { cesta.cambia(r.p, r.c, r.q + 1); rifai() }, { 'aria-label': `Aggiungi un ${nome}` }) as HTMLButtonElement; b.disabled = r.q >= 9; return b })()) : tasto('Togli', () => { cesta.cambia(r.p, r.c, 0); rifai() })) })
    this.apri('carrello', 'Carrello', detto && e('p', { class: 'esito', role: 'status' }, detto), righe.length ? e('ul', {}, ...righe) : e('p', {}, 'Il carrello è vuoto.'), righe.length ? e('p', { class: 'totale' }, 'Totale ', e('b', {}, euro(tot))) : null, e('p', { class: 'nota' }, 'È una dimostrazione: qui non si paga e non si spedisce nulla. Il carrello resta solo in questo browser. ' + dati.nota))
  }
  condividi() {
    const url = `${location.origin}${location.pathname}#${this.u.link()}`, i = e('input', { type: 'text', readonly: '', value: url, 'aria-label': 'Link alla configurazione' }) as HTMLInputElement, s = e('p', { role: 'status', class: 'esito' }), copia = async () => { i.select(); let ok = false; try { await navigator.clipboard.writeText(url); ok = true } catch { try { ok = document.execCommand('copy') } catch { ok = false } } s.textContent = ok ? 'Link copiato.' : 'Non riesco a copiarlo da qui: il link è selezionato, copialo a mano.' }
    i.onfocus = () => i.select(); this.apri('condividi', 'Condividi questa configurazione', e('p', {}, 'Chi apre il link trova lo stesso zaino, con gli stessi oggetti allo stesso posto, colore e luce.'), i, tasto('Copia il link', () => { void copia() }, { class: 'pieno' }), s, e('p', { class: 'nota' }, this.u.propri() ? 'I nomi che hai dato ai tuoi oggetti non entrano nel link: chi lo apre vede solo «Oggetto su misura», con misure e peso.' : 'Nel link ci sono solo scelte tecniche: zaino, colore, luce e oggetti.'))
  }
}

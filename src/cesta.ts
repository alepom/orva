import { COLORI } from './link.ts'
/** Carrello dimostrativo: resta in questo browser, non esiste un pagamento. */
export interface Riga { p: string; c: string; q: number }
interface Dove { getItem(k: string): string | null; setItem(k: string, v: string): void }
const CHIAVE = 'orva-carrello-1'
export class Cesta {
  righe: Riga[] = []; private dove: Dove | null
  constructor(dove: Dove | null) { this.dove = dove; this.rileggi() }
  /** Dati rovinati o di un'altra versione si scartano; i prodotti che non esistono più restano, così si possono dire e togliere. */
  rileggi() {
    this.righe = []; try { const d: unknown = JSON.parse(this.dove?.getItem(CHIAVE) ?? '[]'); if (!Array.isArray(d)) return
      for (const r of d.slice(0, 40)) if (r && typeof r.p === 'string' && r.p.length < 12 && COLORI.includes(r.c) && Number.isInteger(r.q) && r.q > 0) this.metti(r.p, r.c, r.q, false) } catch { /* carrello illeggibile: si riparte da vuoto */ }
  }
  private metti(p: string, c: string, n: number, salva = true) { const r = this.righe.find(k => k.p === p && k.c === c); if (r) r.q = Math.min(9, r.q + n); else this.righe.push({ p, c, q: Math.min(9, n) }); if (salva) this.salva() }
  aggiungi(p: string, c: string) { this.metti(p, c, 1) }
  cambia(p: string, c: string, q: number) { this.righe = this.righe.flatMap(r => r.p !== p || r.c !== c ? [r] : q > 0 ? [{ ...r, q: Math.min(9, q) }] : []); this.salva() }
  get pezzi() { return this.righe.reduce((n, r) => n + r.q, 0) }
  /** Pezzi ancora in vendita: è il numero che si mostra. */
  vendibili(prezzo: (p: string) => number | null) { return this.righe.reduce((n, r) => n + (prezzo(r.p) === null ? 0 : r.q), 0) }
  totale(prezzo: (p: string) => number | null) { return this.righe.reduce((n, r) => n + (prezzo(r.p) ?? 0) * r.q, 0) }
  private salva() { try { this.dove?.setItem(CHIAVE, JSON.stringify(this.righe)) } catch { /* memoria piena o vietata: vale fino alla chiusura */ } }
}

/** Le due lingue della pagina. I testi fissi stanno in index.html (`data-en`), quelli composti nel codice accanto all'italiano, con `tr`. */
export type Lingua = 'it' | 'en'
declare global { interface Window { /** traduce i testi fissi: è definita in index.html, prima del resto */ traduci(l: Lingua): void } }
let ora: Lingua = typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'it'
export const lingua = () => ora
/** Sceglie fra italiano e inglese nel momento in cui il testo serve. */
export const tr = <X>(it: X, en: X): X => ora === 'en' ? en : it
export const numero = (n: number, massimo = 3, minimo = 0) => n.toLocaleString(tr('it-IT', 'en-US'), { minimumFractionDigits: minimo, maximumFractionDigits: massimo })
export const euro = (n: number) => tr(`${numero(n)} €`, `€${numero(n)}`), cm = (n: number) => numero(n / 10, 1), kg = (g: number) => `${numero(g / 1000, 2, 2)} kg`
const VOCI: Record<string, string> = {
  'Notebook 16″': '16″ laptop', 'Notebook 13″': '13″ laptop', 'Cuffie in custodia': 'Headphone case', Fotocamera: 'Camera', Obiettivo: 'Lens', 'Borraccia vuota': 'Empty bottle', Libro: 'Book', 'Batteria esterna': 'Power bank', Caricatore: 'Charger', 'Custodia occhiali': 'Glasses case', 'Ombrello chiuso': 'Folded umbrella', 'Beauty case': 'Toiletry bag', 'Felpa piegata': 'Folded hoodie',
  'Vano principale': 'Main compartment', 'Scomparto basso': 'Bottom compartment', 'Custodia computer': 'Laptop sleeve', 'Custodia tablet': 'Tablet sleeve', 'Rete nel coperchio': 'Lid mesh pocket', 'Rete nel pannello': 'Panel mesh pocket', 'Tasca alta': 'Top pocket', 'Tasca lombare': 'Back pocket', 'Tasca sinistra': 'Left side pocket', 'Tasca destra': 'Right side pocket',
}
/** Nome di un vano o di un oggetto, come sta nei dati; i nomi dati da chi guarda restano come sono. */
export const voce = (t: string) => { const v = t.replace(' estesa', ''); return ora === 'en' ? VOCI[v] ?? v.replace(/^Oggetto su misura (\d+)$/, 'Custom item $1') : v }
/** Cambia lingua, la ricorda e la scrive nell'indirizzo, così chi lo copia condivide la pagina che vede. */
export function parla(l: Lingua) {
  ora = l; window.traduci(l); try { localStorage.setItem('orva-lingua', l) } catch { /* memoria vietata: vale fino alla chiusura */ }
  const u = new URL(location.href); if (l === 'en') u.searchParams.set('lang', 'en'); else u.searchParams.delete('lang'); history.replaceState(null, '', u)
}

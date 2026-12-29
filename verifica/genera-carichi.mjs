// Calcola con il motore i carichi dimostrativi dei modelli da 20 e 35 litri: dati/scenari20.json e scenari35.json. Le liste sono quelle del 28.
import { readFileSync, writeFileSync } from 'node:fs'; import { Motore } from '../src/motore.ts'
const L = f => JSON.parse(readFileSync(new URL(`../dati/${f}.json`, import.meta.url), 'utf8')), cat = L('oggetti').items, casi = L('scenari').cases
const LISTE = Object.fromEntries(['foto-A', 'viaggio', 'fine-settimana'].map(id => [id, casi.find(c => c.id === id).placed.map(p => p.item)])); LISTE.tutto = cat.map(o => o.id)
for (const n of [20, 35]) {
  const m = new Motore(L('orva' + n), cat), cases = Object.entries(LISTE).map(([id, l]) => { const r = m.disponi(l.map((item, i) => ({ uid: `${item}-${i}`, item })), [], 6000), v = m.verifica(r.pose); if (v) throw new Error(id + JSON.stringify(v)); console.log(n, id, `${r.pose.length}/${l.length}`, 'fuori', r.esclusi.map(e => e.item).join(' ') || '-', '|', r.pose.map(p => `${p.item}@${p.zone}[${p.min}]${p.orientation}`).join(' ')); return { id, placed: r.pose.map(({ item, zone, min, orientation }) => ({ item, zone, min, orientation })), rejected: r.esclusi.map(e => e.item) } })
  writeFileSync(new URL(`../dati/scenari${n}.json`, import.meta.url), JSON.stringify({ generatedBy: 'verifica/genera-carichi.mjs', cases }, null, 1) + '\n')
}

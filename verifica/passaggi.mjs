// Prove dei percorsi della visita: spazio libero lungo tutto il tragitto, casi senza passaggio. node verifica/passaggi.mjs [20|28|35]
import { readFileSync } from 'node:fs'; import { strict as assert } from 'node:assert'; import { Motore } from '../src/motore.ts'; import { Passaggi, soglia, RAGGIO } from '../src/passaggi.ts'
const leggi = f => JSON.parse(readFileSync(new URL(`../dati/${f}.json`, import.meta.url), 'utf8')), MOD = process.argv[2] ?? '28', z = leggi('orva' + MOD), SOGLIA = soglia(z), cat = leggi('oggetti').items, casi = leggi(MOD === '28' ? 'scenari' : 'scenari' + MOD).cases, m = new Motore(z, cat), A = 33 * Math.PI / 180
const cammina = (P, via) => { let min = 1e9; for (let i = 1; i < via.length; i++) for (let k = 0; k <= 60; k++) min = Math.min(min, P.distanza(via[i - 1].map((v, j) => v + (via[i][j] - v) * k / 60))); return min }
const prova = (nome, pose, dillo) => {
  const t = performance.now(), P = new Passaggi(m, pose, A); let da = SOGLIA, minimo = 1e9; const righe = [], viste = {}
  for (const [k, s] of [['panoramica', P.panoramica(da)], ['apertura', P.apertura(da)]]) { righe.push([k, s && [s.p, s.verso.map(Math.round), s.via.length, +s.vista.toFixed(2)]]); if (s) { const d = cammina(P, s.via); minimo = Math.min(minimo, d) } }
  for (const p of pose) { const s = P.verso(p.uid, SOGLIA); viste[p.item] = !!s; righe.push([p.item, s && [s.p, s.verso.map(Math.round), s.via.length, +s.vista.toFixed(2)]]); if (s) minimo = Math.min(minimo, cammina(P, s.via)) }
  assert(minimo >= RAGGIO - .5, `${nome}: solo ${minimo} mm`); if (dillo) { console.log(nome, 'passaggio', P.praticabile, 'spazio minimo', minimo === 1e9 ? '-' : minimo.toFixed(1), Math.round(performance.now() - t), 'ms'); for (const [a, b] of righe) console.log('   ', a.padEnd(12), JSON.stringify(b)) } return { P, viste } }
const uid = c => c.placed.map((p, i) => ({ ...p, uid: `${p.item}-${i}` }))
for (const id of ['foto-A', 'foto-B', 'fine-settimana', 'viaggio', 'tutto']) { const c = casi.find(k => k.id === id); if (c) prova(id, uid(c), true) }
prova('vuoto', [], true)
const mia = (id, size) => m.aggiungi({ id, label: id, size, estimatedMassG: 500, shape: 'misura', allowedZones: ['main'], orientations: ['xyz', 'yxz'] })
mia('cassa', [284, 334, 104]); mia('tappo', [142, 76, 56]); mia('cuneo', [34, 44, 56])
const chiedi = l => m.disponi(l.map((item, i) => ({ uid: `${item}-${i}`, item })))
if (MOD === '28') { const e = chiedi(['cassa', 'tablet']); assert(!e.esclusi.length); const x = prova('tablet sotto una cassa', e.pose, true); assert(!x.viste.tablet) }
if (MOD === '28') { const e = chiedi(['cassa', 'tappo', 'cuneo', 'cuneo', 'laptop16']); assert(!e.esclusi.length); const x = prova('senza passaggio', e.pose, true); assert(!x.P.praticabile) }
let n = 0, senza = 0, viste = 0, tot = 0, seme = 7; const caso = () => (seme = seme * 16807 % 2147483647) / 2147483647
for (let i = 0; i < 40; i++) { const l = Array.from({ length: 1 + Math.floor(caso() * 9) }, (_, j) => ({ uid: `r${j}`, item: cat[Math.floor(caso() * cat.length)].id })), e = m.disponi(l), r = prova(`caso ${i}`, e.pose, false); n++; if (!r.P.praticabile) senza++; for (const k in r.viste) { tot++; if (r.viste[k]) viste++ } }
console.log(`${n} carichi casuali: ${senza} senza passaggio, ${viste} oggetti su ${tot} con un punto di vista da dentro`)

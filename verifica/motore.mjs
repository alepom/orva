// Prove indipendenti del motore: regole ricalcolate qui, non prese da src/motore.ts. node verifica/motore.mjs [20|28|35]
import { readFileSync } from 'node:fs'; import { strict as assert } from 'node:assert'; import { Motore, gira } from '../src/motore.ts'
const leggi = f => JSON.parse(readFileSync(new URL(`../dati/${f}.json`, import.meta.url), 'utf8')), MOD = process.argv[2] ?? '28', z = leggi('orva' + MOD), cat = leggi('oggetti').items, casi = MOD === '28' ? leggi('scenari').cases : leggi('scenari' + MOD).cases.map(c => ({ ...c, expected: { valid: true } }))
const m = new Motore(z, cat), vani = new Map(z.zones.map(v => [v.id, v])), it = new Map(cat.map(o => [o.id, o])), ammessi = o => { const a = o.allowedZones.filter(q => vani.has(q)); return vani.has('base') && a.includes('main') ? [...a, 'base'] : a }, uid = c => c.placed.map((p, i) => ({ ...p, uid: `${p.item}-${i}` }))
function valido(pose) {   // seconda scrittura delle regole del kit
  const S = pose.map(p => { const s = [...p.orientation].map(k => it.get(p.item).size['xyz'.indexOf(k)]); return { ...p, max: p.min.map((n, i) => n + s[i]) } })
  for (const [i, b] of S.entries()) { const v = vani.get(b.zone); assert(ammessi(it.get(b.item)).includes(b.zone)); assert(it.get(b.item).orientations.includes(b.orientation))
    for (let k = 0; k < 3; k++) assert(b.min[k] >= v.min[k] + 2 && b.max[k] <= v.max[k] - 2, `${b.item} esce da ${b.zone}`)
    if (v.upperLimitAbsXPlusY) assert(Math.max(-b.min[0], b.max[0]) + b.max[1] + 4 <= v.upperLimitAbsXPlusY)
    for (const id of v.subtract ?? []) { const q = vani.get(id); assert([0, 1, 2].some(k => b.min[k] >= q.max[k] + 2 || q.min[k] >= b.max[k] + 2)) }
    for (const a of S.slice(0, i)) assert([0, 1, 2].some(k => b.min[k] >= a.max[k] + 2 || a.min[k] >= b.max[k] + 2), `${a.item} e ${b.item}`) } }
for (const c of casi) { if (c.custom) m.aggiungi(c.custom); const p = uid(c), e = m.verifica(p); if (c.expected.valid) { if (e) console.log('  nota', c.id, e); assert(!e || ['SUPPORT', 'STRAP'].includes(e.motivo), c.id) } else assert.equal(e?.motivo, c.expected.reason, c.id); if (c.expected.cameraBlockers && p.some(q => q.item === 'camera')) assert.deepEqual(m.ostacoli(p.find(q => q.item === 'camera').uid, p).map(q => q.item), c.expected.cameraBlockers, c.id) }
console.log(`== ORVA ${MOD}: casi`, casi.length, 'ok')
const chiedi = l => l.map((item, i) => ({ uid: `${item}-${i}`, item })), nomi = cat.map(o => o.id)
const liste = { fotografo: ['laptop16', 'tablet', 'camera', 'lens', 'book', 'glasses', 'bottle', 'phone'], settimana: ['laptop13', 'sweat', 'charger', 'power', 'umbrella', 'phone'], viaggio: ['laptop13', 'headset', 'wash', 'bottle', 'umbrella', 'glasses'], tutto: nomi, 'due borracce': ['bottle', 'bottle', 'umbrella'], 'due portatili': ['laptop16', 'laptop13'] }
for (const [n, l] of Object.entries(liste)) { const t = performance.now(), r = m.disponi(chiedi(l)), ms = performance.now() - t; valido(r.pose); assert(!m.verifica(r.pose), n); assert.equal(r.pose.length + r.esclusi.length, l.length); assert.deepEqual(m.disponi(chiedi(l)), r); console.log(n, `${r.pose.length}/${l.length}`, `${ms.toFixed(0)} ms`, `${r.nodi} nodi`, r.esclusi.map(e => `${e.item}:${e.motivo}`).join(' '), '|', r.pose.map(p => `${p.item}@${p.zone}[${p.min}]${p.orientation}`).join(' ')) }
let s = 7; const caso = () => (s = s * 16807 % 2147483647) / 2147483647; let n = 0, max = 0, dentro = 0
for (; n < 150; n++) { const l = nomi.filter(() => caso() < .45), t = performance.now(), r = m.disponi(chiedi(l)); max = Math.max(max, performance.now() - t); valido(r.pose); assert(!m.verifica(r.pose)); dentro += r.pose.length / Math.max(1, l.length); for (const e of r.esclusi) assert.equal(e.motivo, 'spazio') }
console.log(`${n} liste casuali valide, sistemati in media ${(dentro / n * 100).toFixed(0)}%, tempo massimo ${max.toFixed(0)} ms`)
// sequenze di aggiunte, rimozioni e spostamenti come le fa l'interfaccia: dopo ogni passo tutto resta appoggiato
{ let passi = 0, persi = 0, lungo = 0, tolti = 0, k = 0
  for (let g = 0; g < 40; g++) { let P = []; for (let i = 0; i < 40; i++) { const c = caso(), t = performance.now()
    if (c < .6) { const n = { uid: `s${k++}`, item: nomi[Math.floor(caso() * nomi.length)] }; if (P.filter(p => p.item === n.item).length > 2) continue; const e = m.disponi([n], P); if (!e.esclusi.length) P = e.pose; else { const f = m.disponi([...P.map(p => ({ uid: p.uid, item: p.item })), n]); if (!f.esclusi.length) P = f.pose } }
    else if (P.length) { const p = P[Math.floor(caso() * P.length)]; let q = P.filter(x => x !== p); if (c > .85) { const v = ammessi(it.get(p.item)).find(z => z !== p.zone); if (!v) continue; const e = m.disponi([{ uid: p.uid, item: p.item, vano: v }], q); if (e.esclusi.length) continue; q = e.pose } const r = m.assesta(q); assert.equal(r.pose.length + r.fuori.length, q.length); persi += r.fuori.length; tolti++; P = r.pose }
    lungo = Math.max(lungo, performance.now() - t); passi++; valido(P); assert(!m.verifica(P), JSON.stringify(m.verifica(P))) } }
  console.log(`${passi} passi in sequenza, tutti validi; ${tolti} rimozioni o spostamenti, ${persi} oggetti rimasti senza posto, passo più lungo ${lungo.toFixed(0)} ms`) }
// trascinamento: ogni posto proposto vicino al puntatore rispetta le regole, e resta valido dopo il riassetto
{ let proposti = 0, vuoti = 0, lungo = 0, passo = 0
  for (let g = 0; g < 40; g++) { let P = m.disponi(chiedi(nomi.filter(() => caso() < .4))).pose; for (let i = 0; i < 40; i++) {
    const vecchio = P.length && caso() < .6 ? P[Math.floor(caso() * P.length)] : null, item = vecchio?.item ?? nomi[Math.floor(caso() * nomi.length)], o = it.get(item), ok = ammessi(o), z = ok[Math.floor(caso() * ok.length)], q = P.filter(p => p !== vecchio), t = performance.now()
    const p = m.vicino({ uid: vecchio?.uid ?? `t${g}-${i}`, item, vano: z }, [(caso() * 2 - 1) * vani.get('main').max[0], 18 + caso() * (vani.get('main').max[1] - 18)], q, o.orientations[0]); lungo = Math.max(lungo, performance.now() - t); passo++; if (!p) { vuoti++; continue } proposti++
    valido([...q, p]); const r = m.assesta([...q, p]); assert(!m.verifica(r.pose)); assert.equal(r.pose.length + r.fuori.length, q.length + 1); P = r.pose.length > 9 ? r.pose.slice(0, 0) : r.pose } }
  console.log(`${passo} trascinamenti casuali: ${proposti} posti proposti, tutti validi; ${vuoti} senza posto; ricerca più lunga ${lungo.toFixed(1)} ms`) }

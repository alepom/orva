// Ogni oggetto, da solo, in ogni vano ammesso: ci sta? E il coperchio, ruotando sulla cerniera, lo libera?
import {readFileSync} from 'node:fs';
const radice = process.argv[2] ?? '../dati/', leggi = f => JSON.parse(readFileSync(new URL(radice+f+'.json', import.meta.url), 'utf8'));
const m = leggi('orva28'), items = leggi('oggetti').items, cases = leggi('scenari').cases, g = m.clearance, [hx,, hz] = m.hinge.point;
const Z = Object.fromEntries(m.zones.map(q => [q.id, q])), ruota = (s, o) => [...o].map(k => s['xyz'.indexOf(k)]);
const entra = (a, b, q) => [0, 1, 2].every(k => a[k] >= q.min[k]+g && b[k] <= q.max[k]-g) && !(q.upperLimitAbsXPlusY && Math.max(Math.abs(a[0]), Math.abs(b[0]))+b[1]+2*g > q.upperLimitAbsXPlusY)
  && !(q.subtract ?? []).some(id => [0, 1, 2].every(k => a[k] < Z[id].max[k]+g && Z[id].min[k] < b[k]+g));
let tot = 0;
for (const o of items) { const r = [];
  for (const id of o.allowedZones) { const q = Z[id], ok = o.orientations.some(or => { const s = ruota(o.size, or);
      for (let x = q.min[0]+g; x <= q.max[0]-g-s[0]; x += 2) for (let y = q.min[1]+g; y <= q.max[1]-g-s[1]; y += 4) for (const zz of [q.min[2]+g, q.max[2]-g-s[2]]) if (zz >= q.min[2]+g && entra([x, y, zz], [x+s[0], y+s[1], zz+s[2]], q)) return true; return false; }); r.push(id+(ok ? ' sì' : ' NO')); tot += ok; }
  console.log(o.id.padEnd(10), r.join(', ')); }
console.log('combinazioni oggetto-vano possibili:', tot);
const q = Z.main, bordo = -hx-8, lim = bordo-hx, rho = (x, z) => Math.hypot(x-hx, Math.max(0, z-hz));
console.log(`coperchio: bordo interno a ${lim} mm dal perno; punto peggiore del vano ${rho(q.max[0]-g, q.max[2]-g).toFixed(1)} mm`);
for (const c of cases.slice(0, 2)) for (const p of c.placed) if (Z[p.zone].frame === 'body' && !Z[p.zone].external) { const s = ruota(items.find(i => i.id === p.item).size, p.orientation), d = rho(p.min[0]+s[0], p.min[2]+s[2]); if (d > lim) console.log('URTO', c.id, p.item, d.toFixed(1)); }

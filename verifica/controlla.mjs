// Test di riferimento del brief. Esecuzione locale, senza dipendenze esterne.
// Questo modello verifica pose assegnate. Non risolve il problema di impacchettamento.
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
const data = file => JSON.parse(readFileSync(new URL('../dati/'+file+'.json',import.meta.url), 'utf8'));
const model=data('orva28'), items=data('oggetti').items, cases=data('scenari').cases;
const zones=new Map(model.zones.map(z=>[z.id,z]));
const gap=model.clearance;
const positive = v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&n>0);
const indices=[0,1,2];
const permutations=['xyz','xzy','yxz','yzx','zxy','zyx'];
const rotate = (vec,order) => [...order].map(k=>vec['xyz'.indexOf(k)]);
function collision(a,b,axes=indices){
  return axes.every(k=>a.min[k]<b.max[k]+gap && b.min[k]<a.max[k]+gap);
}
function makeBox(p,object){
  assert(positive(object.size));
  assert(p.min.length===3 && p.min.every(Number.isFinite));
  const size=rotate(object.size,p.orientation);
  return {...p,max:p.min.map((n,k)=>n+size[k])};
}
function testCase(c){
 const catalog=new Map([...items,...(c.custom?[c.custom]:[])].map(o=>[o.id,o]));
 const boxes=[];
 let massWithBagG=model.estimatedEmptyMassG;
 for(const p of c.placed){
   const o=catalog.get(p.item),zone=zones.get(p.zone);
   assert(o && zone,'ID di oggetto o vano sconosciuto');
   if(!o.orientations.includes(p.orientation)) return {valid:false,reason:'ROTATION'};
   if(!o.allowedZones.includes(p.zone)) return {valid:false,reason:'ZONE'};
   const b=makeBox(p,o);
   if(indices.some(k=>b.min[k]<zone.min[k]+gap || b.max[k]>zone.max[k]-gap)) return {valid:false,reason:'MARGIN'};
   if(zone.upperLimitAbsXPlusY && Math.max(Math.abs(b.min[0]),Math.abs(b.max[0]))+b.max[1]+2*gap>zone.upperLimitAbsXPlusY)
     return {valid:false,reason:'SHOULDER'};
   if((zone.subtract||[]).some(id=>collision(b,zones.get(id)))) return {valid:false,reason:'RESERVED'};
   if(boxes.some(other=>collision(b,other))) return {valid:false,reason:'OVERLAP'};
   boxes.push(b);massWithBagG+=o.estimatedMassG;
 }
 // Coperchio ribaltato e cinghie aperte. Esaminiamo solo il corridoio rettilineo +Z della fotocamera.
 const cam=boxes.find(b=>b.item==='camera');
 const cameraBlockers=cam?boxes.filter(b=>b!==cam&&zones.get(b.zone).frame==='body'&&
    b.min[2]>=cam.max[2]+gap&&collision(b,cam,[0,1])).map(b=>b.item):[];
 // Il coperchio ruota a sinistra: ciò che sta in quella tasca lo ferma verso 144° (misurato sul modello, interno.urti).
 const lidBlockers=boxes.filter(b=>b.zone==='side_l').map(b=>b.item);
 return {valid:true,cameraBlockers,massWithBagG,...(lidBlockers.length?{lidBlockers}:{})};
}
assert.equal(items.length,15);assert.equal(new Set(items.map(x=>x.id)).size,items.length);
assert.equal(zones.size,8);
for(const o of items){
 assert(positive(o.size)&&o.estimatedMassG>0);
 assert(o.orientations.length&&o.orientations.every(x=>permutations.includes(x)));
 assert(o.allowedZones.length&&o.allowedZones.every(z=>zones.has(z)));
}
for(const c of cases){
 const got=testCase(c);
 assert.deepEqual(got,c.expected,c.id);
 console.log('OK',c.id,JSON.stringify(got));
}
const [a,b]=cases;
assert.deepEqual(a.placed.map(p=>p.item),b.placed.map(p=>p.item));
assert.deepEqual(a.placed.filter(p=>p.item!=='phone'),b.placed.filter(p=>p.item!=='phone'));
const panel=cases.find(c=>c.id==='ripiano').custom, main=zones.get('main');
assert(panel.orientations.every(o=>rotate(panel.size,o).some((n,k)=>n+2*gap>main.max[k]-main.min[k])));
const sweatshirt={id:'rotazione-felpa',placed:[{item:'sweat',zone:'main',min:[-125,25,65],orientation:'yxz'}]};
assert.equal(testCase(sweatshirt).valid,true);
console.log(cases.length+' casi superati. Pose statiche, non certificazione fisica.');

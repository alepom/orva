import * as T from 'three'
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ErroreRete, Glb, Hdr } from './scarica'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { Materiali, cuciture, ombraRete, uni, type Dati, type Trame } from './materiali'
import { campoCuciture, segnaRiposo, type Campo } from './dettagli'
import { Stanza } from './luce'
import { Resa } from './resa'
import { Carico } from './carico'
import { Diagnosi } from './diagnosi'
import { Ispezione, Punti, type Veste } from './ispezione'
import { Trascina } from './trascina'
import { Racconto } from './racconto'
import { Visita, VARCO } from './visita'
import { Aria } from './aria'
import { Motore, type Oggetto, type Posa, type Terna, type Zaino } from './motore'
import { alVano, avvisa, col, elenco, maiuscola, somma } from './pannello'
import { cm, euro, lingua, numero, parla, tr, voce } from './lingua'
import { TAGLIE, eTaglia, type Cosa as Voluto, type Taglia } from './confronto'
import { eLink, leggi, scrivi, suMisura, type Letto } from './link'
import { Fogli } from './fogli'
import dati20 from '../dati/orva20.json'
import dati28 from '../dati/orva28.json'
import dati35 from '../dati/orva35.json'
import casi20 from '../dati/scenari20.json'
import casi35 from '../dati/scenari35.json'
import datiOggetti from '../dati/oggetti.json'
import casi28 from '../dati/scenari.json'
import datiTinte from '../dati/materiali.json'

/** Punti liberi del tavolo dove il racconto appoggia gli oggetti tolti, per ogni modo di aprire lo zaino. */
const POSTI: Record<'libro' | 'basso' | 'porta', [number, number][]> = { libro: [[-.60, -.46], [-.22, -.74], [-.84, -.80], [.72, -.80]], basso: [[-.66, .16], [.62, -.36], [.14, -.78], [.76, -.84]], porta: [[-.58, -.50], [.60, -.56], [-.74, -.84], [.76, -.86]] }
const stretto = matchMedia('(max-width: 860px)'), $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E, tela = $<HTMLCanvasElement>('scena'), palco = $('palco'), fermo = matchMedia('(prefers-reduced-motion: reduce)').matches
/** Sotto zero il tempo è quello dello sportello basso: a zero lo zaino è chiuso in entrambe le animazioni (interno.PORTA). */
const FINE = 125 / 30, DISTESO = 24 / 30, PORTA0 = 130 / 30, PORTA = -2, B = (x: number, y: number, z: number) => new T.Vector3(x, z, -y)       // coordinate di Blender
/** Verso del sole, forza, tinta ed esposizione: gli stessi di LUCI ed ESPO in generatore/orva.py. */
const LUCI = {
  mattino: { raggi: [.80, .46, -.50], forza: 5.6, tinta: [1, .91, .80], espo: -.10, stanza: true, rimbalzo: 1, fondo: [.45, .40, .33] },
  tramonto: { raggi: [.86, .42, -.285], forza: 5.4, tinta: [1, .70, .43], espo: .10, stanza: true, rimbalzo: .7, fondo: [.40, .30, .22] },
  limbo: { raggi: [.80, .46, -.50], forza: 0, tinta: [1, 1, 1], espo: .62, stanza: false, rimbalzo: .55, fondo: [.5, .5, .49] },
} as const
type Luce = keyof typeof LUCI
type Vista = [T.Vector3, T.Vector3, number]
interface Caso { id: string; placed: { item: string }[]; rejected?: (string | { item: string })[] }
const DATI: Record<Taglia, { zaino: Zaino; casi: Caso[] }> = { 20: { zaino: dati20 as unknown as Zaino, casi: casi20.cases }, 28: { zaino: dati28 as unknown as Zaino, casi: casi28.cases as unknown as Caso[] }, 35: { zaino: dati35 as unknown as Zaino, casi: casi35.cases } }
/** Uno zaino caricato, con tutto ciò che dipende dal suo modello. */
interface Filo { e: number[][]; i: number[][] }
interface Banco { id: Taglia; g: T.Group; zaino: T.Object3D; parti: T.Object3D; moti: { mix: T.AnimationMixer; az: T.AnimationAction[] }[]; motore: Motore; cose: Carico; esame: Ispezione; diagnosi: Diagnosi; V: Record<string, Vista> | null; quadro: [T.Vector3, number, T.Vector3, number]; cuci: Campo[] }

async function avvia() {
  const m = new T.LoadingManager(); m.onProgress = (_, a, b) => { $('barra').style.width = `${a / b * 100}%` }
  const json = <X>(u: string) => fetch(u).catch(() => { throw new ErroreRete(u) }).then(x => { if (!x.ok) throw new ErroreRete(u); return x.json() as Promise<X> }), gl = new Glb(m).setMeshoptDecoder(MeshoptDecoder), M = './modelli/', hdrl = new Hdr(m).setDataType(T.FloatType)
  const catalogo = [...datiOggetti.items] as unknown as Oggetto[], motori = Object.fromEntries(TAGLIE.map(t => [t, new Motore(DATI[t].zaino, catalogo)])) as Record<Taglia, Motore>
  /** Aggiunge al catalogo di tutti i modelli gli oggetti su misura. */
  const nuovi = (l: Oggetto[]) => { for (const o of l) { catalogo.push(o); for (const t of TAGLIE) motori[t].aggiungi(o) } }
  const daLink: Letto | null = eLink(location.hash) ? leggi(location.hash, catalogo, motori) : null; if (daLink) nuovi(daLink.propri)
  const mod0 = daLink?.modello ?? '28', via0 = (t: Taglia) => t === '28' ? M : `${M}${t}/`
  // i file partono subito; la grafica si accende dopo il primo disegno della pagina, che altrimenti resterebbe bianca
  const file = Promise.all([gl.loadAsync(via0(mod0) + 'zaino.glb'), gl.loadAsync(via0(mod0) + 'parti.glb'), gl.loadAsync(M + 'studio.glb'), hdrl.loadAsync(M + 'ambiente-mattino.hdr'), ...['zaino', 'parti', 'oggetti', 'studio'].map(k => json<Record<string, Dati>>(`${M}${k}.json`)), json<Trame>(M + 'trame.json'), new T.ImageLoader(m).loadAsync(M + 'lut.png').catch(() => { throw new ErroreRete('lut.png') })] as const) as unknown as Promise<[Awaited<ReturnType<GLTFLoader['loadAsync']>>, Awaited<ReturnType<GLTFLoader['loadAsync']>>, Awaited<ReturnType<GLTFLoader['loadAsync']>>, T.DataTexture, Record<string, Dati>, Record<string, Dati>, Record<string, Dati>, Record<string, Dati>, Trame, HTMLImageElement]>; file.catch(() => {}); await new Promise(k => { requestAnimationFrame(() => setTimeout(k)); setTimeout(k, 300) })
  const r = new T.WebGLRenderer({ canvas: tela, antialias: false, powerPreference: 'high-performance' }); r.toneMapping = T.NoToneMapping; r.outputColorSpace = T.LinearSRGBColorSpace; r.info.autoReset = false
  const punti0 = json<Filo>(via0(mod0) + 'cuciture.json'); punti0.catch(() => {})
  const [zaino0, parti0, studio, hdr, dz, dp, dogg, ds, trame, lutImg] = await file
  const s = new T.Scene(), c = new T.PerspectiveCamera(19.2, 1.5, .05, 12)

  // materiali e ombre
  const mat = new Materiali({ ...ds, ...dogg, ...dp, ...dz }, trame, Math.min(8, r.capabilities.getMaxAnisotropy()), new T.TextureLoader(m), matchMedia('(pointer: coarse)').matches ? '10' : '18'), ombra = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: T.DoubleSide }); ombra.shadowSide = T.DoubleSide
  const vesti = (g: T.Object3D) => g.traverse(o => { const q = o as T.Mesh; if (!q.isMesh) return; q.receiveShadow = true; q.castShadow = !/^thread/.test((q.material as T.Material).name); q.frustumCulled = !q.morphTargetInfluences; q.material = mat.prendi((q.material as T.Material).name) })
  const rete = (g: T.Object3D) => g.traverse(o => { const q = o as T.Mesh; if (!q.isMesh) return; if (/organizer_ombra/.test(q.name)) { q.material = ombra; q.receiveShadow = false; q.renderOrder = -1; q.userData.ombra = q.customDepthMaterial = ombraRete() } else if (/organizer_mesh/.test(q.name)) q.castShadow = false }), nome = (o: T.Object3D) => o.name + (o.parent?.name ?? ''), sagome: T.Mesh[] = [], rovere: T.Object3D[] = [], limbo: T.Object3D[] = []
  studio.scene.traverse(o => { const q = o as T.Mesh; if (!q.isMesh) return; const n = nome(q); if (/finestra/.test(n) || (/ulivo/.test(n) && !/001/.test(n))) { q.material = ombra; q.castShadow = true; q.renderOrder = -1; sagome.push(q) } else { q.material = mat.prendi((q.material as T.Material).name); q.receiveShadow = true; q.castShadow = /ulivo/.test(n); if (q.castShadow) sagome.push(q); (/limbo/.test(n) ? limbo : rovere).push(q) } })
  // parete d'angolo a destra: chiude la stanza quando lo zaino si guarda di lato
  for (const q of [...rovere]) if (/wall/.test(nome(q))) { const g = new T.Group(); g.rotation.y = -Math.PI / 2; g.position.set(1.7, 0, 1.7); g.add(q.clone()); studio.scene.add(g); rovere.push(g) }
  const base = new T.Group(), GIRO = T.MathUtils.degToRad(-25), PIEDE = B(0, .09, 0); base.rotation.y = GIRO; base.position.copy(PIEDE); s.add(base, studio.scene)

  // curva colore di Blender
  const cv = document.createElement('canvas'); cv.width = lutImg.width; cv.height = lutImg.height; const x2 = cv.getContext('2d', { willReadFrequently: true })!; x2.drawImage(lutImg, 0, 0); const px = x2.getImageData(0, 0, cv.width, cv.height).data, N = 33, cubo = new Uint8Array(N ** 3 * 4)
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let a = 0; a < N; a++) { const i = (b * N * N + g * N + a) * 4, j = ((N - 1 - g) * cv.width + b * N + a) * 4; cubo.set([px[j], px[j + 1], px[j + 2], 255], i) }
  const lut = new T.Data3DTexture(cubo, N, N, N); lut.minFilter = lut.magFilter = T.LinearFilter; lut.needsUpdate = true

  // luci: ognuna porta il proprio panorama; le sagome fuori campo girano con il sole
  const mobile = matchMedia('(pointer: coarse)').matches, stanze = new Map<Luce, { st: Stanza; env: T.Texture }>(), entra = (k: Luce, h: T.DataTexture) => { h.mapping = T.EquirectangularReflectionMapping; const p = new T.PMREMGenerator(r), q = { st: new Stanza(h), env: p.fromEquirectangular(h).texture }; p.dispose(); stanze.set(k, q); return q }
  const prima0 = entra('mattino', hdr), resa = new Resa(r, s, c, prima0.st, lut, mobile ? { campioni: 96, cupole: 3, ombraSole: 2048, ombraCupola: 768 } : { campioni: 192, cupole: 4, ombraSole: 4096, ombraCupola: 1024 })
  const quinte = new T.Group(); studio.scene.updateMatrixWorld(true); studio.scene.add(quinte); quinte.position.copy(B(0, 0, .3)); quinte.updateMatrixWorld(true); for (const q of sagome) if (q.material === ombra) quinte.attach(q)
  const terna = (d: T.Vector3) => { const x = d.clone().cross(new T.Vector3(0, 1, 0)).normalize(); return new T.Matrix4().makeBasis(x, x.clone().cross(d), d) }, giro0 = terna(B(.80, .46, -.50).normalize()).invert()
  let luceOra = 'mattino' as Luce, luceChiesta = 'mattino' as Luce
  const illumina = async (k: Luce) => {
    luceChiesta = k; const q = stanze.get(k) ?? entra(k, await hdrl.loadAsync(`${M}ambiente-${k}.hdr`)); if (luceChiesta !== k) return
    const l = LUCI[k]; luceOra = k; s.environment = q.env; s.background = sfondo = new T.Color(...l.fondo); for (const o of rovere) o.visible = l.stanza; for (const o of limbo) o.visible = !l.stanza
    const v = B(...(l.raggi as unknown as Terna)); quinte.quaternion.setFromRotationMatrix(terna(v.clone().normalize()).multiply(giro0)); s.updateMatrixWorld(true); uni.rimbalzo.value = l.rimbalzo; resa.esposizione = 2 ** l.espo; resa.luce(q.st, v, l.forza, new T.Color().setRGB(...(l.tinta as unknown as Terna), T.LinearSRGBColorSpace), l.stanza ? sagome : [], 3.4); tocca = true
    for (const b of document.querySelectorAll<HTMLButtonElement>('#luci button')) b.setAttribute('aria-pressed', String(b.dataset.luce === k))
  }

  // apertura: zaino e parti mobili seguono lo stesso tempo
  const moto = (g: T.Object3D, clip: T.AnimationClip[]) => { const mix = new T.AnimationMixer(g); return { mix, az: clip.map(a => { const k = mix.clipAction(a); k.setLoop(T.LoopOnce, 1); k.clampWhenFinished = true; k.play(); k.paused = true; return k }) } }
  const centro0 = resa.centro.clone(), giro1 = new T.Matrix4(); base.updateMatrixWorld(true); const giro2 = base.matrixWorld.clone().invert(), centra = () => { base.updateMatrixWorld(true); resa.centro.copy(centro0).applyMatrix4(giro1.multiplyMatrices(base.matrixWorld, giro2)) }   // le ombre inquadrano lo zaino anche quando gira
  let tempo = 0, meta = 0, tocca = true
  const muovi = (moti: Banco['moti'], t: number) => { const x = t < 0 ? PORTA0 - t : t; for (const q of moti) { for (const k of q.az) { k.paused = true; k.enabled = true; k.time = Math.min(x, k.getClip().duration) } q.mix.update(0) } }
  type File = Awaited<ReturnType<GLTFLoader['loadAsync']>>
  const monta = (id: Taglia, z: File, p: File, cu: Filo): Banco => {
    vesti(z.scene); vesti(p.scene); rete(p.scene); const g = new T.Group(), moti = [moto(z.scene, z.animations), moto(p.scene, p.animations)]; g.add(z.scene, p.scene); muovi(moti, 0); g.updateMatrixWorld(true)
    const motore = motori[id], cose = new Carico(p.scene, gl, mat, motore); segnaRiposo(g, cose.quoteMondo('body')); cose.attende = () => tempo !== meta; return { id, g, zaino: z.scene, parti: p.scene, moti, motore, cose, esame: new Ispezione([z.scene, p.scene], cose, mat, motore), diagnosi: new Diagnosi(cose, motore), V: null, quadro: [B(0, .02, .24), .46, B(.02, -.12, .10), .52], cuci: [campoCuciture(cu.e), campoCuciture(cu.i)] }
  }
  const banchi = new Map<Taglia, Promise<Banco>>(), carica = (id: Taglia) => { let q = banchi.get(id); if (!q) { q = Promise.all([gl.loadAsync(via0(id) + 'zaino.glb'), gl.loadAsync(via0(id) + 'parti.glb'), json<Filo>(via0(id) + 'cuciture.json')]).then(([z, p, cu]) => monta(id, z, p, cu)); q.catch(() => banchi.delete(id)); banchi.set(id, q) } return q }
  /** Sul telefono si tiene in memoria un solo zaino. */
  const libera = (b: Banco) => { if (!mobile) return; banchi.delete(b.id); b.g.traverse(o => { const q = o as T.Mesh; if (q.isMesh && !/^cosa_/.test(o.parent?.name ?? '')) q.geometry.dispose() }) }
  let ora!: Banco, motore!: Motore, cose!: Carico, esame!: Ispezione, diagnosi!: Diagnosi, V!: Record<string, Vista>
  const poni = (t: number) => { muovi(ora.moti, t); tempo = t; cose.cinghie.poni((t * 30 - 93) / 17); const q = T.MathUtils.smoothstep(t, 0, .8), e = esame.esploso, [a, ra, b, rb] = ora.quadro; centro0.lerpVectors(a, b, q).lerp(B(.02, -.16, .34), e); centra(); resa.raggio = ra + (rb - ra) * q + .04 * e }

  let pose: Posa[] = [], fuori: Voluto[] = [], serie = 0; const storia: { m: Taglia; pose: Posa[]; fuori: Voluto[] }[] = []; let ora0 = -1
  // viste
  const oc = new OrbitControls(c, tela); oc.enableDamping = !fermo; oc.dampingFactor = .08; oc.minDistance = .28; oc.maxDistance = 2.7; oc.maxPolarAngle = Math.PI * .497; oc.enablePan = false
  const GIROV = Math.PI + .25   // durante la visita la bocca guarda il sole
  /** Inquadrature del modello: le quote del 28 fanno da riferimento, le altre seguono le sue proporzioni. */
  const viste = (id: Taglia): Record<string, Vista> => { const zs = DATI[id].zaino, [W, H] = zs.body.max, h = H / 480, w = W / 160, zc = zs.hinge.point[2], basso = !!zs.hinge.axis[0], zaino = { scene: ora.zaino }
  const V: Record<string, Vista> = { prodotto: [B(.02, -1.95, .43), B(.025, 0, .25 * Math.max(1, h)), 19.2 * Math.max(1, h)], dorso: [B(.02, -1.95, .55), B(.0, 0, .245 * Math.max(1, h)), 19.2 * Math.max(1, h)], zip: [B(.40, -.52, .62 + .42 * (h - 1)), B(.12 * w, -.02, .42 * h), 22], porta: [B(.16, -1.30, .50), B(.02, -.10, .15), 23] }
  { const g1 = posto(); metti(rif); if (id !== '28') { const k = new T.Box3(), v = new T.Vector3(); for (const [t, i] of [[0, 0], [FINE, 2]] as const) { poni(t); s.updateMatrixWorld(true); k.setFromObject(ora.g).getCenter(ora.quadro[i]); ora.quadro[i + 1] = Math.min(.62, k.getSize(v).length() / 2 + .02) } }
    poni(FINE); s.updateMatrixWorld(true); const k = new T.Box3(); zaino.scene.traverse(o => { if (/^(body|hinge)$/.test(o.name)) k.expandByObject(o) }); const q = k.getCenter(new T.Vector3()); V.aperto = basso ? [q.clone().add(B(.42, -1.34, 1.62)), q.clone().add(B(0, -.02, -.02)), 23] : [q.clone().add(B(.30, -1.42, 1.18)), q.clone().add(B(.0, -.02, -.02)), 21.5 * h]; V.racconto = [V.aperto[0].clone(), V.aperto[1].clone(), basso ? 26 : 24.5 * h]; 
    poni(DISTESO); s.updateMatrixWorld(true); k.makeEmpty(); zaino.scene.traverse(o => { if (/^(body|hinge)$/.test(o.name)) k.expandByObject(o) }); k.getCenter(q).setY(0); V.esploso = [q.clone().add(B(.62, -2.12, 1.02)), q.clone().add(B(.0, 0, .30)), 21 * Math.max(1, h)]; const al = (x: number, y: number, z: number) => new T.Vector3(x / 1000, y / 1000, z / 1000).applyMatrix4(cose.quoteMondo('body')); const g0 = base.rotation.y; base.rotation.y = GIROV; poni(VARCO); s.updateMatrixWorld(true); V.visita = basso ? [al(W + 600, H - 110, zc + 300), al(20, H - 150, zc + 40), 38] : [al(W + 600, H / 2 - 25, zc + 310), al(20, H / 2, zc + 10), 38]; poni(DISTESO); s.updateMatrixWorld(true); V.sezione = [al(860, 60, 560), al(30, H / 2 - 4, 95), 30 * Math.max(1, h)]; base.rotation.y = g0; poni(0); metti(g1); return V } }
  // la camera sale, scende e si avvicina; di lato gira lo zaino, come su un piatto, così luce e stanza restano ferme
  interface Posto { p: T.Vector3; y: number }
  const posto = (): Posto => ({ p: base.position.clone(), y: base.rotation.y }), metti = (q: Posto) => { base.position.copy(q.p); base.rotation.y = q.y; centra() }, rif: Posto = { p: PIEDE, y: GIRO }; let girato = false, asse = 0; const azimut = () => { const d = c.position.clone().sub(oc.target); return Math.atan2(d.x, d.z) }
  const piatto = () => { const d = c.position.clone().sub(oc.target), k = Math.atan2(Math.sin(asse - azimut()), Math.cos(asse - azimut())); if (Math.abs(k) < 1e-5) return; const su = new T.Vector3(0, 1, 0); c.position.copy(d.applyAxisAngle(su, k).add(oc.target)); c.lookAt(oc.target); base.position.sub(oc.target).applyAxisAngle(su, k).add(oc.target); base.position.y = PIEDE.y; base.rotation.y += k; centra(); girato = tocca = true }
  let via: { t: number; d: number; a: Vista; b: Vista; da: Posto; al: Posto } | null = null, vista = 'prodotto'
  const vola = (b: Vista, d = 1.5, al = rif) => { if (fermo || d === 0) { metti(al); resa.riparti(true); c.position.copy(b[0]); oc.target.copy(b[1]); c.fov = b[2]; c.updateProjectionMatrix(); asse = azimut(); via = null; tocca = true } else via = { t: 0, d, a: [c.position.clone(), oc.target.clone(), c.fov], b, da: posto(), al: { p: al.p, y: al.y + 2 * Math.PI * Math.round((base.rotation.y - al.y) / (2 * Math.PI)) } } }
  const vai = (k: string, d = 1.5) => { vista = k; cose.tieni = ''; vola(V[k], d, k === 'dorso' ? { p: B(0, -.03, 0), y: GIRO + Math.PI + .06 } : rif) }
  oc.addEventListener('change', () => { tocca = true }); oc.addEventListener('start', () => { via = null })
  const bottone = $<HTMLButtonElement>('apri'), aperto = () => meta === FINE, scritta = (si: boolean) => si ? tr('Chiudi lo zaino', 'Close the backpack') : tr('Apri lo zaino', 'Open the backpack'), ha = (z: string) => motore.ha(z)
  /** Porta lo zaino a uno stato fermo: chiuso, aperto, oppure con il solo sportello basso aperto. */
  const verso = (m: number) => { const si = m === FINE, f = motore.fermaCoperchio(pose); if (si && f.length) { avvisa(tr(`Lo zaino non si apre del tutto: ${col(motore.oggetto(f[0].item))} nella tasca sinistra ferma il coperchio.`, `The backpack doesn’t open all the way: ${col(motore.oggetto(f[0].item))} in the left side pocket stops the lid.`)); return false } meta = m; cose.tieni = ''; if (!si) { tira.annulla(); if (cose.inMoto) void cose.disponi(pose, false) } if ((si || m === PORTA) && esame.veste === 'esploso') { vesti2('normale'); meta = m } $('sportello').setAttribute('aria-pressed', String(m === PORTA)); bottone.textContent = scritta(si); if (fermo) { poni(meta); resa.riparti(true); tocca = true } return true }, apri = (si: boolean) => verso(si ? FINE : 0)
  /** Sceglie come si legge lo zaino: normale, trasparente o a strati. */
  const vesti2 = (v: Veste) => { zitto(); if (v === 'esploso') { meta = DISTESO; $('sportello').setAttribute('aria-pressed', 'false'); cose.tieni = ''; tira.annulla() } else if (meta === DISTESO) meta = 0; if (fermo && !esame.esploso) poni(meta); esame.veste = v; for (const b of document.querySelectorAll<HTMLButtonElement>('[data-veste]')) b.setAttribute('aria-pressed', String(b.dataset.veste === v)); punti.mostra(v === 'raggi'); if (v !== 'raggi') { if (esame.scelto) avvisa(''); esame.segna('', pose) } tocca = true }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-veste]')) b.onclick = () => { const v = b.dataset.veste as Veste, si = esame.veste !== v; vesti2(si ? v : 'normale'); if (v === 'esploso') vai(si ? 'esploso' : 'prodotto', 2); else if (si && !aperto() && vista !== 'dorso') vai('prodotto', 1.2) }
  const salta = () => { poni(meta); if (via) { const { b, al } = via; metti(al); vola(b, 0, al) } resa.riparti(true); tocca = true }
  bottone.onclick = () => { if (tempo !== meta) return salta(); zitto(); const si = !aperto(); if (apri(si)) vai(si ? 'aperto' : 'prodotto', 2.6) }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-vista]')) b.onclick = () => { zitto(); if (esame.veste === 'esploso') vesti2('normale'); let k = b.dataset.vista!; if (k === 'porta' && meta === PORTA) k = 'prodotto'; const m = k === 'aperto' ? FINE : k === 'porta' ? PORTA : 0; if (meta !== m && !verso(m)) return; vai(k, 1.8) }
  tela.addEventListener('keydown', e => { if (visita.attiva && visita.fase !== 'sezione') return; const d = c.position.clone().sub(oc.target), k = new T.Spherical().setFromVector3(d), p = .12; if (e.key === 'ArrowLeft') k.theta -= p; else if (e.key === 'ArrowRight') k.theta += p; else if (e.key === 'ArrowUp') k.phi = Math.max(.05, k.phi - p); else if (e.key === 'ArrowDown') k.phi = Math.min(oc.maxPolarAngle, k.phi + p); else if (e.key === '+' || e.key === '=') k.radius = Math.max(oc.minDistance, k.radius * .9); else if (e.key === '-') k.radius = Math.min(oc.maxDistance, k.radius * 1.1); else return; e.preventDefault(); via = null; c.position.copy(oc.target).add(d.setFromSpherical(k)); tocca = true })

  // visita: dentro lo zaino, dalla zip socchiusa
  let prima1: { meta: number; posto: Posto; v: Vista; vista: string } | null = null, sfondo: T.Color, lama = 0, taglia = false; const piano = new T.Plane(), PIENO = 175, TAGLIO = 64
  const zoomma = () => { const w = palco.clientWidth, h = palco.clientHeight; c.zoom = Math.max(visita.attiva && visita.fase !== 'sezione' ? .62 : 0, Math.min(1, w / h / 1.15)); c.updateProjectionMatrix() }
  const visita: Visita = new Visita({ camera: c, tela, get cose() { return cose }, get motore() { return motore }, get esame() { return esame }, radice: base, fermo, pose: () => pose, nome: p => voce(motore.oggetto(p.item).label), col: p => col(motore.oggetto(p.item)),
    prepara: come => {
      if (!prima1) { zitto(); vesti2('normale'); dopo = null; prima1 = { meta: meta === FINE ? FINE : 0, posto: posto(), v: [c.position.clone(), oc.target.clone(), c.fov], vista } } const dentro = visita.dentro > 0, al = { p: PIEDE, y: GIROV }; tira.annulla(); cose.tieni = ''; oc.enabled = come === 'sezione'; meta = come === 'dentro' ? VARCO : DISTESO; zoomma()
      if (dentro || fermo) { poni(meta); vola(V[come === 'dentro' ? 'visita' : 'sezione'], 0, al); tela.animate([{ opacity: 0 }, { opacity: 1 }], fermo ? 1 : 450) } else vola(V[come === 'dentro' ? 'visita' : 'sezione'], 2.4, al) },
    pronto: () => tempo === meta && !via && !cose.inMoto && !esame.esploso && !esame.velo,
    torna: () => { const q = prima1!; prima1 = null; const d = new T.Vector3(0, 0, -1).applyQuaternion(c.quaternion); oc.target.copy(c.position).addScaledVector(d, .7); oc.enabled = true; meta = q.meta; vista = q.vista; ambienta(); zoomma(); if (fermo) poni(meta); vola(q.v, 1.8, q.posto) },
    sezione: si => { if (si && !taglia) lama = PIENO; taglia = si; esame.sezione(si); if (!si) { lama = PIENO; mat.taglio(null); cose.rifai() } tocca = true }, recupera: uid => recupera(uid), toccato: f => { tocca = true; if (f) resa.riparti(true) } })
  const aria = new Aria(resa.sole, mobile ? 9 : 16, mobile ? 220 : 420); s.add(aria.g)
  const LENTE = .0034   // raggio del diaframma in rapporto alla distanza: lo zaino resta nitido, il fondo si ammorbidisce appena
  /** Luce, sfondo, ombre e lente seguono quanto si è dentro. */
  const ambienta = () => { const k = visita.dentro, vic = visita.guida; uni.dentro.value = k; resa.esposizione = 2 ** (LUCI[luceOra].espo + .68 * k); resa.vicino(vic); const n = vic ? .003 : .05; if (c.near !== n) { c.near = n; c.updateProjectionMatrix() } const f = k > .55 ? stanze.get(luceOra)!.env : sfondo; if (s.background !== f) { s.background = f; s.backgroundBlurriness = .16 } if (vic) resa.lente = k > .98 ? .0009 : 0 }
  resa.ritocca = () => aria.aggiorna(visita.guida ? visita.dentro * aria.piena : 0, resa.centro, resa.versoSole, tela.height)

  // carico
  const guarda = (uid: string) => { const p = pose.find(q => q.uid === uid), o = cose.cose.get(uid); if (!p || !o) return; zitto(); if (esame.veste === 'esploso') vesti2('normale'); const giu = p.zone === 'base' && !aperto(), est = motore.vano(p.zone).external || giu, sin = p.zone === 'side_l', al = sin ? { p: PIEDE, y: -GIRO } : rif; if (sin && aperto()) apri(false); if (giu) verso(PORTA); else if (est && meta === PORTA) apri(false); if (!est && !aperto() && !apri(true)) return; const t = tempo, qui = posto(); metti(al); poni(meta); s.updateMatrixWorld(true); const f = cose.centro(uid), k = Math.max(...motore.oggetto(p.item).size) / 1000; poni(t); metti(qui); s.updateMatrixWorld(true); const su = est && !aperto(); vista = giu ? 'porta' : ''; cose.tieni = p.zone === 'top' || p.zone === 'organizer' ? p.zone : ''; if (fermo) void cose.disponi(pose, false).then(() => { resa.riparti(true); tocca = true }); vola([f.clone().add(giu ? B(.16, -.80 - k, .30) : su ? B(sin ? -.42 - k : .42 + k, -.85 - k, .28) : B(.14, -.42 - k * .5, .40 + k * .6)), f, 21], t === meta ? 1.6 : 2.6, al) }
  const mostra = () => { $('righe').hidden = !diagnosi.attiva; if (diagnosi.attiva) $('righe').replaceChildren(...diagnosi.mostra(pose).map(q => { const li = document.createElement('li'); li.textContent = q.testo; if (q.male) li.className = 'male'; return li })); else diagnosi.togli(); tocca = true }
  const storico = () => { $<HTMLButtonElement>('annulla').disabled = ora0 <= 0; $<HTMLButtonElement>('ripristina').disabled = ora0 >= storia.length - 1 }
  const indietro = (d: number) => { ora0 = T.MathUtils.clamp(ora0 + d, 0, storia.length - 1); avvisa(''); const q = storia[ora0]; segnaCaso(''); if (q.m !== ora.id) return void cambia(q.m, { pose: q.pose, fuori: q.fuori }); fuori = q.fuori; void applica(q.pose, true, false) }; $('annulla').onclick = () => indietro(-1); $('ripristina').onclick = () => indietro(1)
  const applica = async (n: Posa[], mosso = true, ricorda = true) => {
    if (ricorda) { storia.splice(ora0 + 1); storia.push({ m: ora.id, pose: n, fuori }); if (storia.length > 60) storia.shift(); ora0 = storia.length - 1 } storico(); esame.segna('', n); conta()
    racconto.ferma(); const vecchie = pose; pose = n; esame.strati(n); document.body.classList.toggle('vuoto', !n.length && !fuori.length); cose.tieni = ''; const f = motore.fermaCoperchio(n); if (aperto() && f.length) { apri(false); vai('prodotto', 2.6); avvisa(tr(`Ho chiuso lo zaino: ${col(motore.oggetto(f[0].item))} nella tasca sinistra ferma il coperchio.`, `I closed the backpack: ${col(motore.oggetto(f[0].item))} in the left side pocket stops the lid.`)) } aggiorna()
    try { if (!await cose.disponi(n, mosso && aperto() && !fermo)) return; s.updateMatrixWorld(true); mostra(); resa.riparti(true); tocca = true }
    catch (e) { console.error(e); if (pose === n) { pose = vecchie; aggiorna(); avvisa(tr('Non riesco a scaricare questo oggetto. Riprova.', 'I can’t download this item. Please try again.')) } }
  }
  /** Un posto diverso per ciò che copre l'oggetto, se esiste: con un tocco non serve più togliere altro. */
  const rimedio = (uid: string) => { for (const o of motore.ostacoli(uid, pose)) for (const z of motore.zone(motore.oggetto(o.item))) { if (z === o.zone || z === 'side_l') continue; const e = motore.disponi([{ uid: o.uid, item: o.item, vano: z }], pose.filter(q => q.uid !== o.uid)); if (e.esclusi.length || motore.ostacoli(uid, e.pose).some(q => q.uid === o.uid)) continue; return [{ nome: `${tr('Sposta', 'Move')} ${col(motore.oggetto(o.item))} ${alVano(z)}`, fa: () => { avvisa(''); sistema(e.pose) } }] } return [] }
  const perPrendere = (p: Posa) => `${tr('Per prendere', 'To get')} ${col(motore.oggetto(p.item))}:`, passi = (p: Posa) => esame.passi(p, pose, id => col(motore.oggetto(id)))
  const racconto = new Racconto({ get cose() { return cose }, get motore() { return motore }, get esame() { return esame }, get posti() { return meta === PORTA ? POSTI.porta : motore.zaino.hinge.axis[0] ? POSTI.basso : POSTI.libro }, camera: c, pose: () => pose, tempo: () => tempo, aperto, fermo: () => tempo === meta && !via, passi,
    prepara: p => { const v = motore.vano(p.zone); if (esame.veste !== 'normale') vesti2('normale'); if (v.external) { guarda(p.uid); return true } if (p.zone === 'back') { if (meta) apri(false); vai('dorso', 2.6); return true } if (p.zone === 'base') { if (meta !== PORTA) verso(PORTA); vai('porta', 2.2); return true } const gia = aperto(); if (!gia && !apri(true)) return false; vai('racconto', gia ? 1.4 : 2.6); return true },
    scrivi: (p, l, ora) => avvisa(perPrendere(p), { nome: tr('Ferma', 'Stop'), fa: () => { if (zitto()) avvisa('') } }, l, ora), fine: (p, l) => avvisa(perPrendere(p), [...rimedio(p.uid), { nome: tr('Rivedi', 'Replay'), fa: () => recupera(p.uid) }], l) })
  /** Ferma il racconto, se c'è, e rimette gli oggetti al loro posto. */
  const zitto = () => { if (!racconto.ferma()) return false; cose.tieni = ''; avvisa(''); void cose.disponi(pose, !fermo); return true }
  /** Come lo recupero? Lo fa vedere; con il movimento ridotto lo spiega ai raggi X. */
  const recupera = (uid: string) => { if (fermo) return spiega(uid); racconto.avvia(uid).catch(e => { console.error(e); zitto() }) }
  const spiega = (uid: string) => { const p = pose.find(q => q.uid === uid); if (!p) return; if (esame.veste !== 'raggi') vesti2('raggi'); if (vista !== 'prodotto' && !aperto()) vai('prodotto', 1.4); esame.segna(uid, pose); tocca = true; avvisa(perPrendere(p), [...(fermo ? [] : [{ nome: tr('Fammi vedere', 'Show me'), fa: () => recupera(uid) }]), ...rimedio(uid)], passi(p)) }
  const nuoviPunti = () => new Punti($('punti'), cose, motore, z => {
    const v = motore.vano(z), q = pose.filter(p => p.zone === z).map(p => col(motore.oggetto(p.item))).join(', '), nome = voce(v.label)
    avvisa(`${nome}, ${v.max.map((n, i) => cm(n - v.min[i])).join(' × ')} cm: ${q || tr(/^(Vano|Scomparto)/.test(nome) ? 'vuoto' : 'vuota', 'empty')}.`)
  })
  let punti!: Punti
  // un clic sull'oggetto vale come il suo pulsante nell'elenco; ai raggi X lo cerca attraverso lo zaino
  { let giu = [0, 0]; const rc = new T.Raycaster(); tela.addEventListener('pointerdown', e => { giu = [e.clientX, e.clientY] }); tela.addEventListener('pointerup', e => { if (Math.hypot(e.clientX - giu[0], e.clientY - giu[1]) > 5 || esame.veste !== 'raggi') return; const k = tela.getBoundingClientRect(); rc.setFromCamera(new T.Vector2((e.clientX - k.left) / k.width * 2 - 1, 1 - (e.clientY - k.top) / k.height * 2), c); const u = rc.intersectObjects([...cose.cose.values()].map(q => q.g), true)[0]; if (!u) return; let o: T.Object3D | null = u.object; while (o && !o.name.startsWith('cosa_')) o = o.parent; if (o) spiega(o.name.slice(5)) }) }
  const nomi = (l: Voluto[]) => l.map(p => col(motore.oggetto(p.item))).reduce((a, b, i, t) => a + (i === t.length - 1 ? tr(' e ', ' and ') : ', ') + b)
  /** `libero`: si è tolto qualcosa, quindi ciò che era rimasto fuori ritenta. */
  const sistema = (n: Posa[], libero = false) => {
    segnaCaso(''); const e = motore.assesta(n); let p = e.pose; if (e.fuori.length) { fuori = [...fuori, ...solo(e.fuori)]; avvisa(tr(`Senza quell’appoggio non trovo più posto per ${nomi(e.fuori)}.`, `Without that support I can’t find room for ${nomi(e.fuori)} anymore.`)) }
    if (libero && fuori.length) { const entrati = (q: Posa[]) => fuori.filter(f => q.some(k => k.uid === f.uid)); let r = motore.disponi(fuori, p), si = entrati(r.pose); if (!si.length) { const t = motore.disponi([...solo(p), ...fuori]); if (p.every(k => t.pose.some(q => q.uid === k.uid))) { r = t; si = entrati(t.pose) } } if (si.length) { p = r.pose; fuori = fuori.filter(f => !si.includes(f)); avvisa(tr(`Ora ci sta anche ${nomi(si)}.`, `Now there’s room for ${nomi(si)} too.`)) } } void applica(p) }
  /** Quando gli oggetti sono al loro posto: se uno ne copre un altro e può stare altrove, lo dice e propone lo spostamento. */
  let dopo: (() => void) | null = null
  const consiglia = (inizio = '') => { const n = pose; dopo = () => { if (pose !== n || racconto.attivo || esame.veste !== 'normale') return; const sotto = pose.filter(p => motore.ostacoli(p.uid, pose).length), rimedi = sotto.map(p => rimedio(p.uid)[0]), i = Math.max(0, rimedi.findIndex(Boolean)), p = sotto[i]; if (p && (inizio || rimedi[i])) { const vedi = { nome: tr('Fammi vedere', 'Show me'), fa: () => recupera(p.uid) }; return avvisa(inizio + tr(`${inizio ? 'Però per' : 'Ora per'} prendere ${col(motore.oggetto(p.item))} devi prima togliere ${nomi(motore.ostacoli(p.uid, pose))}.`, `${inizio ? 'But to' : 'Now, to'} get ${col(motore.oggetto(p.item))} you first need to take out ${nomi(motore.ostacoli(p.uid, pose))}.`), rimedi[i] ? [rimedi[i], vedi] : vedi) } if (inizio) avvisa(inizio + tr('Ogni oggetto si prende senza toglierne altri.', 'You can get any item without taking others out.')) } }
  /** Se lo zaino è chiuso lo apre, così si vede dove va a finire ciò che si aggiunge. */
  const accogli = (n: Posa[]) => { if (aperto() || esame.veste !== 'normale' || !n.some(p => !pose.some(q => q.uid === p.uid) && !motore.vano(p.zone).external) || motore.fermaCoperchio(n).length) return; if (apri(true)) vai('aperto', 2.6) }
  const solo = (x: Voluto[]): Voluto[] => x.map(p => ({ uid: p.uid, item: p.item })), tutti = () => [...solo(pose), ...fuori]
  /** Il modello più piccolo che tiene tutta la lista, se non è questo. */
  const altrove = (l: Voluto[]) => { const t = TAGLIE.find(t => t !== ora.id && !motori[t].disponi(l).esclusi.length); return t ? [{ nome: tr(`Passa al ${t} litri`, `Switch to the ${t}-liter model`), fa: () => { void cambia(t, { lista: l, ricorda: true }) } }] : [] }
  const azioni = {
    piu(id: string) { const n = { uid: `${id}-${++serie}`, item: id }, e = motore.disponi([n], pose); if (!e.esclusi.length) { avvisa(''); segnaCaso(''); accogli(e.pose); void applica(e.pose); return consiglia() } const o = maiuscola(col(motore.oggetto(id))); if (e.esclusi[0].motivo === 'misura') return avvisa(tr(`${o} non entra in nessun vano di questo zaino.`, `${o} doesn’t fit in any compartment of this backpack.`), altrove([...tutti(), n])); const f = motore.disponi([...solo(pose), n]); if (f.esclusi.length) { const a = altrove([...tutti(), n]); avvisa(tr(`${o} non ci sta insieme al resto. Togli qualcosa${a.length ? ', oppure prova uno zaino più grande' : ' e riprova'}.`, `${o} doesn’t fit with everything else. Take something out${a.length ? ', or try a larger backpack' : ' and try again'}.`), a) } else { segnaCaso(''); accogli(f.pose); avvisa(tr(`Ho spostato gli altri oggetti per far entrare ${col(motore.oggetto(id))}.`, `I moved the other items to make room for ${col(motore.oggetto(id))}.`)); void applica(f.pose) } },
    meno(id: string) { const f = [...fuori].reverse().find(q => q.item === id); if (f) { fuori = fuori.filter(q => q !== f); segnaCaso(''); avvisa(''); return void applica(pose) } const p = [...pose].reverse().find(q => q.item === id); if (!p) return; avvisa(''); sistema(pose.filter(q => q !== p), true) },
    vedi: guarda, recupera, sposta(uid: string, vano: string) { const p = pose.find(q => q.uid === uid)!, e = motore.disponi([{ uid, item: p.item, vano }], pose.filter(q => q !== p)); if (!e.esclusi.length) { avvisa(''); sistema(e.pose); consiglia() } },
    via(id: string) { const i = catalogo.findIndex(o => o.id === id); if (i >= 0) catalogo.splice(i, 1); for (const q of storia) { q.pose = q.pose.filter(p => p.item !== id); q.fuori = q.fuori.filter(p => p.item !== id) } for (const t of TAGLIE) motori[t].togli(id); cose.dimentica(id); aggiorna() } }
  let casoOra = ''; const segnaCaso = (id: string) => { casoOra = id; for (const b of document.querySelectorAll<HTMLButtonElement>('#pronti button')) b.setAttribute('aria-pressed', String(!!id && b.dataset.caso === id)) }
  const leggiCaso = (id: string, t: Taglia) => { const k = DATI[t].casi.find(q => q.id === id); return { pose: k ? k.placed.map(p => ({ uid: `${p.item}-0`, ...p }) as unknown as Posa) : [], fuori: (k?.rejected ?? []).map(r => typeof r === 'string' ? r : r.item).map(item => ({ uid: `${item}-0`, item })) } }
  const esito = () => { if (!pose.length) return; if (!fuori.length) return consiglia(tr('Ci sta tutto. ', 'Everything fits. ')); dopo = null; avvisa(tr(`${fuori.length > 1 ? 'Restano' : 'Resta'} fuori ${nomi(fuori)}: nel ${ora.id} litri non c’è posto.`, `Left out: ${nomi(fuori)}. There’s no room in the ${ora.id}-liter model.`), altrove(tutti())) }
  const caso = async (id: string, mosso = true) => { avvisa(''); const k = leggiCaso(id, ora.id); fuori = k.fuori; segnaCaso(id); if (mosso) accogli(k.pose); const f = applica(k.pose, mosso); if (id) esito(); await f }
  for (const b of document.querySelectorAll<HTMLButtonElement>('#pronti button')) b.onclick = () => { void caso(b.dataset.caso!) }
  $<HTMLInputElement>('diagnosi').onchange = e => { diagnosi.attiva = (e.target as HTMLInputElement).checked; mostra() }
  $('misura').querySelector('form')!.onsubmit = e => { e.preventDefault(); const f = new FormData(e.target as HTMLFormElement), n = (k: string) => Number(f.get(k)), id = `mio-${++serie}`, o = suMisura(id, [n('x') * 10, n('y') * 10, n('z') * 10], n('peso') || null, String(f.get('nome')).trim() || tr('Oggetto', 'Item')); if (!o.size.every(k => k > 0)) return; nuovi([o]); aggiorna(); azioni.piu(id); $('oggetti').lastElementChild?.scrollIntoView({ block: 'nearest' }) }

  // trascinamento: a zaino aperto dalla scena, oppure dalla riga dell'elenco
  let provato = false
  const tira = new Trascina({ tela, camera: c, oc, get cose() { return cose }, get motore() { return motore }, scena: s, subito: fermo, pose: () => pose, aperto: () => aperto() && tempo === meta, fermo: () => esame.veste !== 'normale' || racconto.attivo, nuovo: id => { provato = true; return `${id}-${++serie}` },
    apri: () => { zitto(); if (esame.veste !== 'normale') vesti2('normale'); if (aperto()) return true; if (!apri(true)) return false; vai('aperto', 2.6); return true },
    messo: n => { provato = true; sistema(n); consiglia() }, tolto: uid => { provato = true; const o = pose.find(p => p.uid === uid)!; avvisa(tr(`Ho tolto ${col(motore.oggetto(o.item))}.`, `I took out ${col(motore.oggetto(o.item))}.`), { nome: tr('Rimetti', 'Put it back'), fa: () => indietro(-1) }); sistema(pose.filter(p => p.uid !== uid), true) }, annullato: () => { void cose.disponi(pose, !fermo).then(() => { resa.riparti(true); tocca = true }) },
    daSolo: id => azioni.piu(id), avvisa, toccato: () => { tocca = true }, clic: (uid, vano) => { if (uid) guarda(uid); else if (vano === 'top' || vano === 'organizer') { cose.tieni = cose.tieni === vano ? '' : vano; if (fermo) void cose.disponi(pose, false).then(() => { resa.riparti(true); tocca = true }) } } })
  // colori
  let coloreOra = 'salvia'; const fogli = new Fogli()
  const T4 = { salvia: ['Salvia', 'Sage'], grafite: ['Grafite', 'Graphite'], sabbia: ['Sabbia', 'Sand'], petrolio: ['Petrolio', 'Teal'] } as const, nomeTinta = (k: string) => { const n = T4[k as keyof typeof T4]; return n ? tr<string>(n[0], n[1]) : k }, tinta = (k: keyof typeof T4) => { coloreOra = k; mat.tinta(datiTinte.sRGB[k], datiTinte.sRGB.salvia); $('colore-nome').textContent = nomeTinta(k); for (const b of $('colori').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.tinta === k)); tocca = true }
  for (const k of Object.keys(T4) as (keyof typeof T4)[]) { const b = document.createElement('button'); b.type = 'button'; b.dataset.tinta = k; b.style.setProperty('--c', datiTinte.sRGB[k]); b.setAttribute('aria-label', nomeTinta(k)); b.onclick = () => tinta(k); $('colori').append(b) }
  for (const b of document.querySelectorAll<HTMLButtonElement>('#luci button')) b.onclick = () => { illumina(b.dataset.luce as Luce).catch(e => { console.error(e); avvisa(tr('Non riesco a scaricare questa luce. Riprova.', 'I can’t download this light. Please try again.')) }) }

  const misura = () => { const w = palco.clientWidth, h = palco.clientHeight; if (!w || !h) return; resa.misura(w, h, Math.min(devicePixelRatio, mobile ? 1.5 : 2)); zoomma(); tocca = true }
  /* cambio di modello */
  const intesta = () => { punti = nuoviPunti(); const p = fogli.prodotto(ora.id)!; $('modello-nome').textContent = p.nome; $('prezzo').textContent = euro(p.prezzo); document.title = `${p.nome} · ${tr('cosa ci sta dentro', 'what fits inside')}`; tela.setAttribute('aria-label', tela.getAttribute('aria-label')!.replace(/ORVA \d+/, p.nome)) }
  const prendi = (b: Banco) => { ora = b; ({ motore, cose, esame, diagnosi } = b); cuciture(b.cuci); base.add(b.g); if (!b.V) { tempo = 0; b.V = viste(b.id) } V = b.V; intesta(); $('sportello').hidden = !ha('base'); for (const q of document.querySelectorAll<HTMLButtonElement>('[data-modello]')) q.setAttribute('aria-pressed', String(q.dataset.modello === b.id)) }
  /** Copia ferma di ciò che si vede, che sfuma mentre sotto arriva il nuovo zaino. */
  const dissolvi = () => { if (fermo || !avviato || !resa.libera) return; if (resa.n > 0) resa.n--; resa.fotogramma(false, false); const v = $<HTMLCanvasElement>('velo'); v.width = tela.width; v.height = tela.height; v.getContext('2d')!.drawImage(tela, 0, 0); v.hidden = false; v.getAnimations().forEach(a => a.cancel()); v.animate([{ opacity: 1 }, { opacity: 1, offset: .25 }, { opacity: 0 }], { duration: 750, easing: 'ease-in-out' }).onfinish = () => { v.hidden = true; v.width = 1 } }
  let cambio = 0, avviato = false
  /** Passa a un altro zaino con gli stessi oggetti; `pose`: disposizione già decisa, altrimenti la ricalcola. */
  const cambia = async (id: Taglia, come: { pose?: Posa[]; fuori?: Voluto[]; lista?: Voluto[]; ricorda?: boolean; note?: string } = {}) => {
    if (visita.attiva) return; const mio = ++cambio, tasto = document.querySelector<HTMLElement>(`[data-modello="${id}"]`); zitto(); tira.annulla(); dopo = null; tasto?.setAttribute('aria-busy', 'true')
    try {
      const b = await carica(id); if (mio !== cambio) return
      const daCaso = !come.pose && !come.lista && casoOra ? leggiCaso(casoOra, id) : null, r = come.pose ? null : daCaso ?? (l => { const e = motori[id].disponi(l); return { pose: e.pose, fuori: e.esclusi.map(q => ({ uid: q.uid, item: q.item })) } })(come.lista ?? tutti()), n = come.pose ?? r!.pose
      await b.cose.disponi(n, false); if (mio !== cambio) return
      const v = esame.veste, prima = ora, era = aperto(), k = vista; dissolvi(); esame.veste = 'normale'; esame.passo(0, true, true); esame.segna('', []); diagnosi.togli(); punti.mostra(false); cose.tieni = ''; meta = 0; if (prima !== b) { prima.g.removeFromParent(); prendi(b); if (come.lista) segnaCaso('') }
      fuori = come.fuori ?? r?.fuori ?? []; pose = n; meta = era && !motore.fermaCoperchio(n).length ? FINE : 0; vesti2('normale'); if (v === 'raggi') vesti2('raggi'); poni(meta); bottone.textContent = scritta(!!meta); $('sportello').setAttribute('aria-pressed', 'false')
      vai(meta === FINE ? 'aperto' : k in V && k !== 'porta' && k !== 'esploso' && k !== 'aperto' && k !== 'racconto' ? k : 'prodotto', 0); await applica(n, false, !!come.ricorda); if (prima !== b) libera(prima); if (come.ricorda) esito(); if (come.note) { dopo = null; avvisa(come.note) }
    } catch (e) { console.error(e); if (mio === cambio) avvisa(tr('Non riesco a scaricare questo zaino. Riprova.', 'I can’t download this backpack. Please try again.')) } finally { tasto?.removeAttribute('aria-busy') }
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-modello]')) b.onclick = () => { const t = b.dataset.modello; if (eTaglia(t) && t !== ora.id) { avvisa(''); void cambia(t, { ricorda: true }) } }
  const aggiorna = () => { elenco(catalogo, pose, motore, azioni, fuori, ora.id); somma(pose, motore, fuori) }
  /** Sotto ogni modello, quanti degli oggetti scelti ci stanno: si calcola a pagina ferma, uno alla volta. */
  let giroConta = 0; const memoria = new Map<string, number>(), conta = () => { const g = ++giroConta, passo = (i: number) => { if (g !== giroConta || i >= TAGLIE.length) return; const t = TAGLIE[i], l = tutti(), ch = t + l.map(q => q.item).sort().join(); let n = t === ora.id ? pose.length : memoria.get(ch); if (n === undefined) memoria.set(ch, n = casoOra ? leggiCaso(casoOra, t).pose.length : motori[t].disponi(l).pose.length); document.querySelector(`[data-modello="${t}"] small`)!.textContent = l.length ? `${n} ${tr('su', 'of')} ${l.length}` : `${numero(DATI[t].zaino.estimatedEmptyMassG)} g`; setTimeout(() => passo(i + 1), 60) }; setTimeout(() => passo(0), 350) }
  /** Apre una configurazione ricevuta con un link: se la disposizione non regge più, la ricalcola. */
  const daUnLink = async (l: Letto) => { const lista = [...solo(l.pose), ...l.fuori], salda = l.esatta && !motori[l.modello].verifica(l.pose), e = salda ? null : motori[l.modello].disponi(lista), note = [...l.note, ...(salda ? [] : [tr('La disposizione del link non era più valida: l’ho ricalcolata.', 'The layout in the link was no longer valid, so I worked it out again.')])].join(' '); segnaCaso(''); if (l.colore !== coloreOra) tinta(l.colore as keyof typeof T4); if (l.luce !== luceOra) await illumina(l.luce as Luce); await cambia(l.modello, { pose: e?.pose ?? l.pose, fuori: e ? e.esclusi.map(q => ({ uid: q.uid, item: q.item })) : l.fuori, ricorda: true, note }) }
  addEventListener('hashchange', () => { if (!eLink(location.hash)) return; const l = leggi(location.hash, catalogo, motori, `link${++serie}`); nuovi(l.propri); void daUnLink(l) })
  fogli.usa({ ora: () => ora.id, colore: () => coloreOra, nomeColore: nomeTinta, motori, lista: tutti, gia: t => { const q = t === ora.id ? { pose, fuori } : casoOra ? leggiCaso(casoOra, t) : null; return q && { pose: q.pose, esclusi: q.fuori.map(f => ({ ...f, motivo: 'spazio' as const })) } }, nomi, vedi: t => { if (t !== ora.id) void cambia(t, { ricorda: true }) }, link: () => scrivi({ modello: ora.id, colore: coloreOra, luce: luceOra, pose, fuori }, motore), propri: () => tutti().some(p => motore.oggetto(p.item).shape === 'misura') })

  const primo = monta(mod0, zaino0, parti0, await punti0); banchi.set(mod0, Promise.resolve(primo)); prendi(primo); await illumina((daLink?.luce ?? 'mattino') as Luce); tinta((daLink?.colore ?? 'salvia') as keyof typeof T4); if (daLink) await daUnLink(daLink); else await caso('', false); await mat.pronte(); new ResizeObserver(misura).observe(palco); misura(); poni(meta); vai('prodotto', 0); oc.update(); await r.compileAsync(s, c); $('carica').classList.add('via'); avviato = true; for (const e of document.querySelectorAll('[inert]')) e.removeAttribute('inert')

  $('entra').onclick = () => visita.entra()
  /** Cambia lingua sul posto: la scena e gli oggetti restano dove sono, si riscrivono solo i testi. */
  $('lingua').onclick = () => {
    const c = !$('avviso').hidden, r = racconto.attivo; parla(lingua() === 'en' ? 'it' : 'en'); zitto(); avvisa(''); dopo = null; intesta(); $('colore-nome').textContent = nomeTinta(coloreOra); for (const b of $('colori').querySelectorAll('button')) b.setAttribute('aria-label', nomeTinta(b.dataset.tinta!)); fogli.conta(); aggiorna(); conta(); mostra(); bottone.textContent = scritta(aperto())
    if (c && esame.scelto) spiega(esame.scelto); else if (c && !r) esito()
  }
  let prima = performance.now(), fps = 0, lento = 0, sospesa = false; const stato = $('stato'), tempi: number[] = [], fermi: number[] = []
  const giro = (ora: number) => {
    const dt = Math.min(.05, (ora - prima) / 1000), reale = ora - prima; prima = ora; let forma = false
    if (esame.passo(dt, tempo === DISTESO, fermo)) { poni(tempo); forma = tocca = true }
    if (tempo !== meta && esame.esploso === 0) { if (fermo) poni(meta); else poni(tempo < meta ? Math.min(meta, tempo + dt) : Math.max(meta, tempo - dt)); forma = tocca = true }
    if (tira.passo()) forma = tocca = true; racconto.passo(); if (dopo && tempo === meta && !cose.inMoto) { const f = dopo; dopo = null; f() }
    tira.suggerisci(visita.attiva ? '' : !pose.length ? (esame.veste === 'normale' ? tr(`Lo zaino è vuoto: scegli un esempio qui ${stretto.matches ? 'sotto' : 'a destra'}, o aggiungi gli oggetti.`, `The backpack is empty: pick an example ${stretto.matches ? 'below' : 'on the right'}, or add some items.`) : '') : !provato && aperto() && tempo === meta && esame.veste === 'normale' && !via && !racconto.attivo && !cose.inMoto ? tr('Trascina gli oggetti per spostarli.', 'Drag the items to move them.') : '')
    if (cose.passo(dt)) forma = tocca = true
    if (via) { via.t = Math.min(1, via.t + dt / via.d); const k = via.t * via.t * (3 - 2 * via.t), { a, b } = via; c.position.lerpVectors(a[0], b[0], k); oc.target.lerpVectors(a[1], b[1], k); c.fov = a[2] + (b[2] - a[2]) * k; c.updateProjectionMatrix(); const { da, al } = via; if (da.p.distanceTo(al.p) > 1e-6 || Math.abs(da.y - al.y) > 1e-6) { metti({ p: da.p.clone().lerp(al.p, k), y: da.y + (al.y - da.y) * k }); forma = true } tocca = true; asse = azimut(); if (via.t >= 1) via = null }
    if (visita.attiva) { const g = visita.guida; if (visita.passo(dt) || g !== visita.guida) { tocca = true; ambienta() } else if (!tocca) { const f = visita.fuoco(); if (f) { resa.cerca = false; resa.fuoco = f } } if (taglia && tempo === meta && !via && lama > TAGLIO) { lama = fermo ? TAGLIO : Math.max(TAGLIO, lama - dt * 130); mat.taglio(piano.setComponents(-1, 0, 0, lama / 1000).applyMatrix4(cose.quoteMondo('body'))); if (lama < 150) for (const q of cose.cose.values()) if (q.posa.zone === 'side_r') q.g.visible = false   // senza la sua tasca resterebbe sospeso
      forma = tocca = true } }
    if (!visita.guida) { oc.update(dt); if (!via && !visita.attiva) piatto(); const d = c.position.distanceTo(oc.target); resa.cerca = true; resa.lente = esame.velo ? 0 : LENTE * d } if (girato) { forma = true; girato = false } sospesa ||= forma; let fatto = false; if (resa.libera) { r.info.reset(); fatto = resa.fotogramma(tocca, sospesa); tocca = sospesa = false }
    if (fatto && mat.ricca && resa.rimbalzi && resa.n > 3 && resa.n < 18) { fermi.push(reale); if (fermi.length === 14 && fermi.sort((a, b) => a - b)[7] > 75) resa.rimbalzi = false } else if (resa.n < 3) fermi.length = 0   // un dispositivo lento rinuncia alla luce rimbalzata, non alla fluidità
    if (fatto) { tempi.push(reale); if (tempi.length > 40) tempi.shift(); fps = 1000 / [...tempi].sort((a, b) => a - b)[tempi.length >> 1] }
    if (!$('punti').hidden) { c.updateMatrixWorld(); punti.aggiorna(c, palco.clientWidth, palco.clientHeight) }
    if (ora - lento > 250) { lento = ora; bottone.textContent = tempo !== meta ? tr('Salta animazione', 'Skip animation') : scritta(aperto()); stato.textContent = esame.veste === 'raggi' && !esame.velo ? tr('Preparo i raggi X…', 'Preparing the X-ray view…') : resa.finita ? '' : resa.n > 1 ? `${tr('Affino l’immagine', 'Refining the image')} ${Math.round(resa.n / (mobile ? 96 : 192) * 100)}%` : '' }
    if (!prova.stop) requestAnimationFrame(giro)
  }
  const prova = { Tri: T.Triangle, visita, aria, tira, racconto, spiega, get esame() { return esame }, vesti2, recupera, stop: false, r, s, c, oc, resa, uni, mat, vai, vola, B, caso, azioni, get motore() { return motore }, get cose() { return cose }, illumina, tinta, guarda, poni: (t: number) => { meta = t; poni(t); bottone.textContent = scritta(t === FINE); resa.riparti(true); tocca = true }, get vista() { return V }, pose: () => pose, luce: () => luceOra, dove: () => vista, fps: () => fps, cambia, verso, PORTA, banco: () => ora, fuori: () => fuori, fogli, motori, tempo: () => tempo, meta: () => meta, via: () => !!via, info: () => ({ ...r.info.render, ...r.info.memory }),
    /** Fotogramma definitivo a misura fissa, per il confronto con Blender. */
    async scatto(nome: string, w = 1500, h = 1000, n = 192) { await arricchisci(); prova.stop = true; await new Promise(k => setTimeout(k, 80)); resa.misura(w, h, 1); c.zoom = Math.min(1, (w / h) / 1.15); c.updateProjectionMatrix(); const t0 = performance.now(); resa.riparti(true); resa.fotogramma(false, true); for (let i = 0; i < n; i++) { resa.fotogramma(false, false); if (i % 16 === 0) { const g = r.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); await new Promise(k => setTimeout(k)) } } resa.n--; resa.fotogramma(false, false); const b = await new Promise<Blob>(k => tela.toBlob(x => k(x!), 'image/png')); const ms = performance.now() - t0; await fetch(`/__scatto/${nome}`, { method: 'POST', body: b }); misura(); prova.stop = false; prima = performance.now(); requestAnimationFrame(giro); return Math.round(ms) } }
  tela.addEventListener('webglcontextlost', e => { e.preventDefault(); prova.stop = true; ferma(tr('La scheda grafica ha interrotto la scena.', 'The graphics card stopped the scene.'), tr('Riprendi da qui', 'Resume from here'), () => { history.replaceState(null, '', `#${fogli.link()}`); location.reload() }) })
  if (import.meta.env.DEV) (window as unknown as { orva: unknown }).orva = prova
  requestAnimationFrame(giro)
  // Gli shader lunghi si preparano in sottofondo, uno scaglione alla volta: prima i raggi X, poi la luce rimbalzata, che subentra in dissolvenza.
  // Si aspettano i programmi appena chiesti: compileAsync guarda quello in uso, che intanto è tornato il vecchio, e si direbbe pronto subito.
  let lavoro: Promise<unknown> | null = null, veloPronto = false, provati = false
  const compila = (prima: () => void, poi: () => void) => { prima(); r.compile(s, c); const l = [...r.info.programs ?? []] as unknown as { isReady(): boolean }[]; poi()
    return new Promise<void>(k => { const g = () => { const vivi = r.info.programs as unknown as typeof l; l.every(p => !vivi.includes(p) || p.isReady()) ? k() : setTimeout(g, 40) }; g() }) }
  const inFila = (f: () => Promise<unknown>) => lavoro ??= f().catch(e => console.error(e)).finally(() => { lavoro = null })
  const preparaVelo = () => inFila(() => compila(() => mat.velo(true), () => mat.velo(false)).then(() => { veloPronto = true }))
  const arricchisci = () => { const l = resa.rimbalzi && !esame.velo ? mat.poveri(s) : []; if (!l.length) return lavoro
    return inFila(() => compila(() => mat.rimbalzi(l, true), () => mat.rimbalzi(l, false)).then(() => { mat.rimbalzi(l, true); if (esame.velo) { mat.velo(false); mat.velo(true) } else resa.riprendi() })) }
  esame.pronto = () => { if (!veloPronto) preparaVelo(); return veloPronto }
  setInterval(() => { if (document.hidden || lavoro || !$('carica').classList.contains('via')) return; if (!veloPronto) { preparaVelo(); return } if (!resa.finita) return; arricchisci()
    if (!lavoro && !provati && !mobile) { provati = true; cose.anteprima(casi28.cases.find(q => q.id === 'foto-A')!.placed.map(q => q.item)).then(g => r.compileAsync(g, c, s)).catch(e => console.error(e)) } }, 200)
}
/** Copre la scena con un messaggio e, se serve, un pulsante per ripartire. */
const ferma = (testo: string, tasto = '', fa = () => {}) => { const k = $('carica'); k.classList.remove('via'); $('carica-testo').textContent = testo; $('carica-testo').removeAttribute('data-en'); k.querySelector('i')!.style.display = 'none'; k.querySelector('button')?.remove(); if (tasto) { const b = document.createElement('button'); b.type = 'button'; b.textContent = tasto; b.onclick = fa; k.append(b); b.focus() } }
avvia().catch(e => { console.error(e); e instanceof ErroreRete ? ferma(tr('Non riesco a scaricare lo zaino. Controlla la connessione.', 'I can’t download the backpack. Check your connection.'), tr('Riprova', 'Try again'), () => location.reload()) : ferma(tr('Questo browser non riesce a mostrare la scena 3D. Prova con una versione recente di Chrome, Edge, Firefox o Safari.', 'This browser can’t show the 3D scene. Try a recent version of Chrome, Edge, Firefox or Safari.')) })

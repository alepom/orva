import * as T from 'three'
/** Parametri scritti da Blender (public/modelli/*.json): stessa fonte per rendering e app. */
export interface Dati { colore: number[]; rug: number; met: number; trama?: string | null; scala?: number; forza?: number; pieghe?: number; tinge?: boolean; [k: string]: unknown }
export type Trame = Record<string, { lato: number; media: number; rug: number }>
export const uni = { rimbalzo: { value: 1 }, /** foglie e finestra viste dal sole, già sfumate: servono mentre la scena si muove */ fronde: { value: null as T.Texture | null }, frondeM: { value: new T.Matrix4() }, frondeSi: { value: 0 }, /** raggi X: quanto è trasparente lo zaino, e il seme che cambia a ogni fotogramma accumulato */ velo: { value: 0 }, seme: { value: 0 }, /** visita: luce che rimbalza fra fodera e oggetti, che da fuori non si nota */ dentro: { value: 0 } }
/** Luce rimbalzata dentro la fodera, che le sole luci dirette non vedono (irradianza lineare). */
const RIMBALZO: Record<string, [number, number, number]> = { lining: [.62, .30, .15], thread_int: [.5, .3, .15], mesh_fine: [.12, .09, .07], obj_linen: [.1, .06, .04] }
/** Riflesso radente misurato contro il rendering di Blender (prove/M1). */
const TARATURA: Record<string, number> = { oak: .34, mineral: .5, carta: .5 }

let luci = T.ShaderChunk.lights_fragment_begin.replace('IncidentLight directLight;', 'IncidentLight directLight; vec2 riflVede = vec2( 1e-5 ), cielo = vec2( 1e-5 ); vec3 riflDir = reflect( - geometryViewDir, geometryNormal ); vec3 suMondo = ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz; float quota = dot( - vViewPosition, suMondo ) + cameraPosition.y;')
{ const i = luci.indexOf('( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), r = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );', j = luci.indexOf(r, i)
  if (i < 0 || j < 0) throw new Error('shader delle luci diverso dal previsto')
  // luce 0 = sole; le altre campionano la stanza: sui materiali lucidi il loro riflesso arriva già dal panorama
  luci = luci.slice(0, j) + `{ vec3 rifl = reflectedLight.directSpecular;
    if ( UNROLLED_LOOP_INDEX == 0 && uFrondeSi > .5 ) directLight.color *= 1. - texture2D( tFronde, ( uFrondeM * vec4( - vViewPosition, 1. ) ).xy ).r;
    // la luce che sale dal tavolo si spegne dove lo zaino gli sta sopra
    if ( UNROLLED_LOOP_INDEX > 0 && dot( directLight.direction, suMondo ) < 0. ) directLight.color *= mix( .12, 1., smoothstep( 0., .16, quota ) );
    // quanta stanza vede il riflesso: le luci campionate vicine alla sua direzione dicono se qualcosa la copre
    if ( UNROLLED_LOOP_INDEX > 0 ) { float w = pow( max( dot( riflDir, directLight.direction ), 0. ), mix( 4., 20., uDentro ) ) + mix( .02, .001, uDentro ); vec3 k = vec3( .2126, .7152, .0722 ); cielo += vec2( dot( directLight.color, k ), dot( directionalLights[ i ].color, k ) ); riflVede += w * vec2( dot( directLight.color, k ), dot( directionalLights[ i ].color, k ) ); }
    ${r} if ( UNROLLED_LOOP_INDEX > 0 ) reflectedLight.directSpecular = mix( rifl, reflectedLight.directSpecular, uOpaco ); }` + luci.slice(j + r.length) }
const mappe = T.ShaderChunk.lights_fragment_maps.replace(/irradiance \+= getIBLIrradiance\( geometryNormal \);/g, '{ float apre = clamp( cielo.x / cielo.y, 0., 1. ); irradiance += uRimbalzo * uQuanto * mix( vec3( 1. ), vec3( 1.05, 1.15, .5 ) * ( .16 + 2.1 * apre ), uDentro ) + uInterno * uDentro * ( .2 + 1.7 * apre ); }') + `
  { float vede = clamp( riflVede.x / riflVede.y, 0., 1. ); radiance *= vede; clearcoatRadiance *= vede; }
  { vec3 es = material.specularColorBlended * material.dfg.x + material.dfg.y; reflectedLight.directDiffuse *= 1. - clamp( max( es.r, max( es.g, es.b ) ), 0., 1. ); }   // come in Blender: ciò che si riflette non si diffonde`
if (mappe === T.ShaderChunk.lights_fragment_maps) throw new Error('shader del panorama diverso dal previsto')
const normali = T.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', `mapN.xy *= normalScale;
  #ifdef PIEGHE
    vec2 pu = vNormalMapUv * uPieghe.x; float pe = 1.5 / 512.0, ph = texture2D( tPieghe, pu ).r;
    mapN.xy -= vec2( texture2D( tPieghe, pu + vec2( pe, 0. ) ).r - ph, texture2D( tPieghe, pu + vec2( 0., pe ) ).r - ph ) * uPieghe.y / pe;
  #endif`)

/** Quanto resta di ogni materiale dello zaino nella vista a raggi X, visto di fronte; di taglio resta pieno, così i bordi si leggono. */
const VELO: Record<string, number> = { shell: .09, shell_base: .11, shell_fold: .10, lining: .09, mesh: .07, mesh_fine: .12, thread: .3, thread_int: .3, zip: .4, teeth: .4, tape: .25, tips: 1, buckle: .3, webbing: .16, emblem: .5 }
/** Materiali che la luce rimbalzata dentro lo zaino non raggiunge. */
const FUORI = /^(shell|leaf|oak|mineral|carta|emblem|lining|thread$)/
const CASO = 'float casoVelo( vec2 p, float s ) { return fract( 52.9829189 * fract( dot( p + 5.588238 * s, vec2( .06711056, .00583715 ) ) ) ); }'
/** Ombra dello zaino quando è trasparente: ne resta una parte, sparsa sui fotogrammi. */
export function ombraVelata() { const m = new T.MeshDepthMaterial({ side: T.DoubleSide }); m.onBeforeCompile = s => { Object.assign(s.uniforms, { uVelo: uni.velo, uSeme: uni.seme }); s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform float uVelo, uSeme; ${CASO}\nvoid main() { if ( casoVelo( gl_FragCoord.xy, uSeme ) < uVelo * .82 ) discard;`) }; m.customProgramCacheKey = () => 'orva-ombra'; return m }

/** Ombra media della rete del coperchio: passa la stessa quota di luce dei suoi fori, 32 su 100. */
export function ombraRete() { const m = new T.MeshDepthMaterial({ side: T.DoubleSide }); m.onBeforeCompile = s => { s.uniforms.uSeme = uni.seme; s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform float uSeme; ${CASO}\nvoid main() { if ( casoVelo( gl_FragCoord.xy, uSeme ) < .32 ) discard;`) }; m.customProgramCacheKey = () => 'orva-ombra-rete'; return m }

export class Materiali {
  private mem = new Map<string, T.Material>(); private tex = new Map<string, T.Texture>(); private nuove = new Set<T.Texture>(); private attese: Promise<void>[] = []
  constructor(private dati: Record<string, Dati>, private trame: Trame, private aniso: number, private carica: T.TextureLoader) {}
  private t(nome: string, tipo: string, passo: number, srgb = false) {
    const k = `${nome}_${tipo}_${passo}`; let x = this.tex.get(k); if (x) return x
    let base = this.tex.get(`${nome}_${tipo}`)
    if (!base) { let ok = () => {}; this.attese.push(new Promise<void>((si, no) => { ok = si; base = this.carica.load(`./trame/${nome}_${tipo}.webp`, () => ok(), undefined, () => no(new Error(`trama ${nome}_${tipo}`))) })); this.tex.set(`${nome}_${tipo}`, base!) } base = base!
    x = base.clone(); x.source = base.source; x.wrapS = x.wrapT = T.RepeatWrapping; x.flipY = false; x.repeat.set(passo, passo); x.anisotropy = this.aniso; x.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace
    this.tex.set(k, x); this.nuove.add(x); return x
  }
  /** Le texture clonate vanno aggiornate quando l'immagine è arrivata. */
  async pronte() { const a = this.attese; this.attese = []; await Promise.all(a); for (const x of this.nuove) x.needsUpdate = true; this.nuove.clear() }
  /** Materiali degli oggetti arrivati dopo, con il loro carico. */
  aggiungi(d: Record<string, Dati>) { Object.assign(this.dati, d) }
  /** Cambia il solo tessuto esterno: ogni parte in tinta conserva il suo rapporto con il colore di base. */
  tinta(hex: string, base = '#4D5548') { const n = new T.Color(hex), b = new T.Color(base); for (const nome of ['shell', 'shell_base', 'shell_fold', 'thread']) { const m = this.mem.get(nome) as T.MeshPhysicalMaterial | undefined, d = this.dati[nome]; if (!m || !d) continue; const k = d.trama ? 1 / this.trame[d.trama].media : 1; m.color.setRGB(d.colore[0] * n.r / b.r * k, d.colore[1] * n.g / b.g * k, d.colore[2] * n.b / b.b * k, T.LinearSRGBColorSpace) } }
  /** Accende o spegne la trasparenza: da spenta lo zaino usa gli shader normali, senza costi. */
  // VELO_S: ogni materiale ha il suo disegno casuale, altrimenti due strati vicini si nascondono a vicenda e dove si incrociano restano righe
  velo(si: boolean) { for (const k in VELO) { const m = this.mem.get(k) as T.MeshPhysicalMaterial | undefined; if (!m || !!m.alphaToCoverage === si) continue; m.alphaToCoverage = si; if (si) { m.defines!.VELO = VELO[k].toFixed(3); m.defines!.VELO_S = `${(Object.keys(VELO).indexOf(k) + 1) * 17}.` } else { delete m.defines!.VELO; delete m.defines!.VELO_S } m.needsUpdate = true } }
  /** Taglia il solo zaino, mai gli oggetti, con un piano: null lo rimette intero. */
  private piani: T.Plane[] | null = null
  taglio(p: T.Plane | null) { this.piani = p ? [p] : null; for (const k in VELO) { const m = this.mem.get(k); if (m) { m.clippingPlanes = this.piani; m.clipShadows = !!p } } }
  prendi(nome: string): T.Material {
    const g = this.mem.get(nome); if (g) return g
    const d = this.dati[nome]; if (!d) { console.warn('materiale assente', nome); return new T.MeshStandardMaterial({ color: 0x888888 }) }
    const n = (k: string, v = 0) => (typeof d[k] === 'number' ? d[k] as number : v), coat = n('Coat_Weight'), film = n('Thin_Film_Thickness'), vetro = n('Transmission_Weight') > 0
    const m = new T.MeshPhysicalMaterial({ side: T.DoubleSide }); m.name = nome; m.shadowSide = T.DoubleSide
    m.color.setRGB(d.colore[0], d.colore[1], d.colore[2], T.LinearSRGBColorSpace); m.roughness = d.rug; m.metalness = d.met
    m.specularIntensity = Math.min(1, n('Specular_IOR_Level', .5) * 2) * (TARATURA[nome] ?? 1); m.clearcoat = coat; m.clearcoatRoughness = n('Coat_Roughness'); if (film) { m.iridescence = .8; m.iridescenceIOR = n('Thin_Film_IOR', 1.4); m.iridescenceThicknessMinimum = m.iridescenceThicknessMaximum = film }
    if (vetro) { m.color.set(0); m.blending = T.AdditiveBlending; m.transparent = true; m.depthWrite = false; m.roughness = .02; m.side = T.FrontSide }
    const defs: Record<string, string> = {}; let pieghe: T.Texture | null = null, up = new T.Vector2()
    if (d.trama) {
      const q = this.trame[d.trama], passo = (d.scala ?? 1) / q.lato * 1; m.map = this.t(d.trama, 'colore', passo, d.tinge === false); m.normalMap = this.t(d.trama, 'normale', passo); m.roughnessMap = this.t(d.trama, 'rugosita', passo)
      if (d.tinge === false) m.color.set(0xffffff); else m.color.multiplyScalar(1 / q.media); m.roughness = d.rug / q.rug; const f = d.forza ?? 1; m.normalScale.set(f, -f)
      if (d.pieghe) { const L = this.trame.grinze.lato; defs.PIEGHE = ''; pieghe = this.t('grinze', 'altezza', 1); up.set(1 / (passo * L), d.pieghe / L) }
    }
    // lucidi: riflesso dal panorama. Opachi: riflesso dalle luci campionate, che rispettano le ombre
    const opaco = !vetro && d.met < .5 && d.rug > .42 && !(coat > .5); m.envMapIntensity = opaco ? 0 : 1; const r = RIMBALZO[nome] ?? [0, 0, 0]
    if (opaco && !(nome in TARATURA)) m.specularIntensity *= .85
    m.defines = { ...m.defines, ...defs }
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uOpaco: { value: opaco ? 1 : 0 }, uRimbalzo: { value: new T.Vector3(...r) }, uQuanto: uni.rimbalzo, tPieghe: { value: pieghe }, uPieghe: { value: up }, tFronde: uni.fronde, uFrondeM: uni.frondeM, uVelo: uni.velo, uSeme: uni.seme, uDentro: uni.dentro, uInterno: { value: new T.Vector3(...(FUORI.test(nome) ? [0, 0, 0] : [.72, .42, .24])) }, uFrondeSi: nome.startsWith('leaf') ? { value: 0 } : uni.frondeSi })
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uOpaco, uQuanto; uniform vec3 uRimbalzo, uInterno; uniform float uDentro; uniform sampler2D tPieghe; uniform vec2 uPieghe; uniform sampler2D tFronde; uniform mat4 uFrondeM; uniform float uFrondeSi, uVelo, uSeme;\n' + CASO).replace('#include <opaque_fragment>', `#ifdef VELO\n{ float f = 1. - abs( dot( normalize( vViewPosition ), normal ) ), q = mix( 1., mix( VELO, .85, f * f * f ), uVelo ); diffuseColor.a = clamp( q + ( casoVelo( gl_FragCoord.xy, uSeme + VELO_S + ( gl_FrontFacing ? 0. : 7. ) ) - .5 ) * .25 * step( q, .999 ), 0., 1. ); if ( diffuseColor.a < .02 ) discard; }\n#endif\n#include <opaque_fragment>`).replace('#include <lights_fragment_begin>', luci).replace('#include <lights_fragment_maps>', mappe).replace('#include <normal_fragment_maps>', normali)
    }
    m.customProgramCacheKey = () => 'orva'; this.mem.set(nome, m); return m
  }
}

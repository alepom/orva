import * as T from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import type { Stanza } from './luce'
import { uni } from './materiali'
const VS = 'varying vec2 v; void main() { v = uv; gl_Position = vec4( position.xy, 0., 1. ); }'
export interface Opzioni { campioni: number; cupole: number; ombraSole: number; ombraCupola: number }
/** In movimento: un fotogramma con luci fisse. Da fermo: media di molti fotogrammi con sole, stanza e pixel spostati ogni volta. */
export class Resa {
  sole = new T.DirectionalLight(0xffffff, 1); cupole: T.DirectionalLight[] = []; n = 0; esposizione = 1; versoSole = new T.Vector3(); angoloSole = .0055; /** diaframma, in metri, e distanza a fuoco: solo nell'immagine definitiva */ lente = 0; fuoco = .15; /** mette a fuoco da sé la superficie più vicina al centro dell'inquadratura */ cerca = true; /** luce rimbalzata e riflessi fra le superfici, solo a scena ferma */ rimbalzi = true; ritocca: (() => void) | null = null; centro = new T.Vector3(0, .24, 0); raggio = .46
  private vivo: T.WebGLRenderTarget; private acc: T.WebGLRenderTarget[]; private media: FullScreenQuad; private uscita: FullScreenQuad; private fisse: { d: T.Vector3; c: T.Vector3 }[]; private dirX = new T.Vector3(); private dirY = new T.Vector3(); private giro = 0; private ombre = true
  constructor(private r: T.WebGLRenderer, private s: T.Scene, private c: T.PerspectiveCamera, private stanza: Stanza, lut: T.Data3DTexture, private o: Opzioni) {
    const f = r.extensions.has('EXT_color_buffer_float') ? T.FloatType : T.HalfFloatType, a = { type: f, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter } as const
    this.vivo = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }); this.acc = [new T.WebGLRenderTarget(4, 4, a), new T.WebGLRenderTarget(4, 4, a)]
    this.media = new FullScreenQuad(new T.ShaderMaterial({ vertexShader: VS, fragmentShader: 'uniform sampler2D tA, tB; uniform float k; varying vec2 v; void main() { vec3 n = min( texture2D( tB, v ).rgb, vec3( 40. ) ); gl_FragColor = vec4( mix( texture2D( tA, v ).rgb, n, k ), mix( texture2D( tA, v ).a, texture2D( tB, v ).a, k ) ); }', uniforms: { tA: { value: null }, tB: { value: null }, k: { value: 1 } }, depthTest: false, depthWrite: false }))
    this.uscita = new FullScreenQuad(new T.ShaderMaterial({ vertexShader: VS, depthTest: false, depthWrite: false, uniforms: { tA: { value: null }, tB: { value: null }, k: { value: 0 }, e: { value: 1 }, q: { value: new T.Vector2(1, 1) }, tL: { value: lut } }, fragmentShader: `precision highp sampler3D; uniform sampler2D tA, tB; uniform sampler3D tL; uniform float k, e; uniform vec2 q; varying vec2 v;
      float caso( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
      void main() { vec2 u = min( v * q, q - .5 / vec2( textureSize( tA, 0 ) ) ); vec3 c = mix( texture2D( tA, u ).rgb, texture2D( tB, u ).rgb, k ) * e; vec2 a = ( v - .5 ) * vec2( 1., .82 ); float bordo = 1. + dot( a, a ) * .62; c /= bordo * bordo;   // come in ogni obiettivo, gli angoli ricevono un poco meno luce
        vec3 z = clamp( ( log2( max( c, vec3( 1e-6 ) ) ) + 12.47393 ) / 16.499999, 0., 1. ); vec3 d = texture( tL, ( z * 32. + .5 ) / 33. ).rgb; float gr = caso( gl_FragCoord.xy ) + caso( gl_FragCoord.yx + 31. ) - 1.; gl_FragColor = vec4( d + gr * ( .0035 + .007 * d * ( 1. - d ) ), 1. ); }` }))
    this.fisse = stanza.gruppi(o.cupole); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.shadowMap.autoUpdate = false
    const luce = (l: T.DirectionalLight, m: number) => { l.castShadow = true; l.shadow.mapSize.set(m, m); s.add(l, l.target); return l }
    luce(this.sole, o.ombraSole); for (let i = 0; i < o.cupole; i++) this.cupole.push(luce(new T.DirectionalLight(), o.ombraCupola))
  }
  /** Direzione dei raggi del sole e zona inquadrata dalla sua ombra. */
  imposta(raggi: T.Vector3, irr: number, colore: T.Color) {
    this.versoSole.copy(raggi).negate().normalize(); this.dirX.set(0, 1, 0).cross(this.versoSole).normalize(); this.dirY.crossVectors(this.versoSole, this.dirX); this.sole.intensity = irr; this.sole.color.copy(colore)
    const k = this.sole.shadow.camera; k.left = k.bottom = -1.75; k.right = k.top = 1.75; k.near = .05; k.far = 6; k.updateProjectionMatrix(); this.sole.shadow.normalBias = .0015; this.sole.shadow.bias = -.0002
    for (const l of this.cupole) { l.shadow.normalBias = .0022; l.shadow.bias = -.0004 }
  }
  /** Restringe le ombre allo zaino quando lo si guarda da pochi centimetri. */
  vicino(si: boolean) { const k = this.sole.shadow.camera, m = si ? .62 : 1.75; if (k.right === m) return; k.left = k.bottom = -m; k.right = k.top = m; k.updateProjectionMatrix(); this.sole.shadow.normalBias = si ? .0006 : .0015; this.riparti(true) }
  /** Cambia stanza, sole e sagome fuori campo; un sole spento lascia tutto alla stanza. */
  luce(stanza: Stanza, raggi: T.Vector3, irr: number, colore: T.Color, sagome: T.Mesh[], distanza: number) {
    for (const g of this.sagome) g.castShadow = false; this.stanza = stanza; this.fisse = stanza.gruppi(this.o.cupole); this.imposta(raggi, irr, colore); const vecchia = uni.fronde.value; this.sagome = []; uni.fronde.value = null
    if (sagome.length) { const c = this.centro.clone(); this.centro.set(0, .24, 0); this.fronde(sagome, distanza); this.centro.copy(c) } vecchia?.dispose(); this.riparti(true)
  }
  /** Disegna una volta le sagome viste dal sole e le sfuma quanto il disco solare a quella distanza. */
  private vp = new T.Matrix4(); private sagome: T.Mesh[] = []
  fronde(g: T.Mesh[], distanza: number) {
    const { r, s } = this, L = 1024, k = this.sole.shadow.camera.clone(), a = new T.WebGLRenderTarget(L, L), b = new T.WebGLRenderTarget(L, L, { depthBuffer: false }), sf = s.background; this.sagome = g; this.posa(this.sole, this.versoSole, 3, 0); k.position.copy(this.sole.position); k.lookAt(this.centro); k.updateMatrixWorld(); k.layers.set(1); g.forEach(o => o.layers.enable(1))
    s.overrideMaterial = new T.MeshBasicMaterial({ side: T.DoubleSide }); s.background = null; r.setRenderTarget(a); r.setClearColor(0, 1); r.clear(); r.render(s, k); s.overrideMaterial = null; s.background = sf
    const q = new FullScreenQuad(new T.ShaderMaterial({ vertexShader: VS, uniforms: { t: { value: a.texture }, q: { value: this.angoloSole * distanza / 3.5 } }, fragmentShader: 'uniform sampler2D t; uniform float q; varying vec2 v; void main() { float s = 0.; for ( int i = 0; i < 96; i ++ ) { float a = float( i ) * 2.399963, k = sqrt( ( float( i ) + .5 ) / 96. ) * q; s += texture2D( t, v + k * vec2( cos( a ), sin( a ) ) ).r; } gl_FragColor = vec4( vec3( s / 96. ), 1. ); }', depthTest: false, depthWrite: false })); r.setRenderTarget(b); q.render(r); r.setRenderTarget(null); a.dispose(); q.dispose()
    uni.fronde.value = b.texture; this.vp.makeTranslation(.5, .5, .5).scale(new T.Vector3(.5, .5, .5)).multiply(k.projectionMatrix).multiply(k.matrixWorldInverse)
  }
  misura(w: number, h: number, dpr: number) { this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); const x = Math.round(w * dpr), y = Math.round(h * dpr); this.vivo.setSize(x, y); for (const a of this.acc) a.setSize(x, y); this.c.aspect = w / h; this.c.updateProjectionMatrix(); this.riparti(true) }
  riparti(ombre = false) { this.n = 0; if (ombre) this.ombre = true }
  private posa(l: T.DirectionalLight, d: T.Vector3, dist: number, m: number) { l.target.position.copy(this.centro); l.position.copy(this.centro).addScaledVector(d, dist); l.target.updateMatrixWorld(); if (l !== this.sole) { const k = l.shadow.camera; if (k.right !== m) { k.left = k.bottom = -m; k.right = k.top = m; k.near = .02; k.far = dist + m * 1.6; k.updateProjectionMatrix() } } }
  private luciFisse(raggio: number) { for (const g of this.sagome) g.castShadow = false; uni.frondeSi.value = this.sagome.length ? 1 : 0; this.c.updateMatrixWorld(); uni.frondeM.value.multiplyMatrices(this.vp, this.c.matrixWorld); this.posa(this.sole, this.versoSole, 3, 0); this.sole.shadow.radius = 1.6; this.cupole.forEach((l, i) => { const f = this.fisse[i]; this.posa(l, f.d, .9, raggio); l.color.setRGB(f.c.x, f.c.y, f.c.z, T.LinearSRGBColorSpace); l.intensity = 1; l.shadow.radius = 8; l.shadow.intensity = .6 + .3 * uni.dentro.value }) }
  private luciMosse(i: number) {
    for (const g of this.sagome) g.castShadow = true; uni.frondeSi.value = 0
    const f = (a: number) => a - Math.floor(a), d = new T.Vector3(), c = new T.Vector3(), R = Math.sqrt(f(.5 + i * .7548776662)) * this.angoloSole, F = 2 * Math.PI * f(.5 + i * .5698402909); d.copy(this.versoSole).addScaledVector(this.dirX, R * Math.cos(F)).addScaledVector(this.dirY, R * Math.sin(F)).normalize(); this.posa(this.sole, d, 3, 0); this.sole.shadow.radius = .6
    this.cupole.forEach((l, j) => { const q = i * this.cupole.length + j; this.stanza.campione(f(.5 + q * .6180339887), f(.5 + q * .7548776662), f(.5 + q * .5698402909), d, c); this.posa(l, d, .9, this.raggio); c.divideScalar(this.cupole.length); l.color.setRGB(c.x, c.y, c.z, T.LinearSRGBColorSpace); l.intensity = 1; l.shadow.radius = 1; l.shadow.intensity = 1; l.shadow.autoUpdate = true })
  }
  get finita() { return this.n > this.o.campioni }
  /** mosso = camera o modello cambiati; forma = è cambiato anche il modello, quindi le ombre. */
  fotogramma(mosso: boolean, forma: boolean) {
    const { r, s, c } = this; if (mosso) { this.n = 0; if (forma) this.ombre = true }
    this.cadenza(mosso); if (this.finita) return false
    uni.seme.value = this.n; uni.gi.value = 0
    if (this.n === 0) { this.luciFisse(this.raggio); if (this.ombre) { r.shadowMap.needsUpdate = true; this.turno++; const poche = forma && this.dopo; this.sole.shadow.autoUpdate = !poche || this.turno % 2 === 0; this.cupole.forEach((l, i) => { l.shadow.autoUpdate = !poche || (this.turno % 2 === 1 && (this.turno >> 1) % this.cupole.length === i) }); this.ombre = poche; this.dopo = forma } else this.dopo = false; c.clearViewOffset(); const q = mosso ? this.scala : 1, x = Math.round(this.vivo.width * q), y = Math.round(this.vivo.height * q); this.vivo.viewport.set(0, 0, x, y); this.vivo.scissor.set(0, 0, x, y); this.ritocca?.(); r.setRenderTarget(this.vivo); r.render(s, c); this.mostra(this.vivo.texture, this.vivo.texture, 0, x / this.vivo.width, y / this.vivo.height); this.vivo.viewport.set(0, 0, this.vivo.width, this.vivo.height); this.vivo.scissor.copy(this.vivo.viewport); if (!mosso) { this.n = 1; if (!this.fermo) this.fermo = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false }); this.copia(); if (this.cerca && this.lente > 0) this.autofuoco() } else this.n = 0; return true }
    this.sole.shadow.autoUpdate = true; const i = this.n - 1, w = this.vivo.width, h = this.vivo.height, f = (a: number) => a - Math.floor(a); this.luciMosse(i); r.shadowMap.needsUpdate = true; this.ombre = true
    let sx = 0, sy = 0; uni.scarto.value.set(0, 0); const lp = this.lente > 0 ? c.position.clone() : null
    if (lp) { const R = this.lente * Math.sqrt(f(.5 + i * .8191725134)), F = 2 * Math.PI * f(.5 + i * .6710436067), a = R * Math.cos(F), b = R * Math.sin(F), k = h * c.projectionMatrix.elements[5] / 2 / this.fuoco; c.updateMatrixWorld(); const e = c.matrixWorld.elements; c.position.x += e[0] * a + e[4] * b; c.position.y += e[1] * a + e[5] * b; c.position.z += e[2] * a + e[6] * b; sx = -a * k; sy = b * k; uni.scarto.value.set(a, b) }   // ogni fotogramma guarda da un punto diverso della lente, puntando lo stesso piano a fuoco
    if (this.rimbalzi && !uni.velo.value && i > 0) { uni.gi.value = 1; uni.prima.value = this.acc[this.giro].texture; uni.pm.value.copy(c.projectionMatrix) }
    c.setViewOffset(w, h, f(.5 + i * .7548776662) - .5 + sx, f(.5 + i * .5698402909) - .5 + sy, w, h); this.ritocca?.(); r.setRenderTarget(this.vivo); r.render(s, c); c.clearViewOffset(); uni.gi.value = 0
    if (lp) c.position.copy(lp); const da = this.acc[this.giro], a = this.acc[1 - this.giro], m = this.media.material as T.ShaderMaterial; m.uniforms.tA.value = da.texture; m.uniforms.tB.value = this.vivo.texture; m.uniforms.k.value = 1 / (i + 1); r.setRenderTarget(a); this.media.render(r); this.giro = 1 - this.giro
    this.mostra(this.fermo!.texture, a.texture, T.MathUtils.smoothstep(i, 4, 28)); this.n++; return true
  }
  /** Ricomincia ad affinare partendo dall'immagine finita, che resta sotto finché quella nuova non è pulita. */
  riprendi() { if (this.n < 2 || !this.fermo) return; this.copia(this.acc[this.giro].texture); this.n = 1 }
  private turno = 0; private dopo = false   // mentre qualcosa si muove si aggiorna un'ombra per fotogramma: il sole ogni due, le altre a turno
  private fermo?: T.WebGLRenderTarget
  private punto = new Uint16Array(4)
  private autofuoco() {
    const { width: w, height: h } = this.fermo!, { c } = this, v = new T.Vector3(); c.updateMatrixWorld()
    const legge = (x: number, y: number) => { this.r.readRenderTargetPixels(this.fermo!, Math.round(w * (.5 + x)), Math.round(h * (.5 + y)), 1, 1, this.punto); const a = T.DataUtils.fromHalfFloat(this.punto[3]); if (!(a > .05) || a === 1) return 1e9
      const q = c.projectionMatrixInverse.elements; v.set(2 * x * q[0] * a, 2 * y * q[5] * a, -a).applyMatrix4(c.matrixWorld); return v.distanceTo(this.centro) < this.raggio * 1.1 ? a : 1e9 }   // il muro dietro lo zaino non conta
    for (const r of [.05, .14, .25]) { let d = 1e9; for (const [x, y] of [[0, 0], [-r, 0], [r, 0], [0, -r], [0, r]]) d = Math.min(d, legge(x, y)); if (d < 1e9) { this.fuoco = d; return } }
    this.fuoco = Math.max(.05, -v.copy(this.centro).applyMatrix4(c.matrixWorldInverse).z)
  }
  private copia(da = this.vivo.texture) { this.fermo!.setSize(this.vivo.width, this.vivo.height); const m = this.media.material as T.ShaderMaterial; m.uniforms.tA.value = m.uniforms.tB.value = da; m.uniforms.k.value = 1; this.r.setRenderTarget(this.fermo!); this.media.render(this.r) }
  /** Fotogrammi consegnati e non ancora finiti: oltre due si aspetta, altrimenti la coda si riempie e l'immagine si blocca a scatti. */
  private coda: { s: WebGLSync; t: number }[] = []
  get libera() { const g = this.r.getContext() as WebGL2RenderingContext, ora = performance.now(); while (this.coda.length && (g.clientWaitSync(this.coda[0].s, 0, 0) !== g.TIMEOUT_EXPIRED || ora - this.coda[0].t > 400)) g.deleteSync(this.coda.shift()!.s); return this.coda.length < 2 }
  private consegna() { const g = this.r.getContext() as WebGL2RenderingContext, s = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); if (s) this.coda.push({ s, t: performance.now() }); g.flush() }
  /** Risoluzione mentre la scena si muove: scende se non si arriva a 40 fotogrammi al secondo, risale quando c'è margine. Da ferma è sempre piena. */
  scala = 1; private tempi: number[] = []; private prima = 0; private bene = 0; private attesa = 0; private eraMosso = false
  private cadenza(mosso: boolean) {
    const ora = performance.now(), d = ora - this.prima, segue = mosso && this.eraMosso; this.prima = ora; this.eraMosso = mosso; if (!segue) { this.tempi.length = 0; return }
    this.tempi.push(Math.min(d, 60)); if (this.tempi.length < 14) return; const media = this.tempi.reduce((a, b) => a + b, 0) / 14; this.tempi.length = 0
    if (media > 24) { if (this.bene < 0) this.attesa = 40; this.scala = Math.max(.7, this.scala * .9); this.bene = 0 } else if (media < 18.5 && this.scala < 1 && --this.attesa <= 0 && (this.bene < 0 || ++this.bene > 6)) { this.scala = Math.min(1, this.scala * 1.08); this.bene = -1 }
  }
  private mostra(a: T.Texture, b: T.Texture, k: number, x = 1, y = 1) { const m = this.uscita.material as T.ShaderMaterial; m.uniforms.tA.value = a; m.uniforms.tB.value = b; m.uniforms.k.value = k; m.uniforms.e.value = this.esposizione; (m.uniforms.q.value as T.Vector2).set(x, y); this.r.setRenderTarget(null); this.uscita.render(this.r); this.consegna() }
}

import * as T from 'three'
/** Rumore morbido che si ripete senza giunte in tre dimensioni: serve a tutte le irregolarità delle superfici. */
export function rumore3D(L = 64) {
  let s = 7; const a = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }, d = new Uint8Array(L ** 3 * 4); for (let i = 0; i < d.length; i++) d[i] = a() * 256
  const t = new T.Data3DTexture(d, L, L, L); t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t
}
/** Come si è consumata una superficie: spigoli scoperti, polvere, macchie nella finitura, tono irregolare, impronte, graffi, pelo che schiarisce di taglio. */
export interface Uso { sp?: number; po?: number; ma?: number; to?: number; im?: number; gr?: number; pe?: number; /** colore e rugosità (in proporzione) dello spigolo consumato */ bordo?: [number, number, number]; br?: number }
const nero: Uso = { sp: .55, po: .5, ma: .3, to: .12, im: .25, bordo: [.055, .053, .05], br: .72 }, metallo: Uso = { sp: .35, po: .12, ma: .14, to: .03, im: .22, gr: .6, bordo: [.8, .78, .75], br: .7 }, stoffa: Uso = { sp: .5, to: .105, ma: .10, pe: .55 }
export const USO: Record<string, Uso> = {
  shell: { ...stoffa }, shell_base: { ...stoffa, sp: .7, to: .13 }, shell_fold: { ...stoffa }, lining: { ...stoffa, to: .14, pe: .35 }, webbing: { ...stoffa, sp: .4, pe: .6 }, tape: { to: .1, pe: .4 }, mesh: { to: .12, pe: .4 }, thread: { to: .25, pe: .5 }, thread_int: { to: .25, pe: .4 },
  zip: { ...nero, sp: .7, bordo: [.10, .10, .097] }, teeth: { ...nero, sp: .8, po: .2, bordo: [.12, .12, .115], br: .6 }, buckle: { ...nero, sp: .4, im: .3 }, emblem: { ma: .3, to: .1 }, tips: { sp: .4, ma: .5, to: .10, im: .4, gr: .9, bordo: [.86, .48, .30], br: .7 },
  obj_body: { ...nero, sp: .7 }, obj_leather: { ...nero, sp: .25, im: 0, po: .5 }, obj_rubber: { ...nero, sp: .45, po: .9, im: 0, bordo: [.04, .039, .037], br: .8 }, obj_barrel: { ...nero, sp: .55, bordo: [.12, .117, .11], br: .6 }, obj_black: { ...nero, sp: .5, po: .3 }, obj_graphite: { ...nero, sp: .5 }, obj_polymer: { sp: .2, po: .2, ma: .25, to: .05, im: .3, bordo: [.7, .67, .6] },
  obj_screen: { im: .30, po: .35, gr: .1 }, obj_panel: { im: .30, po: .35, gr: .1 }, obj_back: { im: .45, po: .3, ma: .08, sp: .2, bordo: [.06, .09, .13] }, obj_inner: { po: .15 }, obj_steel: metallo, obj_chrome: { ...metallo, ma: .2 }, obj_alu: { ...metallo, sp: .5, im: .3, gr: .4, ma: .05, to: .015, bordo: [.34, .345, .355] }, obj_frame: metallo, obj_silver: metallo, obj_copper: { ...metallo, bordo: [.8, .42, .24] },
  obj_enamel: { sp: .45, po: .2, ma: .3, to: .06, im: .3, gr: .25, bordo: [.24, .28, .22], br: .7 }, obj_linen: { sp: .5, to: .08, ma: .1, pe: .25, bordo: [.52, .46, .35] }, obj_pages: { to: .10 }, obj_hide: { sp: .8, to: .28, ma: .35, bordo: [.17, .078, .036], br: .8 }, obj_shellcase: { ...stoffa, sp: .6, bordo: [.05, .052, .054] }, obj_tape: { to: .1, pe: .4 }, obj_canvas: { ...stoffa, sp: .5 }, obj_canopy: { ...stoffa, pe: .2 },
  obj_fleece: { to: .10, pe: .9 }, obj_rib: { to: .10, pe: .8 }, obj_fleece_in: { to: .12, pe: .9 }, obj_cord: { to: .12, pe: .4 }, obj_thread: { to: .3 }, obj_white: { sp: .3, to: .05 }, obj_red: { sp: .4, bordo: [.55, .06, .04] }, oak: { ma: .22, to: .07, po: .05, gr: .15 }, mineral: { to: .05 },
}
/** Dichiarazioni comuni a tutti i materiali. */
export const TESTA = `precision highp sampler3D;
uniform sampler3D tRumore; uniform sampler2D tSegni, tPrima; uniform vec4 uUso, uUso2; uniform vec4 uBordo; uniform float uGI; uniform mat4 uPM; uniform vec2 uScarto;
varying vec3 vLoc, vMondo; varying vec2 vMm; uniform vec4 uTaglio;
#ifdef CUCITO
varying vec3 vRip; uniform sampler3D tCuci; uniform vec3 uCuciMin, uCuciK;
#endif
float segno = 0., logoro = 0.;
vec3 rilievo( vec3 p, vec3 n, float h ) { vec3 sx = dFdx( p ), sy = dFdy( p ), a = cross( sy, n ), b = cross( n, sx ); float k = dot( sx, a ); return normalize( abs( k ) * n - sign( k ) * ( dFdx( h ) * a + dFdy( h ) * b ) ); }
float dado( vec2 p, float k ) { return fract( fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ) + k ); }
#if defined( GI ) && ! defined( VELO )
#define gi uGI
/** Cerca lungo un raggio, nell'immagine già accumulata, la superficie che lo ferma: rgb = luce che manda, a = 1 se c'è. La profondità è nel canale alfa. */
vec4 incontra( vec3 P, vec3 D, float lungo, float u ) {
  float t0 = 0.; for ( int i = 0; i < PASSI; i ++ ) { float f = ( float( i ) + u ) / float( PASSI ), t = lungo * f * f + .0006; vec3 p = P + D * t; if ( p.z > - .006 ) break; vec4 k = uPM * vec4( p.xy + uScarto, p.z, 1. ); vec2 q = k.xy / k.w * .5 + .5; if ( q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1. ) break;
    vec4 c = textureLod( tPrima, q, 0. ); float dz = - p.z - c.a; if ( c.a != 1. && dz > .0005 && dz < .014 + ( t - t0 ) * 1.4 ) return vec4( min( c.rgb, vec3( 6. ) ), 1. ); t0 = t; } return vec4( 0. ); }
#else
#define gi 0.
#endif`
/** Usura, polvere, impronte e cuciture: si applica dopo la normale e prima della luce. */
export const SUPERFICIE = `{ vec3 n0 = nonPerturbedNormal, P = - vViewPosition, px = dFdx( P ), py = dFdy( P ); float curva = ( dot( dFdx( n0 ), px ) + dot( dFdy( n0 ), py ) ) / max( dot( px, px ) + dot( py, py ), 1e-14 );
  vec4 g1 = texture( tRumore, vLoc / 900. ), g2 = texture( tRumore, vLoc.yzx / 190. ), g3 = texture( tRumore, vLoc.zxy / 41. ); 
  #ifdef SEGNI
    vec3 sg = texture2D( tSegni, vMm / 110. ).rgb;
  #else
    const vec3 sg = vec3( 0. );   // le stoffe non prendono impronte: si risparmia una delle 16 immagini che una scheda può leggere insieme
  #endif
 
  diffuseColor.rgb *= 1. + uUso.w * 2.2 * ( ( g1.r + .5 * g2.r + .22 * g3.r ) / 1.72 - .5 ); roughnessFactor *= 1. + uUso.z * 2. * ( ( g1.g + .6 * g2.g + .3 * g3.g ) / 1.9 - .5 );
  float sp = uUso.x * smoothstep( 160., 900., curva ) * smoothstep( .40, .62, .55 * g2.b + .45 * g3.b ); logoro = sp; diffuseColor.rgb = mix( diffuseColor.rgb, uBordo.r < 0. ? diffuseColor.rgb * 1.35 : uBordo.rgb, sp * .8 ); roughnessFactor *= mix( 1., uBordo.a, sp );
  float incavo = smoothstep( - 120., - 900., curva ); diffuseColor.rgb *= 1. - .35 * incavo;
  float po = uUso.y * sg.b * ( .35 + .65 * g1.b ) + uUso.y * .05 * incavo; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .42, .39, .34 ), po * .30 ); roughnessFactor = mix( roughnessFactor, .95, po * .6 ); metalnessFactor *= 1. - po * .5;
  segno = uUso2.x * sg.r * smoothstep( .35, .65, g1.a * .7 + g2.a * .3 ); roughnessFactor += segno * .16; float gr = uUso2.y * sg.g * smoothstep( .38, .6, g1.b ); roughnessFactor = clamp( roughnessFactor + gr * .10, .03, 1. ); diffuseColor.rgb *= 1. - gr * .10;
  float taglio = 1. - abs( dot( normalize( vViewPosition ), n0 ) ); diffuseColor.rgb *= 1. + uUso2.z * taglio * taglio * taglio * 1.6;
  #ifdef FOGLIA
    diffuseColor.rgb *= .85 + .5 * g2.r; if ( ! gl_FrontFacing ) { diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .20, .225, .15 ), .6 ); roughnessFactor = .75; }   // il rovescio dell'ulivo è chiaro e opaco
  #endif
  #ifdef CUCITO
  { vec4 cu = texture( tCuci, ( vRip - uCuciMin ) * uCuciK ); float w = cu.a; vec3 ve = ( cu.rgb * 255. - 127. ) * 12. / 127., c = vRip + ve; float d = length( ve );
    // la stoffa si arriccia di traverso al filo: il rumore si legge sul punto di cucitura più vicino, così ogni piega corre diritta
    float q = smoothstep( .30, .70, texture( tRumore, c / 330. ).r * .6 + texture( tRumore, c.yzx / 150. ).g * .4 );
    float h = - .34 * exp( - d * d / 1.7 ) + ( 1.35 * q - .5 ) * exp( - d / 7.5 ) * ( 1. - .55 * exp( - d * d / 5. ) );
    normal = rilievo( P, normal, h * w * .001 ); diffuseColor.rgb *= 1. - w * ( .26 * exp( - d * d / 1.3 ) - .14 * ( q - .5 ) * exp( - d / 8. ) ); }
  #endif
  #ifdef FILO
    normal = rilievo( P, normal, .00005 * sin( ( vMm.y / 2.9333 + vMm.x / .9 ) * 6.2832 ) ); diffuseColor.rgb *= .82 + .30 * sin( ( vMm.y / 2.9333 + vMm.x / .9 ) * 6.2832 + 1. );
  #endif
}`
/** Dopo i parametri fisici: le impronte appannano anche la vernice trasparente. */
export const VERNICE = `
#ifdef USE_CLEARCOAT
  material.clearcoatRoughness = min( 1., material.clearcoatRoughness + segno * .22 + logoro * .2 );
#endif`
/** Luce rimbalzata e riflessi fra le superfici, un raggio per tipo a fotogramma: la media dei fotogrammi li rende esatti. */
export const RIMBALZI = `
#if defined( GI ) && ! defined( VELO )
#ifdef ENVMAP_TYPE_PMREM
  #define CIELO( d, r ) ( textureLod( envMap, envMapRotation * transformDirectionByInverseViewMatrix( d, viewMatrix ), roughnessToMip( r ) ).rgb * envMapIntensity )
#else
  #define CIELO( d, r ) vec3( 0. )
#endif
if ( uGI > .5 ) { vec3 P = - vViewPosition + nonPerturbedNormal * ( .0007 + .0009 * vViewPosition.z ), su = suMondo, V = geometryViewDir; float a1 = dado( gl_FragCoord.xy, uSeme * .7548776662 ), a2 = dado( gl_FragCoord.yx + 17., uSeme * .5698402909 ), a3 = dado( gl_FragCoord.xy + 41., uSeme * .6180339887 ), a4 = dado( gl_FragCoord.yx + 73., uSeme * .8191725134 ), a5 = dado( gl_FragCoord.xy + 97., uSeme * .6710436067 );
  vec3 N = normal, t = normalize( abs( N.y ) < .9 ? cross( N, vec3( 0., 1., 0. ) ) : cross( N, vec3( 1., 0., 0. ) ) ), b = cross( N, t ); float f = 6.2831853 * a1, r = sqrt( a2 ); vec3 D = normalize( ( t * cos( f ) + b * sin( f ) ) * r + N * sqrt( 1. - a2 ) ); if ( dot( D, nonPerturbedNormal ) < 0. ) D = reflect( D, nonPerturbedNormal );
  vec4 h = incontra( P, D, .42, a3 ); if ( h.a < .5 && dot( D, su ) < 0. ) h.rgb = CIELO( D, .7 ) * mix( .35, 1., smoothstep( 0., .2, quota ) ); irradiance += PI * h.rgb * uGI2;
  #ifdef USE_CLEARCOAT
    float ru = material.clearcoat > .5 ? material.clearcoatRoughness : material.roughness; vec3 M = material.clearcoat > .5 ? geometryClearcoatNormal : N;
  #else
    float ru = material.roughness; vec3 M = N;
  #endif
  float al = ru * ru, c = sqrt( ( 1. - a4 ) / ( 1. + ( al * al - 1. ) * a4 ) ), s = sqrt( 1. - c * c ); f = 6.2831853 * a5; t = normalize( abs( M.y ) < .9 ? cross( M, vec3( 0., 1., 0. ) ) : cross( M, vec3( 1., 0., 0. ) ) ); b = cross( M, t ); D = reflect( - V, normalize( ( t * cos( f ) + b * sin( f ) ) * s + M * c ) );
  if ( dot( D, nonPerturbedNormal ) > 0. ) { h = incontra( P, D, 1.1, a3 ); bool giu = dot( D, su ) < 0.; if ( h.a > .5 ) { radiance = h.rgb; 
  #ifdef USE_CLEARCOAT
    clearcoatRadiance = h.rgb;
  #endif
  } else if ( giu && uOpaco > .5 ) radiance += CIELO( D, ru ) * mix( .35, 1., smoothstep( 0., .2, quota ) ); } }
#endif`

/** Dove passano le cuciture: per ogni cubetto di 4 mm attorno a un punto, la strada verso la cucitura più vicina (rgb, ±12 mm) e quanto conta (a). Coordinate in mm dello zaino chiuso. */
export interface Campo { t: T.Data3DTexture; min: T.Vector3; k: T.Vector3 }
export function campoCuciture(linee: number[][]): Campo {
  const V = 4, R = 3, mi = [1e9, 1e9, 1e9], ma = [-1e9, -1e9, -1e9]; for (const l of linee) for (let i = 0; i < l.length; i++) { mi[i % 3] = Math.min(mi[i % 3], l[i] / 10); ma[i % 3] = Math.max(ma[i % 3], l[i] / 10) }
  const m = mi.map(x => x - 14), n = ma.map((x, i) => Math.ceil((x + 14 - m[i]) / V)), [X, Y, Z] = n, D = new Float32Array(X * Y * Z).fill(1e9), O = new Uint8Array(X * Y * Z * 4).fill(127); for (let i = 3; i < O.length; i += 4) O[i] = 0
  const punto = (x: number, y: number, z: number) => { const a = Math.round((x - m[0]) / V - .5), b = Math.round((y - m[1]) / V - .5), c = Math.round((z - m[2]) / V - .5)
    for (let k = Math.max(0, c - R); k <= Math.min(Z - 1, c + R); k++) for (let j = Math.max(0, b - R); j <= Math.min(Y - 1, b + R); j++) for (let i = Math.max(0, a - R); i <= Math.min(X - 1, a + R); i++) {
      const dx = x - (m[0] + (i + .5) * V), dy = y - (m[1] + (j + .5) * V), dz = z - (m[2] + (k + .5) * V), d = dx * dx + dy * dy + dz * dz, q = (k * Y + j) * X + i; if (d >= D[q] || d > 144) continue
      D[q] = d; const p = q * 4, s = Math.min(1, Math.max(0, (11.5 - Math.sqrt(d)) / 4)); O[p] = 127 + dx * 127 / 12; O[p + 1] = 127 + dy * 127 / 12; O[p + 2] = 127 + dz * 127 / 12; O[p + 3] = 255 * s * s * (3 - 2 * s) } }
  for (const l of linee) for (let i = 0; i + 2 < l.length; i += 3) { const a = [l[i] / 10, l[i + 1] / 10, l[i + 2] / 10]; punto(a[0], a[1], a[2]); if (i + 5 >= l.length) continue; const b = [l[i + 3] / 10, l[i + 4] / 10, l[i + 5] / 10], g = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (g < 9) for (let k = 1, u = Math.ceil(g); k < u; k++) punto(a[0] + (b[0] - a[0]) * k / u, a[1] + (b[1] - a[1]) * k / u, a[2] + (b[2] - a[2]) * k / u) }
  const t = new T.Data3DTexture(O, X, Y, Z); t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return { t, min: new T.Vector3(...m), k: new T.Vector3(1 / (X * V), 1 / (Y * V), 1 / (Z * V)) }
}
/** Segna su ogni vertice di tela e fodera dove si trova a zaino chiuso: le cuciture lo seguono mentre si apre. */
export function segnaRiposo(g: T.Object3D, corpo: T.Matrix4) {
  const inv = corpo.clone().invert(), M = new T.Matrix4(), v = new T.Vector3(); g.traverse(o => { const q = o as T.Mesh; if (!q.isMesh || !CUCITI.test((q.material as T.Material).name) || q.geometry.attributes.riposo) return
    const p = q.geometry.attributes.position, a = new Float32Array(p.count * 3); M.multiplyMatrices(inv, q.matrixWorld); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(M).multiplyScalar(1000).toArray(a, i * 3); q.geometry.setAttribute('riposo', new T.BufferAttribute(a, 3)) })
}
export const CUCITI = /^(shell|shell_base|shell_fold|lining)$/

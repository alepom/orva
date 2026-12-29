import * as T from 'three'
import { cammino, type Terna, type Vano, type Zaino } from './motore'
/** Cinghie di compressione: stesse formule di generatore/interno.py, così seguono qualunque carico. Quote in mm, assi del corpo. */
type P2 = [number, number]
const N = 64, M = N - 7, rad = Math.PI / 180, liscio = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const SEZ = (() => { const w = 25, h = 1.7, r = .6, o: P2[] = [], n: P2[] = []; for (const [cx, cy, a] of [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180], [w / 2 - r, -h / 2 + r, 270]]) for (const t of [0, 45, 90]) { const q = (a + t) * rad; o.push([cx + r * Math.cos(q), cy + r * Math.sin(q)]); n.push([Math.cos(q), Math.sin(q)]) } return { o, n } })()
const K = SEZ.o.length
function meta(h: P2[], s: number) {
  const g = s < 0 ? h : [...h].reverse(); let q: P2[] = []
  for (let i = 0; i + 1 < g.length; i++) { const a = g[i], b = g[i + 1]; if (a[0] * s > 0) q.push(a); if (a[0] * s > 0 && b[0] * s <= 0) { const k = a[0] / (a[0] - b[0]); q.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); break } }
  if (q.length < 2) q = [g[0], [0, g[0][1]]]
  const c = [0]; for (let i = 1; i < q.length; i++) c.push(c[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]))
  let r: P2[] = Array.from({ length: N }, (_, i) => { const d = c[c.length - 1] * i / (N - 1); let j = 1; while (j < c.length - 1 && c[j] < d) j++; const k = (d - c[j - 1]) / (c[j] - c[j - 1] || 1); return [q[j - 1][0] + (q[j][0] - q[j - 1][0]) * k, q[j - 1][1] + (q[j][1] - q[j - 1][1]) * k] })
  for (let g = 0; g < 3; g++) r = r.map((p, i) => i === 0 || i === N - 1 ? p : [(r[i - 1][0] + 2 * p[0] + r[i + 1][0]) / 4, (r[i - 1][1] + 2 * p[1] + r[i + 1][1]) / 4])
  const an: number[] = [], l: number[] = []; for (let i = 1; i < N; i++) { const x = r[i][0] - r[i - 1][0], z = r[i][1] - r[i - 1][1]; an.push(Math.atan2(z, -x * s)); l.push(Math.hypot(x, z)) }
  return { p0: r[0], an, l }
}
class Mezza {
  readonly nastro: T.Mesh; private pos = new Float32Array(M * K * 3); private nor = new Float32Array(M * K * 3); private uv = new Float32Array(M * K * 2); private via: ReturnType<typeof meta>; private vano: Vano; private zc: number
  private y: number; private s: number; private rigidi: { g: T.Object3D; i: number; j: number; q0: T.Matrix4 }[] = []
  constructor(z: Zaino, y: number, s: number, m: T.Material, pezzi: { g: T.Object3D; i: number }[]) {
    this.y = y; this.s = s; this.vano = z.zones.find(q => q.id === 'main')!; this.zc = z.hinge.point[2]; const ge = new T.BufferGeometry(), idx: number[] = []
    for (let i = 0; i < M - 1; i++) for (let j = 0; j < K; j++) { const a = i * K + j, b = i * K + (j + 1) % K, c = b + K, d = a + K; idx.push(a, c, b, a, d, c) }
    ge.setIndex(idx); ge.setAttribute('position', new T.BufferAttribute(this.pos, 3)); ge.setAttribute('normal', new T.BufferAttribute(this.nor, 3)); ge.setAttribute('uv', new T.BufferAttribute(this.uv, 2)); this.nastro = new T.Mesh(ge, m); this.nastro.castShadow = this.nastro.receiveShadow = true; this.nastro.frustumCulled = false
    this.via = meta(cammino(y, [], this.vano), s); const c = this.curva(0); this.rigidi = pezzi.map(({ g, i }) => { const j = Math.min(i, N - 6); g.matrixAutoUpdate = false; return { g, i, j, q0: this.quadro(c, i, j).invert() } })
  }
  carico(b: { min: Terna; max: Terna }[]) { this.via = meta(cammino(this.y, b, this.vano), this.s) }
  private curva(t: number) {
    const { p0, an, l } = this.via, s = this.s, d = t * t * (3 - 2 * t), su = this.zc + 5 - p0[1], fine = (s > 0 ? 203 : 192) * rad, p: P2[] = [p0]; let u = 0
    for (let i = 0; i < N - 1; i++) { u += l[i]; const m = u - l[i] / 2, lib = m < su ? Math.PI / 2 : Math.PI / 2 + (fine - Math.PI / 2) * liscio(su - 2, su + 44, m), a = an[i] * (1 - d) + lib * d, q = p[i]; p.push([q[0] - Math.cos(a) * l[i] * s, q[1] + Math.sin(a) * l[i]]) }
    const tg = p.map((_, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(N - 1, i + 1)], x = b[0] - a[0], z = b[1] - a[1], k = Math.hypot(x, z) || 1; return [x / k, z / k] as P2 }); return { p, tg }
  }
  /** Normale verso l'esterno del carico: ruota la tangente nel piano della cinghia. */
  private n(t: P2): P2 { return this.s > 0 ? [-t[1] * -1, -t[0]] : [t[1] * -1, t[0]] }
  private quadro(c: { p: P2[]; tg: P2[] }, i: number, j: number) { const [x, z] = c.p[i], t = new T.Vector3(c.tg[j][0], 0, c.tg[j][1]), q = this.n(c.tg[j]), n = new T.Vector3(q[0], 0, q[1]), l = new T.Vector3().crossVectors(n, t); return new T.Matrix4().makeBasis(t, l, n).setPosition(x / 1000, this.y / 1000, z / 1000) }
  poni(t: number) {
    const c = this.curva(t), { pos, nor, uv, y } = this; let s = 0, a0 = 0
    for (let i = 0; i < M; i++) {
      if (i) s += Math.hypot(c.p[i][0] - c.p[i - 1][0], c.p[i][1] - c.p[i - 1][1]); const [tx, tz] = c.tg[i], [nx, nz] = this.n(c.tg[i]), ly = tz * nx - tx * nz; a0 = 0
      for (let j = 0; j < K; j++) { const k = i * K + j, [a, b] = SEZ.o[j], [na, nb] = SEZ.n[j]; if (j) a0 += Math.hypot(a - SEZ.o[j - 1][0], b - SEZ.o[j - 1][1]); pos[k * 3] = (c.p[i][0] + nx * b) / 1000; pos[k * 3 + 1] = (y + ly * a) / 1000; pos[k * 3 + 2] = (c.p[i][1] + nz * b) / 1000; nor[k * 3] = nx * nb; nor[k * 3 + 1] = ly * na; nor[k * 3 + 2] = nz * nb; uv[k * 2] = a0; uv[k * 2 + 1] = 1 - s }
    }
    for (const n of ['position', 'normal', 'uv']) this.nastro.geometry.attributes[n].needsUpdate = true
    for (const r of this.rigidi) { r.g.matrix.multiplyMatrices(this.quadro(c, r.i, r.j), r.q0); r.g.matrixWorldNeedsUpdate = true }
  }
}
export class Cinghie {
  private m: Mezza[] = []; private ultimo = -1; private gruppi: T.Object3D[] = []
  constructor(zaino: Zaino, corpo: T.Object3D, trova: (n: string) => T.Object3D | undefined, mat: T.Material) {
    ['compressionLower', 'compressionUpper'].slice(0, zaino.compressionStrapsY.length).forEach((nome, i) => { for (const [s, l] of [[1, 'r'], [-1, 'l']] as const) { const pezzi = [{ g: trova(`${nome}_buckle_${l}`), i: N - 1 }, { g: trova(`${nome}_ring_${l}`), i: 9 }].filter((q): q is { g: T.Object3D; i: number } => { if (!q.g) console.warn('manca', nome, l); return !!q.g }); const z = new Mezza(zaino, zaino.compressionStrapsY[i], s, mat, pezzi); z.nastro.name = `${nome}_web_${l}`; corpo.add(z.nastro); this.m.push(z); this.gruppi.push(z.nastro) } const g = trova(nome); if (g) this.gruppi.push(g) })
  }
  carico(b: { min: Terna; max: Terna }[]) { for (const q of this.m) q.carico(b); const t = this.ultimo; this.ultimo = -1; this.poni(Math.max(0, t)) }
  /** Scostamento della vista esplosa, in metri verso il coperchio. */
  sposta(z: number) { for (const g of this.gruppi) g.position.z = z }
  /** Avanzamento dello sgancio, da 0 (allacciate) a 1 (libere). */
  poni(t: number) { t = Math.min(1, Math.max(0, t)); if (t === this.ultimo) return; this.ultimo = t; for (const q of this.m) q.poni(t) }
}

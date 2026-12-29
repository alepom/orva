import * as T from 'three'
/** Luce della stanza: il panorama reso da Blender, campionato in proporzione alla sua energia. */
export class Stanza {
  private W = 128; private H = 64; private rgb: Float32Array; private cu: Float32Array; private pmf: Float32Array
  constructor(t: T.DataTexture) {
    const { W, H } = this, d = t.image.data as unknown as Float32Array, w = t.image.width, h = t.image.height, k = w / W, c = d.length / (w * h); this.rgb = new Float32Array(W * H * 3); this.pmf = new Float32Array(W * H); this.cu = new Float32Array(W * H + 1)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (Math.floor(y / k) * W + Math.floor(x / k)) * 3, j = (y * w + x) * c; for (let q = 0; q < 3; q++) this.rgb[i + q] += d[j + q] / (k * k) }
    let s = 0; for (let i = 0; i < W * H; i++) { const l = .2126 * this.rgb[i * 3] + .7152 * this.rgb[i * 3 + 1] + .0722 * this.rgb[i * 3 + 2], a = Math.sin((Math.floor(i / W) + .5) / H * Math.PI); this.pmf[i] = (l + .02) * a; s += this.pmf[i] }
    for (let i = 0; i < W * H; i++) { this.pmf[i] /= s; this.cu[i + 1] = this.cu[i] + this.pmf[i] }
  }
  /** Direzione verso la luce e irradianza che porta, per un numero in [0,1) più due di scarto. */
  campione(u: number, a: number, b: number, dir: T.Vector3, col: T.Vector3) {
    const { W, H } = this; let lo = 0, hi = W * H; while (hi - lo > 1) { const m = (lo + hi) >> 1; this.cu[m] <= u ? lo = m : hi = m }
    const x = lo % W, y = Math.floor(lo / W), f = ((x + a) / W - .5) * 2 * Math.PI, t = (y + b) / H * Math.PI, om = (2 * Math.PI / W) * (Math.PI / H) * Math.sin((y + .5) / H * Math.PI) / this.pmf[lo]
    dir.set(Math.cos(f) * Math.sin(t), Math.cos(t), Math.sin(f) * Math.sin(t)); col.set(this.rgb[lo * 3], this.rgb[lo * 3 + 1], this.rgb[lo * 3 + 2]).multiplyScalar(om)
  }
  /** Poche luci fisse equivalenti, per quando la scena si muove. */
  gruppi(k: number) {
    const N = 1024, D = Array.from({ length: N }, (_, i) => { const d = new T.Vector3(), c = new T.Vector3(); this.campione((i + .5) / N, .5, .5, d, c); return { d, c: c.divideScalar(N) } }); let C = Array.from({ length: k }, (_, i) => D[Math.floor((i + .5) / k * N)].d.clone()); let col: T.Vector3[] = []
    for (let g = 0; g < 14; g++) { const s = C.map(() => new T.Vector3()); col = C.map(() => new T.Vector3()); for (const q of D) { let m = 0, v = -2; C.forEach((c, i) => { const p = c.dot(q.d); if (p > v) { v = p; m = i } }); s[m].addScaledVector(q.d, q.c.y); col[m].add(q.c) } C = s.map((x, i) => x.lengthSq() ? x.normalize() : C[i]) }
    return C.map((d, i) => ({ d, c: col[i] }))
  }
}

import { cammino, type Motore, type Posa, type Terna, type Vano, type Zaino } from './motore.ts'
/** Dove può passare chi guarda: solo numeri, nessuna scena. Quote del kit in mm, riferite al corpo, con il coperchio socchiuso di `angolo` radianti. */
export interface Sosta { p: Terna; verso: Terna; via: Terna[]; vista: number; /** cosa mettere a fuoco, se non ciò che sta al centro */ fuoco?: Terna }
interface Scatola { min: Terna; max: Terna; lid: boolean; uid: string; /** copre la vista anche se non è un oggetto */ opaco?: boolean }
const PASSO = 10
/** Spazio che serve attorno alla camera, in mm. */
export const RAGGIO = 15
/** Davanti alla bocca socchiusa, sul fianco destro: con il pannello che si ribalta in basso, più in alto, dove si allarga. */
export const soglia = (z: Zaino): Terna => z.hinge.axis[0] ? [z.body.max[0] + 90, z.body.max[1] - 110, z.hinge.point[2] + 92] : [z.body.max[0] + 90, z.body.max[1] / 2, z.hinge.point[2] + 80]
/** Fin dove arriva la stoffa delle custodie: si vede solo ciò che sporge. */
const ORLO: Record<string, number> = { notebook: 334, tablet: 260 }
/** Verso del sole visto dallo zaino, quando la bocca lo guarda. */
const SOLE: Terna = [.889, .248, .386]
const meno = (a: Terna, b: Terna): Terna => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], lungo = (a: Terna) => Math.hypot(...a), dist = (a: Terna, b: Terna) => lungo(meno(a, b)), fra = (a: Terna, b: Terna, k: number): Terna => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
const scatola = (p: Terna, a: Terna, b: Terna) => { let f = 0, d = -Infinity; for (let i = 0; i < 3; i++) { const q = Math.max(a[i] - p[i], p[i] - b[i]); d = Math.max(d, q); if (q > 0) f += q * q } return f > 0 ? Math.sqrt(f) : d }
/** Distanza in pianta da un rettangolo smussato centrato nello zaino. */
const pianta = (x: number, y: number, mx: number, y0: number, y1: number, r: number) => { const a = Math.abs(x) - mx + r, b = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r }
/** Parete dello zaino: un anello alto da z0 a z1, attorno a ciò che i vani del corpo occupano. */
interface Forma { W: number; H: number; mx: number; y0: number; y1: number; diag: number }
const anello = (f: Forma, p: Terna, z0: number, z1: number) => { const a = Math.max(-Math.max(pianta(p[0], p[1], f.mx, f.y0, f.y1, 46), (Math.abs(p[0]) + p[1] - f.diag) / 1.4142), pianta(p[0], p[1], f.W + 4, -4, f.H + 4, 60)), b = Math.max(z0 - p[2], p[2] - z1); return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) }

export class Passaggi {
  private s: Scatola[] = []; private c: number; private n: number; private d: Float32Array; private arriva: Uint8Array; private inizio: number; private f: Forma; private zc: number; private D: number; private sotto: number; private asse: 0 | 1; private perno: [number, number]; private DA: Terna; private N: Terna; private TOT: number; private main: Vano
  /** Vero se si riesce a scendere sotto il filo della zip. */
  readonly praticabile: boolean
  private m: Motore; private pose: Posa[]
  constructor(m: Motore, pose: Posa[], angolo: number) {
    this.m = m; this.pose = pose; const z = m.zaino, [W, H, D] = z.body.max, main = this.main = m.vano('main'), b0 = m.ha('base') ? m.vano('base') : main; this.asse = z.hinge.axis[0] ? 1 : 0; this.perno = [z.hinge.point[this.asse], z.hinge.point[2]]; this.zc = z.hinge.point[2]; this.D = D; this.sotto = main.min[2] - 6
    this.f = { W, H, mx: main.max[0], y0: b0.min[1] - 3, y1: main.max[1] + 3, diag: (main.upperLimitAbsXPlusY ?? 9999) + 16 }; this.DA = [20 - W, 20, main.min[2] + 4]; this.N = [Math.ceil((2 * W + 140) / PASSO), Math.ceil((H - 40) / PASSO) + 1, 29]; const TOT = this.TOT = this.N[0] * this.N[1] * this.N[2]; this.d = new Float32Array(TOT); this.arriva = new Uint8Array(TOT)
    if (m.ha('base')) this.s.push({ min: [-W, b0.max[1] - 2, this.sotto], max: [W, main.min[1] + 2, main.max[2]], lid: false, uid: '', opaco: true })   // il tramezzo
    this.c = Math.cos(angolo); this.n = Math.sin(angolo)
    for (const p of pose) { const v = m.vano(p.zone); if (v.external) continue; const b = m.scatola(p); if (v.id === 'top') this.s.push({ min: v.min, max: v.max, lid: true, uid: '' }); this.s.push({ min: b.min, max: b.max, lid: v.frame === 'lid', uid: p.uid }) }
    const sotto = pose.filter(p => p.zone === 'main').map(p => m.scatola(p)); for (const y of m.zaino.compressionStrapsY) { const h = cammino(y, sotto, main); for (let i = 1; i < h.length; i++) { const [a, b] = [h[i - 1], h[i]], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12)); for (let j = 0; j < k; j++) { const x0 = a[0] + (b[0] - a[0]) * j / k, x1 = a[0] + (b[0] - a[0]) * (j + 1) / k, z0 = a[1] + (b[1] - a[1]) * j / k, z1 = a[1] + (b[1] - a[1]) * (j + 1) / k, f = Math.min(Math.abs(x0), Math.abs(x1)) < 48 ? 9 : 2; this.s.push({ min: [Math.min(x0, x1), y - 15, Math.min(z0, z1) - 3], max: [Math.max(x0, x1), y + 15, Math.max(z0, z1) + f], lid: false, uid: '' }) } } }
    for (let i = 0; i < TOT; i++) this.d[i] = this.distanza(this.punto(i))
    this.inizio = this.cella(soglia(z)); const coda = [this.inizio]; this.arriva[this.inizio] = 1
    for (let t = 0; t < coda.length; t++) for (const j of this.vicini(coda[t])) if (!this.arriva[j]) { this.arriva[j] = 1; coda.push(j) }
    this.praticabile = coda.some(i => { const p = this.punto(i); return p[2] <= this.zc - 2 && Math.abs(p[0]) <= W - 32 && p[1] >= main.min[1] })
  }
  /** Dal corpo al coperchio chiuso, e ritorno. */
  alCoperchio(p: Terna): Terna { const k = this.asse, [a, b] = this.perno, u = p[k] - a, z = p[2] - b, q: Terna = [p[0], p[1], b - this.n * u + this.c * z]; q[k] = a + this.c * u + this.n * z; return q }
  dalCoperchio(p: Terna): Terna { const k = this.asse, [a, b] = this.perno, u = p[k] - a, z = p[2] - b, q: Terna = [p[0], p[1], b + this.n * u + this.c * z]; q[k] = a + this.c * u - this.n * z; return q }
  /** Spazio libero attorno a un punto, in mm; negativo dentro qualcosa. */
  distanza(p: Terna) {
    const l = this.alCoperchio(p), { f, zc, D } = this, X = f.W + 4, Y = f.H + 4; let d = Math.min(anello(f, p, 0, zc + 4), scatola(p, [-X, -4, 0], [X, Y, this.sotto]), anello(f, l, zc - 3, D + 4), scatola(l, [-X, -4, this.main.max[2] - 19], [X, Y, D + 14]))
    for (const b of this.s) { const q = scatola(b.lid ? l : p, b.min, b.max); if (q < d) d = q } return d
  }
  private punto(i: number): Terna { const { DA, N } = this; return [DA[0] + (i % N[0]) * PASSO, DA[1] + (Math.floor(i / N[0]) % N[1]) * PASSO, DA[2] + Math.floor(i / (N[0] * N[1])) * PASSO] }
  private cella(p: Terna) { const { DA, N } = this, k = p.map((v, i) => Math.min(N[i] - 1, Math.max(0, Math.round((v - DA[i]) / PASSO)))); return k[0] + N[0] * (k[1] + N[1] * k[2]) }
  private vicini(i: number) { const { N } = this, x = i % N[0], y = Math.floor(i / N[0]) % N[1], z = Math.floor(i / (N[0] * N[1])), o: number[] = []; for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const u = x + a, v = y + b, w = z + c; if (!(a || b || c) || u < 0 || v < 0 || w < 0 || u >= N[0] || v >= N[1] || w >= N[2]) continue; const j = u + N[0] * (v + N[1] * w); if (this.d[j] >= RAGGIO) o.push(j) } return o }
  /** Si può andare diritti da a a b tenendo libero lo spazio richiesto? */
  diritto(a: Terna, b: Terna, r = RAGGIO) { const k = Math.ceil(dist(a, b) / 4); for (let i = 0; i <= k; i++) if (this.distanza(fra(a, b, k ? i / k : 0)) < r) return false; return true }
  /** Percorso libero fra due punti raggiungibili, già accorciato; null se non c'è. */
  percorso(da: Terna, a: Terna): Terna[] | null {
    if (this.diritto(da, a)) return [da, a]
    const { TOT } = this, s = this.cella(da), e = this.cella(a), g = new Float32Array(TOT).fill(Infinity), padre = new Int32Array(TOT).fill(-1), pe = this.punto(e), h: [number, number][] = [], metti = (c: number, i: number) => { let k = h.push([c, i]) - 1; while (k && h[(k - 1) >> 1][0] > h[k][0]) { const q = (k - 1) >> 1; [h[q], h[k]] = [h[k], h[q]]; k = q } }, prendi = () => { const t = h[0], u = h.pop()!; if (h.length) { h[0] = u; let k = 0; for (;;) { let q = 2 * k + 1; if (q >= h.length) break; if (q + 1 < h.length && h[q + 1][0] < h[q][0]) q++; if (h[q][0] >= h[k][0]) break; [h[q], h[k]] = [h[k], h[q]]; k = q } } return t }
    g[s] = 0; metti(0, s); while (h.length) { const [, i] = prendi(); if (i === e) break; const p = this.punto(i); for (const j of this.vicini(i)) { const q = this.punto(j), c = g[i] + dist(p, q) * (1 + Math.max(0, 32 - this.d[j]) / 24); if (c < g[j]) { g[j] = c; padre[j] = i; metti(c + dist(q, pe), j) } } }
    if (padre[e] < 0 && e !== s) return null; const v: Terna[] = [a]; for (let i = padre[e]; i >= 0 && i !== s; i = padre[i]) v.unshift(this.punto(i)); v.unshift(da)
    const o = [v[0]]; for (let i = 0; i < v.length - 1;) { let j = v.length - 1; while (j > i + 1 && !this.diritto(v[i], v[j], RAGGIO + 3)) j--; o.push(v[j]); i = j } return o
  }
  /** Quanta parte di un oggetto si vede da p, e il centro di ciò che si vede. */
  private vede(p: Terna, b: Scatola, orlo: number) {
    const giu = Math.max(b.min[1], orlo)
    const l = b.lid ? this.alCoperchio(p) : p; let n = 0, tot = 0; const c: Terna = [0, 0, 0]
    for (const u of [.08, .5, .92]) for (const v of [.08, .5, .92]) for (const w of [.08, .92]) {
      const q: Terna = [b.min[0] + (b.max[0] - b.min[0]) * u, giu + (b.max[1] - giu) * v, b.min[2] + (b.max[2] - b.min[2]) * w]; tot++
      let ok = true; const k = Math.ceil(dist(l, q) / 5); for (let i = 1; i < k - 1 && ok; i++) { const x = fra(l, q, i / k), y = b.lid ? this.dalCoperchio(x) : x, z = b.lid ? x : this.alCoperchio(x); if (anello(this.f, y, 0, this.zc + 4) < 0 || anello(this.f, z, this.zc - 3, this.D + 4) < 0) ok = false; else for (const a of this.s) if (a !== b && (a.uid || a.opaco) && scatola(a.lid ? z : y, a.min, a.max) < 0) { ok = false; break } }
      if (ok) { n++; for (let i = 0; i < 3; i++) c[i] += q[i] } }
    if (!n) return { v: 0, c }; const m = c.map(x => x / n) as Terna; return { v: n / tot, c: b.lid ? this.dalCoperchio(m) : m }
  }
  private raccogli(costo: (p: Terna, d: number) => number, da: Terna, verso: (p: Terna) => { verso: Terna; v: number; c: number } | null): Sosta | null {
    const l: { p: Terna; c: number }[] = []; for (let i = 0; i < this.TOT; i++) { if (!this.arriva[i]) continue; const p = this.punto(i); if (p[0] > this.f.W - 32 || this.alCoperchio(p)[0] > this.f.W - 20) continue; const c = costo(p, this.d[i]); if (c < 9) l.push({ p, c }) }
    l.sort((a, b) => a.c - b.c); let meglio: { p: Terna; c: number; q: { verso: Terna; v: number } } | null = null
    for (const { p, c } of l.slice(0, 260)) { if (meglio && c >= meglio.c) break; const q = verso(p); if (q && (!meglio || c + q.c < meglio.c)) meglio = { p, c: c + q.c, q } }
    if (!meglio) return null; const via = this.percorso(da, meglio.p); return via && { p: meglio.p, verso: meglio.q.verso, via, vista: meglio.q.v }
  }
  /** Punto da cui un oggetto si vede bene e da vicino; null se da dentro non si vede. */
  verso(uid: string, da: Terna): Sosta | null {
    const b = this.s.find(q => q.uid === uid), p0 = this.pose.find(p => p.uid === uid); const orlo = p0 ? ORLO[p0.zone] ?? -1 : -1; if (!b || !p0 || p0.zone === 'top' || !this.praticabile || b.max[1] < orlo + 12) return null
    const s = meno(b.max, b.min), r = Math.min(105, lungo(s) / 2), buona = Math.max(85, r * 2.15), c0 = fra(b.min, b.max, .5); if (p0.zone === 'notebook' || p0.zone === 'tablet') c0[1] = (orlo + b.max[1]) / 2; const piatto = p0.zone === 'notebook' || p0.zone === 'tablet', c = b.lid ? this.dalCoperchio(c0) : c0, alto = b.lid ? c[2] : b.max[2]
    return this.raccogli((p, d) => { const l = piatto ? dist(p, c) : Math.max(1, scatola(b.lid ? this.alCoperchio(p) : p, b.min, b.max) + r * .8), v = meno(c, p), n = Math.max(1, lungo(v)), luce = (v[0] * SOLE[0] + v[1] * SOLE[1] + v[2] * SOLE[2]) / n
        return 1.3 * Math.abs(Math.log(l / (piatto ? 165 : buona))) + .7 * Math.max(0, p[2] - alto - (piatto ? 95 : 30)) / 60 + .8 * Math.abs(luce + .35) + (piatto ? .8 * Math.abs(-v[2] / n - .5) : 0) + .5 * Math.max(0, 24 - d) / 10 }, da,
      p => { const q = this.vede(p, b, orlo); return q.v < (piatto ? .16 : .55) ? null : { verso: fra(q.c, c, .35), v: q.v, c: 1.5 * (1 - q.v) } })
  }
  /** Tutto l'interno, da un capo all'altro. */
  panoramica(da: Terna) { return this.praticabile ? this.raccogli((p, d) => Math.abs(p[1] - this.f.H + 55) / 60 + Math.abs(p[0] - 62) / 90 + Math.abs(p[2] - this.zc - 8) / 45 + Math.max(0, 26 - d) / 12, da, p => ({ verso: [p[0] * .1 - 30, this.main.min[1] + 152, this.main.min[2] + 34], v: 1, c: 0 })) : null }
  /** Sotto i denti della zip, in controluce verso la finestra. */
  apertura(da: Terna) { const s = this.praticabile ? this.raccogli((p, d) => Math.abs(p[2] - this.zc + 14) / 20 + Math.abs(p[0] - this.f.W + 58) / 20 + Math.abs(p[1] - (this.asse ? this.f.H - 120 : this.f.H / 2 + 10)) / (this.asse ? 60 : 260) + Math.max(0, 22 - d) / 10, da, p => ({ verso: [p[0] + 79, p[1] + 52, p[2] + 28], v: 1, c: 0 })) : null; if (s) s.fuoco = [this.f.W - 10, s.p[1] + 34, this.zc + 2]; return s }
}

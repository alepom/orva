import * as T from 'three'
import type { Terna, Vano } from './motore'
/** Da dove passano gli oggetti: zip che si aprono, custodie che si sollevano, e il percorso per entrare e uscire. Quote del kit, in mm. */
export type Varco = 'top' | 'organizer' | 'notebook' | 'tablet'
export const VARCHI: Varco[] = ['top', 'organizer', 'notebook', 'tablet']
export const eVarco = (z: string): z is Varco => (VARCHI as string[]).includes(z)
/** Pendenza della custodia sollevata: ALZA in generatore/interno.py. */
const ALZA = .286, SOLLEVO = 112
/** Bocca di ogni vano da cui si sfila: quota Y (per la rete, sopra il bordo del vano), quanto si alza il lembo, verso in cui si alza. */
const BOCCHE: Record<string, { y: number; h: number; s: 1 | -1 }> = { notebook: { y: 332, h: ALZA * 310, s: 1 }, tablet: { y: 258, h: ALZA * 236, s: 1 }, organizer: { y: 16, h: 44, s: -1 } }
const liscio = T.MathUtils.smoothstep
/** Secondi per attraversare il varco. */
export const durata = (z: string) => z === 'top' ? .8 : z in BOCCHE ? .85 : .5
/**
 * Spostamento rigido, in metri, di un oggetto che occupa la scatola min–max. k = 0 al suo posto, k = 1 fuori dallo zaino.
 * Da custodie e rete l'oggetto scorre sul fondo e si inclina sopra il lembo alzato; `custodia` è quanto sono sollevate le due custodie.
 */
export function percorso({ id: zona, max: cima }: Vano, min: Terna, max: Terna, k: number, custodia: number): T.Matrix4 {
  const m = new T.Matrix4(), su = (x: number, y: number, z: number) => m.setPosition(x / 1000, y / 1000, z / 1000), b = BOCCHE[zona]
  if (b) {
    const bocca = zona === 'organizer' ? cima[1] + b.y : b.y, y0 = min[1], y = y0 + k * (bocca + 25 - y0), quanto = b.s > 0 ? custodia : liscio(k, 0, .2), a = Math.min(Math.atan2(b.h * quanto, Math.max(1, bocca - y)), .66) * b.s
    return perno(m, y0, b.s > 0 ? min[2] : max[2], a, 0, y - y0, b.s * 70 * liscio(k, .6, 1))
  }
  if (zona === 'top') return perno(m, min[1], (min[2] + max[2]) / 2, -.85 * liscio(k, 0, .45), 0, 4 * liscio(k, 0, .2), -290 * k)
  if (zona === 'main') return su(0, 0, 250 * k + SOLLEVO * custodia)   // ciò che sta sopra le custodie si alza con loro
  if (zona === 'base') return su(0, 0, 260 * k)
  return su(0, 290 * k, 0)
}
/** Rotazione attorno all'asse X passante per (y, z), poi traslazione. */
function perno(m: T.Matrix4, y: number, z: number, a: number, dx: number, dy: number, dz: number) {
  const c = Math.cos(a), s = Math.sin(a); return m.set(1, 0, 0, dx / 1000, 0, c, -s, (y - c * y + s * z + dy) / 1000, 0, s, c, (z - s * y - c * z + dz) / 1000, 0, 0, 0, 1)
}
/** Tutte le parti di stoffa che cambiano forma: zip della tasca alta e della rete, custodie. */
export class Aperture {
  readonly w: Record<Varco, number> = { top: 0, organizer: 0, notebook: 0, tablet: 0 }
  private parti: { m: T.Mesh; z: Varco }[] = []
  constructor(radice: T.Object3D, vani: Vano[]) {
    radice.traverse(o => { const m = o as T.Mesh; if (!m.isMesh || !m.morphTargetInfluences) return; const k = `${o.name} ${o.parent?.name ?? ''}`, z: Varco | null = /\btop_/.test(k) ? 'top' : /organizer/.test(k) ? 'organizer' : /sleeve\w*_notebook/.test(k) ? 'notebook' : /sleeve\w*_tablet/.test(k) ? 'tablet' : null; if (z) this.parti.push({ m, z }) })
    for (const z of VARCHI) if (vani.some(v => v.id === z) && !this.parti.some(p => p.z === z)) throw new Error(`varco senza parti: ${z}`)
  }
  /** Il tablet sta davanti al computer: se si alza la custodia dietro, si alza anche la sua. */
  custodia(z: string) { return liscio(z === 'notebook' ? this.w.notebook : Math.max(this.w.notebook, this.w.tablet), 0, 1) }
  pronto(z: string) { return !eVarco(z) || this.w[z] > .92 }
  /** Avvicina ogni varco allo stato richiesto; vero finché qualcosa si muove. */
  passo(chiesti: Set<string>, dt: number) { let vivo = false; for (const z of VARCHI) { const a = chiesti.has(z) ? 1 : 0; if (this.w[z] === a) continue; const d = dt / .42; this.w[z] = a ? Math.min(1, this.w[z] + d) : Math.max(0, this.w[z] - d); vivo = true } return vivo }
  /** `piena`: quanto la tasca alta è gonfia. */
  forma(piena: number) {
    for (const { m, z } of this.parti) {
      const d = m.morphTargetDictionary!, f = m.morphTargetInfluences!, w = liscio(this.w[z], 0, 1)
      if ('piena' in d) f[d.piena] = piena; if ('alza' in d) f[d.alza] = this.custodia(z)
      for (let i = 1; i <= 4; i++) if (`apre${i}` in d) f[d[`apre${i}`]] = Math.max(0, 1 - Math.abs(w * 4 - i))
    }
  }
}

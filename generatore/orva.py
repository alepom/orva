"""ORVA 20, 28 e 35, generatore ripetibile per Blender. Quote in mm: X destra, Y alto, Z frontale; in Blender (X, -Z, Y)/1000.
blender -b --factory-startup --python generatore/orva.py -- [--viste r01,fronte,fianco,dorso] [--modello 20|28|35] [--uscita cartella] [--campioni 64]"""
import bpy, json, math, os, re, shutil, sys, time, zlib
import zlib
import numpy as np, builtins, functools
from pathlib import Path
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True; import interno, oggetti
ANIM = {'cursori': []}

print = functools.partial(builtins.print, flush=True)
APP = Path(__file__).resolve().parents[1]
arg = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
def opz(n, d): return arg[arg.index('--'+n)+1] if '--'+n in arg else d
MOD = opz('modello', '28'); D = json.loads((APP/f'dati/orva{MOD}.json').read_text(encoding='utf-8')); FORMA = D['shape']; Z_ = {z['id']: z for z in D['zones']}
MT = json.loads((APP/'dati/materiali.json').read_text(encoding='utf-8'))
W, H, P = D['body']['max'][0]-4.0, float(D['body']['max'][1]), float(D['body']['max'][2])            # la tasca laterale vuota aggiunge 4 mm e porta il corpo alla quota dei dati
SX, SY = W/156.0, H/480.0                 # dettagli disegnati sul 28 e riportati sulle proporzioni di ogni modello
BASSO = D['hinge']['axis'][0] == 1       # il pannello si ribalta verso il basso invece che sul fianco
ZC = D['hinge']['point'][2]              # piano della zip e della piega
Y_BASE = float(FORMA['baseSeamY'])                            # cucitura del fondo rinforzato
rng = np.random.default_rng(28)
liscio = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
norma = lambda v: v/np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

# ---------------------------------------------------------------- base
def svuota():
    for c in (bpy.data.objects, bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for x in list(c): c.remove(x)
def gruppo(nome, padre=None, pos=(0, 0, 0)):
    o = bpy.data.objects.new(nome, None); o.empty_display_size = .02; bpy.context.scene.collection.objects.link(o)
    o.location = (pos[0]/1000, -pos[2]/1000, pos[1]/1000); o.parent = padre; return o
SCENARI = 'scenari' if MOD == '28' else f'scenari{MOD}'
def oggetto(nome, v, f, mats, padre, uv=None, fm=None, suddividi=0, spigolo=None, uv2=None, dal=None):
    """v in mm nel riferimento del corpo chiuso; il padre può avere un'origine propria (cerniera)."""
    v = np.asarray(v, float); o0 = np.zeros(3); q = padre
    while q is not None: o0 += np.array([q.location.x, q.location.z, -q.location.y])*1000; q = q.parent
    w = v-o0; m = bpy.data.meshes.new(nome); m.from_pydata(np.c_[w[:, 0], -w[:, 2], w[:, 1]]/1000, [], [tuple(int(i) for i in t) for t in f])
    for x in (mats if isinstance(mats, (list, tuple)) else [mats]): m.materials.append(x)
    if fm is not None: m.polygons.foreach_set('material_index', np.asarray(fm, np.int32))
    m.polygons.foreach_set('use_smooth', np.ones(len(m.polygons), bool))
    if uv is not None:
        l = m.uv_layers.new(name='mm'); idx = np.empty(len(m.loops), np.int32); m.loops.foreach_get('vertex_index', idx)
        k = np.array([len(t) for t in f]); w = np.asarray(uv, np.float32)[idx]; di = np.repeat(np.arange(len(f)), k); q = np.r_[0, np.cumsum(k)[:-1]]; piatte = np.repeat(np.arange(len(f)) >= dal, k) if uv2 is not None else np.zeros(len(idx), bool)
        for a in (0, 1):   # l'ultima colonna di una superficie chiusa riparte da zero: la si porta avanti di un giro
            tot = float(np.ptp(np.asarray(uv)[:, a])); lo, hi = np.minimum.reduceat(w[:, a], q), np.maximum.reduceat(w[:, a], q); passo = np.median(np.diff(np.unique(np.asarray(uv)[:, a].round(3)))) if tot > 0 else 0
            gira = ((hi-lo) > .6*tot) & (k == 4) & (tot > 2); av = gira[di] & ~piatte & (w[:, a] < ((lo+hi)/2)[di]); w[av, a] += tot+passo
        if uv2 is not None: w = np.where(piatte[:, None], np.asarray(uv2, np.float32)[idx], w)
        l.data.foreach_set('uv', w.astype(np.float32).ravel())
    m.validate(); m.update(); o = bpy.data.objects.new(nome, m); bpy.context.scene.collection.objects.link(o); o.parent = padre
    if spigolo: b = o.modifiers.new('smusso', 'BEVEL'); b.width = spigolo/1000; b.segments = 3; b.limit_method = 'ANGLE'
    if suddividi: s = o.modifiers.new('suddivisione', 'SUBSURF'); s.levels = s.render_levels = suddividi
    return o
def griglia(nr, nc, chiusa=True):
    c = np.arange(nc if chiusa else nc-1); r = np.arange(nr-1)[:, None]; d = (c+1) % nc
    return np.stack([r*nc+c, r*nc+d, (r+1)*nc+d, (r+1)*nc+c], -1).reshape(-1, 4)

# ---------------------------------------------------------------- materiali
def lin(h): return [((int(h[i:i+2], 16)/255+.055)/1.055)**2.4 if int(h[i:i+2], 16) > 10 else int(h[i:i+2], 16)/255/12.92 for i in (1, 3, 5)]
REGISTRO = {}                             # parametri dei materiali per l'app
TRAME = json.loads((APP/'texture/trame.json').read_text()); RUG = dict(nylon=.82, fodera=.89, cinghia=.68, rete=.83, pelle=.58, grana=.6, spazzolato=.6, pagine=.9, intonaco=.9, rovere=.56, maglia=.93)   # media di ogni mappa di rugosità
def immagine(nome, tipo, dati=True):
    f = f'{nome}_{tipo}.png'; i = bpy.data.images.get(f) or bpy.data.images.load(str(APP/'texture'/f)); i.colorspace_settings.name = 'Non-Color' if dati else 'sRGB'; return i
def materiale(nome, colore, rug, met=0., trama=None, scala=1., forza=1., tono=1., lanugine=0., tinge=True, pieghe=0., **altri):
    """Colore uniforme moltiplicato per una trama di app/texture; gli stessi tre file valgono per l'app."""
    m = bpy.data.materials.new(nome); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']
    c = [x*tono for x in (lin(colore) if isinstance(colore, str) else colore)]; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = rug; b.inputs['Metallic'].default_value = met
    if lanugine: b.inputs['Sheen Weight'].default_value = lanugine; b.inputs['Sheen Roughness'].default_value = .45; b.inputs['Sheen Tint'].default_value = (*[min(1, x*2.2+.12) for x in c], 1)
    for k, v in altri.items(): b.inputs[k.replace('_', ' ')].default_value = v
    m.diffuse_color = (*c, 1); REGISTRO[nome] = dict(colore=[round(x, 5) for x in c], rug=rug, met=met, trama=trama, scala=scala, forza=forza, sheen=lanugine, pieghe=pieghe, tinge=tinge, **{k: (round(v, 4) if isinstance(v, float) else v) for k, v in altri.items()})
    if trama:
        q = TRAME[trama]; uv = n.new('ShaderNodeUVMap'); uv.uv_map = 'mm'; p = n.new('ShaderNodeMapping'); p.inputs['Scale'].default_value = (scala/q['lato'],)*2+(1,); l.new(uv.outputs[0], p.inputs[0])
        def img(tipo, dati=True): t = n.new('ShaderNodeTexImage'); t.image = immagine(trama, tipo, dati); l.new(p.outputs[0], t.inputs[0]); return t.outputs[0]
        def mate(op, a, k): x = n.new('ShaderNodeMath'); x.operation = op; l.new(a, x.inputs[0]); x.inputs[1].default_value = k; return x.outputs[0]
        if tinge: x = n.new('ShaderNodeMix'); x.data_type = 'RGBA'; x.blend_type = 'MULTIPLY'; x.clamp_result = False; x.inputs[0].default_value = 1; x.inputs[6].default_value = (*[v/q['media'] for v in c], 1); l.new(img('colore'), x.inputs[7]); l.new(x.outputs[2], b.inputs['Base Color'])
        else: l.new(img('colore', False), b.inputs['Base Color'])
        l.new(mate('MULTIPLY', img('rugosita'), rug/RUG[trama]), b.inputs['Roughness']); k = n.new('ShaderNodeNormalMap'); k.uv_map = 'mm'; k.inputs['Strength'].default_value = forza; l.new(img('normale'), k.inputs['Color']); l.new(k.outputs[0], b.inputs['Normal'])
        if pieghe:   # pieghe morbide sovrapposte, ampiezza in mm
            w = n.new('ShaderNodeMapping'); w.inputs['Scale'].default_value = (1/TRAME['grinze']['lato'],)*2+(1,); w.inputs['Location'].default_value = (.37, .21, 0); l.new(uv.outputs[0], w.inputs[0]); h = n.new('ShaderNodeTexImage'); h.image = immagine('grinze', 'altezza'); l.new(w.outputs[0], h.inputs[0]); z = n.new('ShaderNodeBump'); z.inputs['Strength'].default_value = 1; z.inputs['Distance'].default_value = pieghe/1000; l.new(h.outputs[0], z.inputs['Height']); l.new(k.outputs[0], z.inputs['Normal']); l.new(z.outputs[0], b.inputs['Normal'])
    return m
def materiali(tinta='salvia'):
    q = {m['id']: m for m in MT['materials']}; c = MT['sRGB']; g = lambda i, col=None, **k: materiale(i, c[col or q[i]['swatch']], q[i]['roughness'], q[i]['metalness'], **k)
    return dict(guscio=g('shell', tinta, trama='nylon', lanugine=.04, pieghe=2.2, tono=.50), fondo=materiale('shell_base', c[tinta], .74, trama='nylon', tono=.37, lanugine=.03, pieghe=1.2), filo=materiale('thread', c[tinta], .62, tono=.95, lanugine=.05),
        fodera=g('lining', trama='fodera', lanugine=.04, pieghe=6.0, tono=.60), zip=g('zip', trama='grana', forza=.6), piega=materiale('shell_fold', c[tinta], .79, trama='nylon', tono=.50, lanugine=.04), denti=materiale('teeth', (.016, .017, .016), .36, .25), nastro=materiale('tape', c['zip'], .82, trama='cinghia', scala=2.6), rame=g('tips', trama='spazzolato', scala=2, forza=.7), rete=g('mesh', trama='rete', lanugine=.05), fibbia=g('buckle', trama='grana'), cinghia=materiale('webbing', c['zip'], .72, trama='cinghia', lanugine=.05), simbolo=materiale('emblem', c['inchiostro'], .8, tono=.3, Specular_IOR_Level=.15))

# ---------------------------------------------------------------- profilo frontale
RB, YS, ES = 32.0, float(FORMA['domeStartY']), FORMA['domeExponent']            # raggio in basso; quota ed esponente della cupola
def profilo():
    """Superellisse in alto, adattata al contorno misurato."""
    a = lambda cx, cy, r, i, f: [(cx+r*math.cos(t), cy+r*math.sin(t)) for t in np.linspace(math.radians(i), math.radians(f), 40)]
    t = np.linspace(0, math.pi/2, 160); alto = [(W*math.cos(q)**(2/ES), YS+(H-YS)*math.sin(q)**(2/ES)) for q in t[1:-1]]+[(0., H)]
    d = [(x, 0.) for x in np.linspace(0, W-RB, 30, False)]+a(W-RB, RB, RB, -90, 0)+[(W, y) for y in np.linspace(RB, YS, 60)[1:]]+alto
    p = np.array(d+[(-x, y) for x, y in d[-2:0:-1]]); x, y = p.T.copy(); return np.c_[x*(1-.006*liscio(60, 0, y)), y]
def ricampiona(p, n, chiusa=True):
    q = np.vstack([p, p[:1]]) if chiusa else np.asarray(p, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n, endpoint=not chiusa); return np.stack([np.interp(t, s, q[:, k]) for k in range(q.shape[1])], 1), t
NC = 840   # niente suddivisione sui gusci: la faccia centrale con centinaia di lati la bloccherebbe
PR, SR = ricampiona(profilo(), NC)
_t = np.roll(PR, -1, 0)-np.roll(PR, 1, 0); NR = norma(np.c_[_t[:, 1], -_t[:, 0]])
for _ in range(3): NR = norma(NR+np.roll(NR, 1, 0)+np.roll(NR, -1, 0))
C0 = np.array([0., 232.*SY])
# il coperchio è più stretto del corpo: la zip corre su un gradino visibile da davanti
CIMA = liscio(120*SX, 40*SX, np.abs(PR[:, 0]))*(PR[:, 1] > YS)
RAS0 = 2.6+8.5*CIMA-.9*np.clip(-NR[:, 1], 0, 1); RAS1 = 4.6+11.6*CIMA-2.4*np.clip(-NR[:, 1], 0, 1)
ZR = 4.0                                  # mezza larghezza del gradino
NZ = norma(np.c_[NR*2*ZR, RAS0]); LZ = norma(np.c_[-NR*RAS0[:, None], np.full(NC, 2*ZR)]); PZ = np.c_[PR-NR*(RAS0/2)[:, None], np.full(NC, ZC)]
def fronte_z(y): return P-3.8-13.5*liscio(225*SY, 450*SY, y)
SPALLA = liscio(W+H-114, W+H-78, np.abs(PR[:, 0])+PR[:, 1])*(PR[:, 1] > YS)

ZA, ZB = np.array(D['frontZip']['start'][:2], float), np.array(D['frontZip']['end'][:2], float)
def dist_diag(x, y):
    d = ZB-ZA; L = np.linalg.norm(d); d = d/L; t = (x-ZA[0])*d[0]+(y-ZA[1])*d[1]; return (x-ZA[0])*-d[1]+(y-ZA[1])*d[0], t, L
PIEGHE = [(-138, 48, 62, 85, 4.5, 2.6), (-128, 47, 48, 70, 4, 1.8), (-146, 66, 38, 90, 6, 1.7), (138, 48, 122, 85, 4.5, 2.6), (126, 47, 136, 75, 4, 1.8), (146, 68, 146, 95, 6, 1.6),
    (-147, 112, 32, 110, 8, 1.5), (147, 124, 152, 110, 8, 1.5), (146, 186, 200, 100, 8, 1.4), (146, 268, 214, 95, 6, 1.7), (-146, 226, 34, 120, 8, 2.0), (-147, 268, 28, 130, 9, 2.2), (-147, 318, 22, 110, 9, 2.0), (-140, 372, -14, 95, 8, 2.1), (-118, 420, -38, 80, 6, 2.2),
    (147, 328, 164, 120, 9, 2.1), (143, 372, 190, 110, 8, 2.2), (124, 416, 214, 85, 6, 2.4), (-62, 455, -78, 60, 5, 1.6), (-20, 460, -96, 50, 5, 1.2), (34, 460, -84, 55, 5, 1.4), (76, 450, -112, 62, 5, 1.7)]
PIEGHE = [(x*SX, y*SY, *r) for x, y, *r in PIEGHE if 'door' not in FORMA or y*SY > Y_BASE+20]     # attorno allo sportello il tessuto resta teso
def pieghe(v, fronte):
    """Tensione del tessuto: pieghe a ventaglio dagli attacchi, ondulazione larga dove è meno teso."""
    x, y, z = v.T; d = np.zeros(len(v))
    if fronte:
        # (x, y, direzione, lunghezza, larghezza, altezza): cresta e solco accostati, che si aprono allontanandosi dalla cucitura
        for cx, cy, a0, lun, lar, am in PIEGHE:
            c, q = math.cos(math.radians(a0)), math.sin(math.radians(a0)); t = (x-cx)*c+(y-cy)*q; e = (y-cy)*c-(x-cx)*q+t*t/lun*.10; w = lar*(1+1.5*np.clip(t/lun, 0, 1.5)); u = e/w
            d += am*(np.exp(-u*u)-.75*np.exp(-(u+1.5)**2))*liscio(-10, 10, t)*liscio(lun, lun*.25, t)*liscio(P-60, P-25, z)
    d += np.array([noise.noise(Vector((a/95+3.1, b/150, c/90))) for a, b, c in v])*2.2*liscio(0, 60, y)
    d += np.array([noise.noise(Vector((a/38, b/60+7, c/40))) for a, b, c in v])*.8
    d += 1.1*liscio(Y_BASE+1, Y_BASE+20, y)*liscio(130, 50, y)-1.5*np.exp(-((y-Y_BASE)/2.6)**2)
    if fronte:
        d = np.where(d < 0, d*(.35+.65*liscio(ZA[1]+47, ZA[1]+102, y)), d)
        e, t, L = dist_diag(x, y); dentro = liscio(-6, 6, t)*liscio(L+6, L-6, t)*liscio(P-25, P-14, z)
        d += dentro*(-2.2*np.exp(-(e/4.6)**4)+1.0*np.exp(-((np.abs(e)-15)/9)**2))
    return d
def dorso_z(x, y):
    """Imbottiture: superficie a Z 0, canali scavati fino a 9 mm."""
    x, y = x/SX, y/SY
    def dl(pt): 
        a = ricampiona(np.array(pt, float), 70, False)[0]; return np.min(np.hypot(np.abs(x)[:, None]-a[:, 0], y[:, None]-a[:, 1]), 1)
    V = [(0, 296), (14, 310), (47, 369), (72, 428), (80, 448)]; F = [(138, 394), (102, 362), (54, 308), (29, 262), (22, 228), (34, 209), (70, 205), (130, 205)]; Lo = [(0, 58), (45, 56), (90, 44), (138, 18)]
    dv, df, do, dz = dl(V), dl(F), dl(Lo), dl([(0, 194), (60, 194), (128, 194)]); fuori = 1-liscio(58, 66, y)*liscio(200, 190, y)
    solco = np.maximum.reduce([12*np.exp(-(dv/5.5)**2), 12*np.exp(-(df/5.5)**2), 11*np.exp(-(do/6)**2)])
    return np.maximum(solco+3.2*np.exp(-np.minimum(np.minimum(dv, df), do)/13)*fuori, 1.4*np.exp(-(dz/4)**2))

VANI = [z for z in D['zones'] if not z.get('external')]
def libera(v, fronte):
    """Spinge fuori dai vani i punti che vi entrano, lungo la via più breve."""
    v = v.copy(); mx = 0.
    for _ in range(3):
        for z in VANI:
            if (z['id'] == 'back') == fronte: continue
            a, b = np.array(z['min'], float), np.array(z['max'], float); d = np.c_[v-a, b-v]
            if z['id'] == 'back': d[:, [0, 1, 3, 4, 5]] += 1000*(d[:, [0, 1, 3, 4, 5]] > 0)
            if 'upperLimitAbsXPlusY' in z: d = np.c_[d, (z['upperLimitAbsXPlusY']-np.abs(v[:, 0])-v[:, 1])/math.sqrt(2)]
            k = d.argmin(1); m = d.min(1); i = np.where(m > -.25)[0]; mx = max(mx, float(m.max()))
            for j in range(3): q = i[k[i] == j]; v[q, j] -= m[q]+.3; q = i[k[i] == j+3]; v[q, j] += m[q]+.3
            q = i[k[i] == 6]; e = (m[q]+.3)/math.sqrt(2); v[q, 0] += np.sign(v[q, 0])*e; v[q, 1] += e
    print(f'  correzione massima per i vani {mx:.1f} mm'); return v

def guscio(M, corpo, coperchio):
    ny = NR[:, 1]; out = {}
    for fronte in (True, False):
        if fronte: r = 19-5*liscio(YS, YS+70*SY, PR[:, 1])*(1-SPALLA)+15*SPALLA-2*np.clip(-ny, 0, 1); zb, zm, seg = fronte_z(PR[:, 1]), ZC+ZR, 1
        else: r = np.full(NC, 19.); zb, zm, seg = 5., ZC-ZR, -1
        righe, uv = [], []; zs = zb-seg*r
        for k in np.linspace(0, 1, 14): righe.append(np.c_[PR, zm+(zs-zm)*k]); uv.append(np.c_[SR, zm+(zs-zm)*k])
        for f in np.linspace(0, math.radians(82), 13)[1:]: righe.append(np.c_[PR-NR*(r*(1-math.cos(f)))[:, None], zs+seg*r*math.sin(f)]); uv.append(np.c_[SR, zs+seg*r*f])
        if fronte:
            for i, q in enumerate(righe): q[:, :2] -= NR*(RAS0+(RAS1-RAS0)*np.clip((q[:, 2]-zm)/(zs-zm), 0, 1)**1.2)[:, None]
        bordo = righe[-1]; n = 90 if fronte else 110
        for s in np.linspace(1, .012, n)[1:]:
            q = C0+(bordo[:, :2]-C0)*s; z = fronte_z(q[:, 1])-.3+(3.2+4.5*liscio(250*SY, 400*SY, q[:, 1]))*(1-s**2.1) if fronte else np.full(NC, zb+.3)
            if not fronte: z = z+(dorso_z(q[:, 0], q[:, 1])-5)*liscio(1, .955, s)
            righe.append(np.c_[q, z]); uv.append(q)
        v = np.vstack(righe); nr = len(righe); f = griglia(nr, NC)
        # normali approssimate, poi spostamento
        g = v.reshape(nr, NC, 3); du = np.roll(g, -1, 1)-np.roll(g, 1, 1); dv = np.gradient(g, axis=0); nn = norma(np.cross(du, dv)).reshape(-1, 3)
        if nn[NC*3:NC*4][:, :2].ravel()@NR.ravel() < 0: nn = -nn
        else: f = f
        d = pieghe(v, fronte)*np.repeat(np.r_[np.linspace(0, 1, 7), np.ones(nr-7)], NC)
        if not fronte: riga = np.repeat(np.arange(nr), NC); d *= np.where(riga > 26, 0, 1)
        v = v+nn*d[:, None]; g = v.reshape(nr, NC, 3)
        for _ in range(2): g[8:-1] = g[8:-1]*.5+.125*(np.roll(g, 1, 1)+np.roll(g, -1, 1))[8:-1]+.125*(g[7:-2]+g[9:])
        v = g.reshape(-1, 3); v[:, 1] = np.maximum(v[:, 1], 0); v[:, 2] = np.clip(v[:, 2], 0, P); v = libera(v, fronte)
        if fronte: f = f[:, ::-1] if np.cross(v[f[0][1]]-v[f[0][0]], v[f[0][3]]-v[f[0][0]])@nn[f[0][0]] < 0 else f
        elif np.cross(v[f[0][1]]-v[f[0][0]], v[f[0][3]]-v[f[0][0]])@nn[f[0][0]] < 0: f = f[:, ::-1]
        cy = v[f].mean(1)[:, 1]; riga = np.repeat(np.arange(nr-1), NC); mi = np.where(cy < Y_BASE, 1, 0)
        if not fronte: mi = np.where(riga >= 21, 2, mi)
        cap = [tuple(range((nr-1)*NC, nr*NC))]; cap = [c[::-1] for c in cap] if not fronte else cap
        o = oggetto('front_shell' if fronte else 'back_shell', v, [tuple(t) for t in f]+cap, [M['guscio'], M['fondo'], M['rete']], coperchio if fronte else corpo, np.vstack(uv), list(mi)+[0 if fronte else 2], uv2=v[:, :2].copy(), dal=25*NC)
        out['f' if fronte else 'b'] = BVHTree.FromPolygons([Vector(p) for p in v], [tuple(int(i) for i in t) for t in f])
        if fronte: out['gf'], out['nf'] = v.reshape(nr, NC, 3), nn.reshape(nr, NC, 3)
        if not fronte:
            q = v.reshape(nr, NC, 3)[21]; nq = nn.reshape(nr, NC, 3)[21]; tubo('back_piping', q+nq*.4, nq, tondo(2.3, 10), M['guscio'], corpo, chiuso=True)
    return out

# ---------------------------------------------------------------- sezioni lungo un percorso
def tubo(nome, p, nrm, sez, mat, padre, chiuso=False, scala=None, fm=None, tappi=True, suddividi=0, uvk=1.):
    """Trascina la sezione [(lato, normale)] lungo p con normali nrm."""
    p = np.asarray(p, float); nrm = np.broadcast_to(np.asarray(nrm, float), p.shape); sez = np.asarray(sez, float); n, k = len(p), len(sez)
    T = np.roll(p, -1, 0)-np.roll(p, 1, 0) if chiuso else np.gradient(p, axis=0); T = norma(T); L = norma(np.cross(T, nrm)); N = np.cross(L, T)
    sc = np.ones((n, 2)) if scala is None else np.asarray(scala, float).reshape(n, -1)*np.ones((1, 2))
    v = p[:, None]+L[:, None]*(sez[None, :, 0, None]*sc[:, None, :1])+N[:, None]*(sez[None, :, 1, None]*sc[:, None, 1:])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; a = np.r_[0, np.cumsum(np.linalg.norm(np.diff(sez, axis=0), axis=1))]
    f = griglia(n+(1 if chiuso else 0), k); f = [tuple(int(i) % (n*k) for i in t) for t in f]; m = [0]*len(f) if fm is None else [fm[i % k] for i in range(len(f))]
    if tappi and not chiuso: f += [tuple(range(k))[::-1], tuple(range((n-1)*k, n*k))]; m += [0, 0]
    uv = np.stack(np.broadcast_arrays(a[None, :], s[:, None]), -1).reshape(-1, 2)
    return oggetto(nome, v.reshape(-1, 3), f, mat, padre, uv*uvk, m, suddividi)
def tondo(r, k=10, ry=None): return [(r*math.cos(t), (ry or r)*math.sin(t)) for t in np.linspace(0, 2*math.pi, k, False)]
def rettangolo(w, h, r, k=4):
    o = []
    for cx, cy, a in ((w/2-r, h/2-r, 0), (-w/2+r, h/2-r, 90), (-w/2+r, -h/2+r, 180), (w/2-r, -h/2+r, 270)): o += [(cx+r*math.cos(math.radians(a+t)), cy+r*math.sin(math.radians(a+t))) for t in np.linspace(0, 90, k)]
    return o
CUCITURE = dict(e=[], i=[])   # posizione di ogni punto, fuori e dentro: l'app ci arriccia la stoffa
def semina(nome, p, nrm, passo, dim, mat, padre, alterna=0., alza=0., seg=(3, 6), quanti=None, tondo_=.7, testa=None):
    """Ripete un pezzetto lungo il percorso: punti di filo che affondano nella stoffa, oppure denti. testa: verso in cui guarda la testa del dente stampato ('alterna' = uno sì e uno no)."""
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; t = np.arange(passo/2, s[-1], passo) if quanti is None else np.linspace(s[-1]/quanti/2, s[-1]*(1-.5/quanti), quanti); g = lambda a: np.stack([np.interp(t, s, a[:, k]) for k in range(3)], 1)
    nrm = np.broadcast_to(np.asarray(nrm, float), np.shape(p)); q, N = g(p), norma(g(nrm)); T = norma(np.gradient(q, axis=0)); L = norma(np.cross(T, N)); N = np.cross(L, T); K = len(q); filo = mat.name.split('.')[0].startswith('thread'); uv = None
    lato = np.where(np.arange(K) % 2, 1, -1)*float(alterna); c = q+L*lato[:, None]+N*alza; caso = np.random.default_rng(zlib.crc32(nome.encode())); a, b = seg
    if testa is not None:   # dente stampato: base larga sul nastro, collo stretto, testa tonda che entra fra i due di fronte
        m = np.array([(1, -1), (1, -.38), (.62, -.08), (.70, .18), (1.02, .42), (.86, .80), (.40, 1.)]); m = np.vstack([m, m[::-1]*[-1, 1]]); b = len(m); strati = [(-1, 1.), (.35, 1.), (.82, .90), (1., .66)]; a = len(strati)
        u = np.array([(0, .1, -1)]+[(x*k, .1+(y-.1)*k, h) for h, k in strati for x, y in m]+[(0, .1, 1)]); verso = -np.sign(lato) if isinstance(testa, str) else np.sign((L*g(np.broadcast_to(np.asarray(testa, float), np.shape(p)))).sum(1))
        v = c[:, None]+T[:, None]*u[None, :, :1]*dim[0]/2+L[:, None]*(u[None, :, 1:2]*verso[:, None, None])*dim[1]/2+N[:, None]*u[None, :, 2:]*dim[2]/2
    else:
        if filo: a, b, tondo_ = 4, 6, .92
        u = np.array([(0, 0, 1)]+[(math.sin(i*math.pi/(a+1))*math.cos(j*2*math.pi/b), math.sin(i*math.pi/(a+1))*math.sin(j*2*math.pi/b), math.cos(i*math.pi/(a+1))) for i in range(1, a+1) for j in range(b)]+[(0, 0, -1)]); an = np.array([0]+[j*8.8/b for i in range(a) for j in range(b)]+[0]); u = np.sign(u)*np.abs(u)**tondo_; Lv = np.broadcast_to(L[:, None], (K, len(u), 3)); Tv = np.broadcast_to(T[:, None], Lv.shape); su = 0.
        if filo:   # il filo si tende al centro e sparisce nel foro ai capi; ogni punto è un poco diverso dagli altri
            dim = (dim[0]*1.20, dim[1]*1.10, dim[2]*1.05); su = -(.14+.30*np.abs(u[:, 2])**3.2)[None, :, None]; gi = np.radians(caso.normal(5, 2.2, K))[:, None, None]; Lv, Tv = Lv*np.cos(gi)-Tv*np.sin(gi), Tv*np.cos(gi)+Lv*np.sin(gi); Tv = Tv*caso.normal(1, .035, K)[:, None, None]; c = c+L*caso.normal(0, .05, K)[:, None]
            uv = np.tile(np.c_[u[:, 2]*dim[0]/2, an], (K, 1)); uv[:, 0] += np.repeat(caso.uniform(0, .5, K), len(u))
            if nome != 'tmp': CUCITURE['i' if mat.name.split('.')[0] == 'thread_int' else 'e'].append(np.round(q*10).astype(int).ravel().tolist())
        v = c[:, None]+Tv*u[None, :, 2:]*dim[0]/2+Lv*u[None, :, :1]*dim[1]/2+N[:, None]*(u[None, :, 1:2]*dim[2]/2+su)
    fa = [(0, 1+j, 1+(j+1) % b) for j in range(b)]+[(1+i*b+j, 1+(i+1)*b+j, 1+(i+1)*b+(j+1) % b, 1+i*b+(j+1) % b) for i in range(a-1) for j in range(b)]+[(len(u)-1, 1+(a-1)*b+(j+1) % b, 1+(a-1)*b+j) for j in range(b)]
    return oggetto(nome, v.reshape(-1, 3), [tuple(i+k*len(u) for i in x) for k in range(K) for x in fa], mat, padre, uv)
def raggio(B, o, d):
    h = B.ray_cast(Vector(o), Vector(d)); return (np.array(h[0]), np.array(h[1])*(1 if h[1].dot(Vector(d)) < 0 else -1)) if h[0] else None
def sul_fronte(B, xy):
    r = [raggio(B, (x, y, 400), (0, 0, -1)) for x, y in xy]; r = [q for q in r if q]; return np.array([q[0] for q in r]), np.array([q[1] for q in r])
def ammorbidisci(a, n=4):
    a = a.copy()
    for _ in range(n): a[1:-1] = (a[:-2]+2*a[1:-1]+a[2:])/4
    return a

# ---------------------------------------------------------------- componenti
def cursore(nome, p, t, n, discesa, nd, M, padre):
    """Cursore, cordino e terminale in rame Ø 4 × 13."""
    t, n = norma(np.array(t, float)), norma(np.array(n, float)); l = norma(np.cross(t, n)); g = gruppo(nome, padre)
    b = tubo(nome+'_body', [p-t*6+n*1.2, p-t*5.4+n*1.6, p+t*4.5+n*1.6, p+t*5.6+n*1.2], n, rettangolo(8.4, 4.2, 1.5), M['zip'], g, scala=[[.75, .7], [1, 1], [.82, 1], [.6, .7]])
    a = np.linspace(0, math.pi, 12); tubo(nome+'_bridge', [p+t*(-3.6*math.cos(q))+n*(3.4+2.9*math.sin(q)) for q in a], l, tondo(1.15, 8), M['zip'], g)
    d = np.asarray(discesa); m = len(d); k = ammorbidisci(np.vstack([p+n*5.4, d]), 2); nn = np.vstack([n, nd]); 
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(k, axis=0), axis=1))]; st = np.r_[np.linspace(0, s[-1]-12, 45), np.linspace(s[-1]-12.5, s[-1], 14)]; q, nq = [np.stack([np.interp(st, s, w[:, j]) for j in range(3)], 1) for w in (k, nn)]; nq = norma(nq); c = np.arange(59) < 45
    tubo(nome+'_cord', q[c], nq[c], tondo(1.35, 10), M['cinghia'], g)
    tubo(nome+'_tip', q[~c], nq[~c], tondo(2.0, 18), M['rame'], g, scala=np.r_[.82, .97, np.ones(10), .97, .82]*1.0)
    return g
def zip_diagonale(B, M, padre):
    q = ZA+(ZB-ZA)*np.linspace(0, 1, 90)[:, None]; p, n = sul_fronte(B['f'], q); p, n = ammorbidisci(p, 6), norma(ammorbidisci(n, 12))
    s0, _ = sul_fronte(B['f'], p[:, :2]); p = p+n*ammorbidisci(np.clip(((s0-p)*n).sum(1), 0, None)[:, None]*np.ones(3), 4)   # sul bordo arrotondato la zip resta sopra la tela
    tubo('diag_tape', p+n*.6, n, rettangolo(11, 1.0, .4, 2), M['nastro'], padre)
    semina('diag_teeth', p+n*1.5, n, 1.5, (1.72, 4.1, 1.9), M['denti'], padre, alterna=.95, testa='alterna')
    L = norma(np.cross(norma(np.gradient(p, axis=0)), n))
    for i, s in enumerate((1, -1)):
        lab = p+L*s*7.4; fine = np.interp(np.arange(90), [0, 5, 84, 89], [.35, 1, 1, .35]); tubo(f'diag_lip{i}', lab-L*(s*3.2*(1-fine))[:, None]+n*.9, n, [(u, max(w, -.3)) for u, w in tondo(2.4, 12, 1.5)], M['guscio'], padre, scala=np.c_[fine, fine])
        o = q+np.array([-(ZB-ZA)[1], (ZB-ZA)[0]])/np.linalg.norm(ZB-ZA)*s*12.5; a, b = sul_fronte(B['f'], o); semina(f'diag_stitch{i}', ammorbidisci(a, 6)+b*.25, b, 4.2, (2.9, .75, .7), M['filo'], padre)
    d0, d1 = p[0]-p[1], p[-1]-p[-2]
    for i, (a, b, v) in enumerate(((0, 3, d0), (86, 90, d1))):   # i capi della zip stanno sotto una linguetta cucita
        g = p[a:b]+n[a:b]*1.7; m = n[a:b]; g = np.vstack([g[:1]+v*.5, g]) if i == 0 else np.vstack([g, g[-1:]+v*.5]); m = np.vstack([m[:1], m]) if i == 0 else np.vstack([m, m[-1:]])
        tubo(f'diag_end{i}', g, m, rettangolo(14, 2.6, .9, 3), M['guscio'], padre)
        k = 1 if i == 0 else 87; o = np.linspace(-5.4, 5.4, 9)[:, None]; semina(f'diag_tack{i}', p[k]+L[k]*o+n[k]*3.05, np.repeat(n[k][None], 9, 0), 2.4, (2.0, .75, .7), M['filo'], padre)
    c = 5; t = p[c+1]-p[c]; giu = [(p[c][0]-.5*k/30, p[c][1]-k) for k in np.linspace(5, 34, 12)]; d, nd = sul_fronte(B['f'], giu); cursore('slider_diag', p[c], t, n[c], ammorbidisci(d+nd*3.0, 3), nd, M, padre)
def affiora(B, prefissi):
    """Alza i vertici che finirebbero sotto la superficie del frontale e si vedrebbero dall'interno."""
    for o in [o for o in bpy.data.objects if o.name.startswith(prefissi)]:
        for q in o.data.vertices:
            x, y, z = q.co.x*1000+D['hinge']['point'][0], q.co.z*1000+D['hinge']['point'][1], -q.co.y*1000+ZC; h = B['f'].ray_cast(Vector((x, y, 400)), Vector((0, 0, -1)))
            if h[0] and h[0].z > ZC+40 and z < h[0].z-.3: q.co.y -= (h[0].z-.3-z)/1000
        if o.name == 'diag_tape':   # il nastro resta spesso: la faccia alta non scende mai sotto quella bassa
            v = o.data.vertices
            for i in range(0, len(v), 8):
                for j in range(4): v[i+j].co.y = min(v[i+j].co.y, v[i+7-j].co.y-.0006)
def montanti(B, M, padre):
    for k, (x, a, b) in enumerate(((137*SX, Y_BASE+4, ZB[1]-9), (-137*SX, Y_BASE+4, ZA[1]-2))):
        p, n = sul_fronte(B['f'], [(x, y) for y in np.linspace(a, b, 70)]); p, n = ammorbidisci(p, 5), norma(ammorbidisci(n, 8)); tubo(f'front_seam{k}', p+n*.1, n, tondo(1.3, 8, .8), M['guscio'], padre)
        p, n = sul_fronte(B['f'], [(x-5*np.sign(x), y) for y in np.linspace(a, b, 70)]); semina(f'front_stitch{k}', ammorbidisci(p, 5)+n*.25, n, 4.2, (2.9, .75, .7), M['filo'], padre)
FBX = W-RB-2; YP = YS+45                 # estensione della piega: lungo il fondo, oppure sul fianco fino a questa quota
I0 = int(np.argmin(np.abs(PR[:, 0]+W)+np.abs(PR[:, 1]-250)))
def tratto(ya, yb, lato): 
    """Indici del profilo dal basso a sinistra, per il fondo e il lato destro, fino alla sommità sinistra della piega; con il perno in basso, i due fianchi e la cima."""
    if BASSO: k = [i for i in range(NC) if PR[i, 1] > 8 or abs(PR[i, 0]) > FBX]; return list(range(min(k), max(k)+1))
    sx = PR[:, 0] < -60; fine = [i for i in range(NC) if PR[i, 0] < -60 and PR[i, 1] > yb]; ini = [i for i in range(NC) if PR[i, 0] < -60 and PR[i, 1] < ya]
    return [i % NC for i in range(min(ini), NC+max(fine)+1)]
def sul_fianco(B, j, z, e=0.):
    """Punto e normale sul semiguscio alla colonna j del profilo e alla profondità z."""
    b = B['f' if z > ZC else 'b']; h = raggio(b, np.r_[PR[j]+NR[j]*30, z], (*-NR[j], 0)); q, n = h if h else (np.r_[PR[j]-NR[j]*3, z], np.r_[NR[j], 0]); return q+n*e, n
def zip_principale(B, M, corpo, coperchio):
    i = tratto(34, YP, 0); g = lambda e, l: PZ+NZ*e+LZ*l
    tubo('zip_tape_body', g(-.9, -3.1)[i], NZ[i], rettangolo(7.4, 1, .4, 2), M['nastro'], corpo); tubo('zip_tape_lid', g(-.9, 3.1)[i], NZ[i], rettangolo(7.4, 1, .4, 2), M['nastro'], coperchio)
    semina('zipBody', g(.2, -1.2)[i], NZ[i], 3.4, (1.95, 4.8, 2.3), M['denti'], corpo, testa=LZ[i]); semina('zipLid', g(.2, 1.2)[i][1:], NZ[i][1:], 3.4, (1.95, 4.8, 2.3), M['denti'], coperchio, testa=-LZ[i][1:])
    n3 = np.c_[NR, np.zeros(NC)]
    tubo('piping_body', np.c_[PR+NR*.2, np.full(NC, ZC-ZR-1.6)], n3, tondo(2.1, 10), M['guscio'], corpo, chiuso=True); tubo('piping_lid', np.c_[PR-NR*(RAS0-.2)[:, None], np.full(NC, ZC+ZR+1.6)], n3, tondo(2.1, 10), M['guscio'], coperchio, chiuso=True)
    for nome, z, pad in (('stitch_body', ZC-13, corpo), ('stitch_lid', ZC+13, coperchio)):
        q = [sul_fianco(B, j, z, .3) for j in range(0, NC, 2)]; semina(nome, np.array([a for a, _ in q]), np.array([b for _, b in q]), 4.2, (2.9, .75, .7), M['filo'], pad)
    # i due cursori in alto a destra; i cordini scendono in avanti sul coperchio
    c = int(np.argmin(np.abs(PR[:, 0]-101*SX)+1000*(PR[:, 1] < YS+100*SY)))
    for nome, j, av in (('sliderA', c+4, .62), ('sliderB', c-5, .42)):
        q = [sul_fianco(B, int(j-k*math.sqrt(1-av*av)/1.72), ZC+9+k*av, 3.0) for k in np.linspace(0, 50, 16)]; giu, nd = np.array([a for a, _ in q]), np.array([b for _, b in q])
        cursore(nome, PZ[j]+NZ[j]*.4, PZ[j-1]-PZ[j], NZ[j], ammorbidisci(giu, 3), ammorbidisci(nd, 3), M, corpo); q = i.index(j); ANIM['cursori'].append((nome, j, i[q:] if nome == 'sliderA' else i[q::-1], 1 if nome == 'sliderA' else -1)); ANIM['M'] = M
def cintura(B, y, n=300):
    """Giro completo del guscio alla quota y."""
    r = []
    for a in np.linspace(0, 2*math.pi, n, False):
        o = (0, y, ZC); d = (math.cos(a), 0, math.sin(a)); h = B['f' if math.sin(a) > 0 else 'b'].ray_cast(Vector(o), Vector(d))
        if h[0]: 
            m = np.array(h[1]); m = m if m@np.array(d) > 0 else -m; r.append(np.r_[np.array(h[0]), m, a])
    return np.array(r)
def fondo(B, M, corpo, coperchio):
    for y, tipo in ((Y_BASE, 'orlo'), (Y_BASE-5, 'filo')):
        c = cintura(B, y); a = c[:, 6]
        for nome, m, pad in (('lid', (c[:, 2] > ZC+9), coperchio), ('body', (c[:, 2] < ZC-9) & (c[:, 2] > 12), corpo)):
            seg = [q for q in np.split(np.where(m)[0], np.where(np.diff(np.where(m)[0]) > 1)[0]+1)]
            for k, q in enumerate(seg):
                if len(q) < 6: continue
                p, n = ammorbidisci(c[q, :3], 3), c[q, 3:6]
                if tipo == 'orlo': tubo(f'base_welt_{nome}{k}', p+n*.5, n, tondo(1.5, 8, 1.1), M['fondo'], pad)
                else: semina(f'base_stitch_{nome}{k}', p+n*.25, n, 4.2, (2.9, .75, .7), M['filo'], pad)
# Profilo della borraccia (quota, raggio) e suo asse nella tasca destra, dalle quote di progetto
BORRACCIA = dict(asse=(W+47., 56.), fondo=25., profilo=([25, 29, 34, 200, 206, 213, 221, 229, 236, 242, 300], [37.4, 39.2, 39.9, 39.9, 38.9, 36.1, 31.6, 27, 24.1, 23.2, 23.2]))
def tubo_v(p, nrm, sez):
    """Vertici di tubo() lungo un altro percorso, per le chiavi di forma."""
    p, sez = np.asarray(p, float), np.asarray(sez, float); T = norma(np.gradient(p, axis=0)); L = norma(np.cross(T, nrm)); N = np.cross(L, T); return (p[:, None]+L[:, None]*sez[None, :, 0, None]+N[:, None]*sez[None, :, 1, None]).reshape(-1, 3)
def avvolge(a, c, o, r, n):
    """Tessuto teso in pianta (z, x) da a a c attorno a un cilindro di centro o: tangente, arco, tangente. n punti a passo uguale."""
    f = lambda p, v: math.atan2(p[1]-o[1], p[0]-o[0])+v*math.acos(min(1, r/math.hypot(p[0]-o[0], p[1]-o[1]))); ta, tc = f(a, -1) % (2*math.pi), f(c, 1); t = np.linspace(ta, tc, 60)
    p = np.vstack([a, np.c_[o[0]+r*np.cos(t), o[1]+r*np.sin(t)], c]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; q = np.linspace(0, s[-1], n); return np.c_[np.interp(q, s, p[:, 0]), np.interp(q, s, p[:, 1])]
OMBRELLO = dict(asse=(W+32., 56.), fondo=25., profilo=([25, 30, 34, 200, 209, 213, 300], [17, 22, 24.9, 24.9, 23.5, 18, 18]))
def tasca_piena(piatta, alto, BORRACCIA):
    """La stessa tasca con la borraccia dentro: fondo che la regge, parete che la stringe, orlo elastico sulla spalla."""
    nr, nc = piatta.shape[:2]; oz, ox = BORRACCIA['asse'][1], BORRACCIA['asse'][0]; R = lambda y: float(np.interp(y, *BORRACCIA['profilo']))+.9; nf = nr//3; bordi = [(piatta[:, k, 1], piatta[:, k, 2], piatta[:, k, 0]) for k in (0, -1)]
    lato = lambda k, y: (float(np.interp(y, bordi[k][0], bordi[k][1])), float(np.interp(y, bordi[k][0], bordi[k][2]))); giro = lambda y: avvolge(lato(0, y), lato(1, y), (oz, ox), R(y), nc); base = giro(34.); v = np.empty_like(piatta)
    for i in range(nr):
        if i < nf:   # fondo: esce dal guscio sotto la borraccia e risale con un raccordo
            f = i/nf; q = min(1, f/.7); b = max(0, (f-.7)/.3)*math.pi/2; k = .94*q+.06*math.sin(b); y = 14+7.3*q**1.5+12.7*(1-math.cos(b)); p0 = piatta[0][:, [2, 0]]; p = p0+(base-p0)*k; v[i] = np.c_[p[:, 1], np.full(nc, y), p[:, 0]]
        else:
            h = (i-nf)/(nr-1-nf)
            for j in range(nc): y = 34+(alto[j]-5*math.sin(math.pi*j/(nc-1))-34)*h; z, x = giro(y)[j]; v[i, j] = (x, y, z)
    # arricciatura dell'elastico, solo verso l'esterno
    u = np.linspace(0, 1, nc); d = np.c_[v[nf:, :, 0].ravel()-ox, v[nf:, :, 2].ravel()-oz]; d /= np.linalg.norm(d, axis=1)[:, None]; g = (np.linspace(0, 1, nr-nf)[:, None]**9*(.45+.45*np.sin(u*150))*np.sin(math.pi*u)**.5).ravel(); v[nf:, :, 0] += (d[:, 0]*g).reshape(nr-nf, nc); v[nf:, :, 2] += (d[:, 1]*g).reshape(nr-nf, nc); return v
def tasche(B, M, corpo):
    nr, nc = 66, 84; J = np.linspace(0, 1, nc)
    for s, nome in ((1, 'side_r'), (-1, 'side_l')):
        if nome not in Z_: continue
        zz = np.linspace(9, ZC-12, nc); righe = []; alto = 193+31*(1-liscio(9, ZC-12, zz))
        for i in range(nr):
            k = i/(nr-1); r = []
            for j, z in zip(J, zz):
                y = 14+(193+31*(1-liscio(9, ZC-12, z))-14)*k; h = raggio(B['b'], (s*400, y, z), (-s, 0, 0)); bordo = liscio(0, .10, j)*liscio(1, .90, j)*liscio(0, .08, k); r.append(h[0]+h[1]*(.4+3.4*bordo+.9*math.sin(j*math.pi)*k))
            righe.append(r)
        v = np.array(righe); v[:, :, 0] = np.clip(v[:, :, 0], -W-4.4, W+4.4); f = griglia(nr, nc, False); f = f if s > 0 else f[:, ::-1]; uv = np.stack([np.broadcast_to(zz, (nr, nc)), v[:, :, 1]], -1)
        n = np.array([[s, 0, 0]]*nc, float); q = v[-3].copy(); sez = tondo(2.0, 10, 1.6); filo = (2.9, .75, .7); forme = {k: tasca_piena(v*[s, 1, 1], alto, q)*[s, 1, 1] for k, q in (('umbrella', OMBRELLO), ('bottle', BORRACCIA))}; w = forme['bottle']
        if True:   # trama a metà fra vuota e piena: il tessuto elastico si allunga in entrambi i sensi
            a = np.zeros((nr, nc)); a[:, 1:] = np.cumsum(np.linalg.norm(np.diff(w, axis=1), axis=2), 1); a *= a[-1, -1]/np.maximum(a[:, -1:], 1); b = np.zeros((nr, nc)); b[1:] = np.cumsum(np.linalg.norm(np.diff(w, axis=0), axis=2), 0); uv = (uv+np.stack([a, b], -1))/2
        o = oggetto('pocket_'+nome, v.reshape(-1, 3), f[:, ::-1], M['guscio'], corpo, uv.reshape(-1, 2)); e = tubo('pocket_hem_'+nome, v[-1]-n*.3, n, sez, M['guscio'], corpo); c = semina('pocket_stitch_'+nome, q+n*.3, n, 3.4, filo, M['filo'], corpo)
        for chi, w in forme.items():
          T = norma(np.gradient(w[-1], axis=0)); nw = norma(np.cross(T, [0, 1., 0])); nw *= s*np.sign(nw[nc//2, 0]); m = len(np.arange(1.7, np.linalg.norm(np.diff(q, axis=0), axis=1).sum(), 3.4)); t = semina('tmp', w[-4]+nw*.35, nw, 3.4, filo, M['filo'], corpo, quanti=m)
          interno.chiave(o, chi, w.reshape(-1, 3)); interno.chiave(e, chi, tubo_v(w[-1]+nw*.2, nw, sez)); vt = interno.lettura(t); assert len(vt) == len(c.data.vertices), (len(vt), len(c.data.vertices)); interno.chiave(c, chi, vt); bpy.data.objects.remove(t)
def tenuta(lato='side_r', chi='bottle'):
    """L'oggetto sta nella tasca laterale? Distanze e contatti a zaino chiuso e a zaino aperto."""
    s = bpy.context.scene; nomi = [o.name for o in bpy.data.objects if o.type == 'MESH']; tasca, borr = 'pocket_'+lato, next((n for n in nomi if n.startswith(chi)), None)
    if not borr: return
    def leggi(n):
        o = bpy.data.objects[n]; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh(); w = np.array(o.matrix_world); v = np.empty(len(m.vertices)*3); m.vertices.foreach_get('co', v); v = (v.reshape(-1, 3)@w[:3, :3].T+w[:3, 3])*1000; f = [tuple(p.vertices) for p in m.polygons]; e.to_mesh_clear(); return v, f
    for q in (0, 125):
        s.frame_set(q); bpy.context.view_layer.update(); tv, tf = leggi(tasca); bv, bf = leggi(borr); T, Q = BVHTree.FromPolygons(tv.tolist(), tf), BVHTree.FromPolygons(bv.tolist(), bf); d = [Q.find_nearest(Vector(p))[3] for p in tv]; r = {}
        for n in nomi:
            if n == borr or n.startswith(('pocket_', 'cargo')) or 'stitch' in n: continue
            v, f = leggi(n); a, b = v.min(0), v.max(0); A, C = np.minimum(tv.min(0), bv.min(0))-1, np.maximum(tv.max(0), bv.max(0))+1
            if (a > C).any() or (b < A).any(): continue
            X = BVHTree.FromPolygons(v.tolist(), f); k = (len(X.overlap(T)), len(X.overlap(Q)))
            if any(k) and n != 'back_shell': r[n] = k
        print(f'TENUTA fotogramma {q}: {chi} in {lato} incroci {len(T.overlap(Q))}, distanza minima {min(d):.2f} mm, tessuto entro 2 mm {100*np.mean(np.array(d) < 2):.0f}%; altri contatti (con tasca, con borraccia):', r or 'nessuno')
    s.frame_set(0)
def appoggi():
    """Ogni oggetto poggia su qualcosa? Distanza dal primo ostacolo in basso (zaino in piedi) e verso il dorso (zaino aperto, disteso), e cinghie che lo fermano."""
    dg = bpy.context.evaluated_depsgraph_get(); G = {}; iv = bpy.data.objects['bagRoot'].matrix_world.inverted()
    for o in bpy.data.objects:
        if o.type != 'MESH' or 'stitch' in o.name: continue
        e = o.evaluated_get(dg); m = e.to_mesh(); w = np.array(iv @ o.matrix_world); v = np.empty(len(m.vertices)*3); m.vertices.foreach_get('co', v); v = (v.reshape(-1, 3)@w[:3, :3].T+w[:3, 3])*1000; G[o.name] = (np.c_[v[:, 0], v[:, 2], -v[:, 1]], [tuple(p.vertices) for p in m.polygons]); e.to_mesh_clear()
    A = {n: BVHTree.FromPolygons(v.tolist(), f) for n, (v, f) in G.items()}; esito = {}
    for e in [o for o in bpy.data.objects if o.name.startswith('item_')]:
        n = next(c.name for c in e.children_recursive if c.type == 'MESH'); v = G[n][0]; r = {}
        for asse, d in (('basso', (0, -1, 0)), ('dorso', (0, 0, -1))):
            k = 1 if d[1] else 2; q = v[v[:, k] < v[:, k].min()+8]; q = q[::max(1, len(q)//160)]; giu = min(((h[3], m) for m, t in A.items() if m != n for p in q for h in [t.ray_cast(Vector(p)+Vector(d)*.01, Vector(d), 200)] if h[0]), default=(999, '-')); a, b = v.min(0), v.max(0); su = [giu]
            for m, (w, _) in G.items():   # e dal basso verso l'oggetto: conta anche ciò che sporge sotto una faccia piana
                j = [i for i in range(3) if i != k]; z = w[(w[:, j] > a[j]).all(1) & (w[:, j] < b[j]).all(1) & (w[:, k] < b[k]) & (w[:, k] > a[k]-60)] if m != n else w[:0]; z = z[::max(1, len(z)//400)]
                su += [(h[3], m) for p in z for h in [A[n].ray_cast(Vector(p), -Vector(d), 60)] if h[0]]
            r[asse] = min(su)
        y = v[:, 1]; r['cinghie'] = [c['nome'] for c in ({'nome': k, 'y': q} for k, q in zip(('bassa', 'alta'), interno.Y_CINGHIE)) if y.min() < c['y']+12 and y.max() > c['y']-12]; esito[e.name] = r; print(f"APPOGGIO {e.name[5:]:9} in piedi {r['basso'][0]:5.1f} mm da {r['basso'][1]}; disteso {r['dorso'][0]:5.1f} mm da {r['dorso'][1]}; cinghie {r['cinghie']}")
    return esito
def curva(pt, n):
    """Catmull-Rom passante per i punti."""
    p = np.array(pt, float); p = np.vstack([2*p[0]-p[1], p, 2*p[-1]-p[-2]]); o = []
    for i in range(1, len(p)-2):
        for t in np.linspace(0, 1, 24, False): o.append(.5*((2*p[i])+(-p[i-1]+p[i+1])*t+(2*p[i-1]-5*p[i]+4*p[i+1]-p[i+2])*t*t+(-p[i-1]+3*p[i]-3*p[i+1]+p[i+2])*t**3))
    return ricampiona(np.array(o+[p[-2]]), n, False)[0]
def spallacci(M, corpo, piatti=False):
    K = lambda P: [(x*SX, y*SY, z) for x, y, z in P]
    zz = (lambda P: [(x+(9*math.sin(math.pi*min(1, max(0, (455-y/SY)/330)))), y, max(z, -6.5) if z < 0 else z) for x, y, z in P]) if piatti else (lambda P: P); sp = .55 if piatti else 1.
    for s, nome in ((1, 'r'), (-1, 'l')):
        p = curva(zz(K([(64, 452, 13), (64.5, 460, 0), (66, 464, -20), (69, 454, -47), (73, 418, -68), (78, 352, -80), (91, 280, -74), (112, 205, -50), (124, 150, -30), (131, 118, -22)])), 90); p[:, 0] *= s
        T = norma(np.gradient(p, axis=0)); X = np.array([1., 0, 0]); L = norma(X-T*(T@X)[:, None]); N = np.cross(L, T); N = N*(-1 if N[45, 2] > 0 else 1)*sp
        t = np.linspace(0, 1, 90); w = np.interp(t, [0, .12, .5, .8, 1], [.92, 1, 1.02, .86, .55]); h = np.interp(t, [0, .06, .9, 1], [.5, 1, 1, .5]); sz = rettangolo(64, 17, 7, 6); fm = [0 if b > -1 else 1 for a, b in sz]
        tubo('strap_'+nome, p, N, sz, [M['guscio'], M['rete']], corpo, scala=np.c_[w, h], fm=fm, suddividi=1)
        for i, q in enumerate((1, -1)): semina(f'strap_stitch_{nome}{i}', (p+L*(q*(32*w-8.5))[:, None]+N*(8.35*h)[:, None])[3:-4], N[3:-4], 4.2, (2.9, .75, .7), M['filo'], corpo, quanti=100)
        c = curva(zz(K([(127, 134, -28), (134, 112, -20), (139, 84, -13), (146, 58, -3), (147, 46, 8)])), 40); c[:, 0] *= s; T = norma(np.gradient(c, axis=0)); L = norma(X-T*(T@X)[:, None]); N = np.cross(L, T); N = N*(-1 if N[20, 2] > 0 else 1)
        tubo('strap_web_'+nome, c, N, rettangolo(25, 1.8, .6, 2), M['cinghia'], corpo)
        i = 11; o, t, l, n = c[i], T[i], L[i], N[i]
        for a in (-15, 0, 15): tubo(f'ladder_{nome}{a}', [o+t*a-l*17+n*1.5, o+t*a+l*17+n*1.5], n, rettangolo(6 if a else 5, 4.4, 1.6), M['fibbia'], corpo)
        for a in (-17, 17): tubo(f'ladder_side_{nome}{a}', [o+l*a-t*17+n*1.5, o+l*a+t*17+n*1.5], n, rettangolo(6, 4.6, 1.8), M['fibbia'], corpo)
def maniglia(B, M, corpo):
    zc = ZC/2; a = np.linspace(0, math.pi, 60); t = np.linspace(-1, 1, 60); x = -86*SX*np.cos(a); y0 = raggio(B['b'], (86*SX, 700, zc), (0, -1, 0))[0][1]; p = np.c_[x, y0-3+(H+31-y0+3)*np.sin(a)**.92, np.full(60, zc)]; n = np.broadcast_to([0, 0, 1.], p.shape)
    s = np.c_[np.interp(np.abs(t), [0, .8, 1], [1, .95, .55]), np.interp(np.abs(t), [0, .7, 1], [1, 1.02, 1.1])]; tubo('handle', p, n, tondo(10.2, 20, 15.5), M['guscio'], corpo, scala=s, suddividi=1)
    for k, sg in (('l', -1), ('r', 1)):
        q = [raggio(B['b'], (sg*x, 700, zc), (0, -1, 0)) for x in np.linspace(72*SX, 118*SX, 24)]; o, m = ammorbidisci(np.array([h[0] for h in q]), 6), norma(ammorbidisci(np.array([h[1] for h in q]), 10))
        tubo('handle_patch_'+k, o+m*1.0, m, rettangolo(37, 2.6, 1.2, 3), M['guscio'], corpo)
        for j, d in enumerate((-15.5, 15.5)): semina(f'handle_stitch_{k}{j}', (o+m*2.4+[0, 0, d])[1:-1], m[1:-1], 4.2, (2.9, .75, .7), M['filo'], corpo)
        z = np.linspace(-15.5, 15.5, 12)[:, None]*[0, 0, 1]; semina(f'handle_stitch_{k}2', o[-2]+m[-2]*2.4+z, m[-2], 4.2, (2.9, .75, .7), M['filo'], corpo)
def zip_dorso(B, M, corpo):
    YR = 181*SY; p = np.array([raggio(B['b'], (x, YR, -300), (0, 0, 1))[0] for x in np.linspace(-90, 90, 50)]); p[:, 2] = np.minimum(p[:, 2], 1.6); n = np.array([0, 0, -1.])
    tubo('rear_tape', p, n, rettangolo(10, 1, .4, 2), M['nastro'], corpo); semina('rear_teeth', p+n*.9, n, 1.9, (1.5, 3, 1.6), M['zip'], corpo, alterna=1.1)
    g = np.array([(83, YR-k, p[1][2]-3.0) for k in np.linspace(5, 34, 10)]); cursore('slider_rear', p[-3], (-1, 0, 0), n, g, np.broadcast_to(n, g.shape), M, corpo)
def simbolo(B, M, padre):
    svg = (APP/'public/segni/simbolo-scuro.svg').read_text(encoding='utf-8'); cu = bpy.data.curves.new('emblem', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = .4
    for d in re.findall(r' d="([^"]+)"', svg):
        tk = re.findall(r'[MLHVQZ]|-?[\d.]+', d); i = 0; pt = []; x = y = 0; cmd = ''
        def chiudi():
            if len(pt) > 2: s = cu.splines.new('POLY'); s.points.add(len(pt)-1); s.points.foreach_set('co', np.c_[np.array(pt), np.zeros(len(pt)), np.ones(len(pt))].ravel()); s.use_cyclic_u = True
        while i < len(tk):
            if tk[i].isalpha(): cmd = tk[i]; i += 1
            if cmd == 'Z': chiudi(); pt = []; continue
            f = [float(q) for q in tk[i:i+{'M': 2, 'L': 2, 'H': 1, 'V': 1, 'Q': 4}[cmd]]]; i += len(f)
            if cmd in 'ML': x, y = f
            elif cmd == 'H': x = f[0]
            elif cmd == 'V': y = f[0]
            else:
                for t in np.linspace(0, 1, 9)[1:-1]: pt.append(((1-t)**2*x+2*t*(1-t)*f[0]+t*t*f[2], (1-t)**2*y+2*t*(1-t)*f[1]+t*t*f[3]))
                x, y = f[2:]
            pt.append((x, y)); cmd = 'L' if cmd == 'M' else cmd
    t = bpy.data.objects.new('tmp', cu); bpy.context.scene.collection.objects.link(t); bpy.context.view_layer.update(); me = t.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    v = np.array([q.co[:] for q in me.vertices]); f = [tuple(q.vertices) for q in me.polygons]; t.to_mesh_clear(); bpy.data.objects.remove(t)
    k = D['emblem']['width']/100; x, y = (v[:, 0]-50)*k, (50-v[:, 1])*k+D['emblem']['center'][1]; p, n = sul_fronte(B['f'], np.c_[x, y]); f = [q[::-1] for q in f]
    o = oggetto('emblem', p+n*(v[:, 2:]+.4), f, M['simbolo'], padre); o.data.polygons.foreach_set('use_smooth', np.zeros(len(o.data.polygons), bool))

def piedini(M, corpo):
    """Quattro piedini di gomma: tengono la piega sul fondo staccata dal piano."""
    h = FORMA['feet']
    for k, (x, z) in enumerate(((-96, 26), (96, 26), (-96, ZC-24), (96, ZC-24))): tubo(f'foot{k}', [(x, 2, z), (x, -h+1.6, z), (x, -h+.5, z), (x, -h, z)], (0, 0, 1.), tondo(10.5, 28), M['fibbia'], corpo, scala=[1.12, 1, .97, .86])
def pose(caso):
    leggi = lambda f: json.loads((APP/f'dati/{f}.json').read_text(encoding='utf-8')); it = {o['id']: o for o in leggi('oggetti')['items']}; r = []
    for q in next(c for c in leggi(SCENARI)['cases'] if c['id'] == caso)['placed']: a = np.array(q['min'], float); r.append((q['item'], q['zone'], a, a+np.array([it[q['item']]['size']['xyz'.index(k)] for k in q['orientation']], float)))
    return r
def carica(cosa, corpo):
    """Oggetti nello zaino: solo i dispositivi, oppure una disposizione completa."""
    if cosa == 'nessuno': return
    bpy.context.scene.frame_set(0); gr = gruppo('cargo', corpo)
    k = 'foto-A' if cosa == 'dispositivi' else cosa; orient = {q['item']: q['orientation'] for q in next(c for c in json.loads((APP/f'dati/{SCENARI}.json').read_text(encoding='utf-8'))['cases'] if c['id'] == k)['placed']}
    for nome, vano, a, b in pose(k):
        if nome in ('laptop16', 'laptop13', 'tablet'): oggetti.metti(nome, a, b, orient[nome], gr)
    if cosa == 'dispositivi': return
    dove = {'top': 'top', 'organizer': 'organizer'}; bpy.context.view_layer.update()
    for nome, vano, o in [(n, v, oggetti.metti(n, a, b, orient[n], None)) for n, v, a, b in pose(cosa) if n not in ('laptop16', 'laptop13', 'tablet')]: p = bpy.data.objects[dove[vano]] if vano in dove else gr; o.parent = p; o.matrix_parent_inverse = p.matrix_world.inverted()
    if any(v == 'top' for _, v, _, _ in pose(cosa)):
        for o in [o for o in bpy.data.objects if o.name.startswith('top_') and o.type == 'MESH' and o.data.shape_keys]:
            q = o.data.shape_keys.key_blocks; q['piena'].value = 1; a = int(opz('zip', '0'))
            if a: q[f'apre{a}'].value = 1
    for o in bpy.data.objects:
        if '--varchi' in arg and o.name.startswith(('organizer_', 'slider_organizer', 'sleeve_')) and o.type == 'MESH' and o.data.shape_keys: [setattr(k, 'value', 1) for k in o.data.shape_keys.key_blocks if k.name in ('alza', 'apre4')]
    for chi, lato in [(n, v) for n, v, _, _ in pose(cosa) if v.startswith('side_')]:
        for n in ('pocket_'+lato, 'pocket_hem_'+lato, 'pocket_stitch_'+lato): bpy.data.objects[n].data.shape_keys.key_blocks[chi].value = 1
        bpy.context.view_layer.update(); tenuta(lato, chi) if '--appoggi' in arg else None
    if '--appoggi' in arg: bpy.context.view_layer.update(); appoggi()
def costruisci(tinta='salvia'):
    cosa = opz('carico', 'dispositivi'); ingombri = [(a, b) for _, v, a, b in pose(cosa) if v == 'main'] if cosa not in ('dispositivi', 'nessuno') else ()
    oggetti.prepara(globals()); M = materiali(tinta); posa = gruppo('pose'); bag = gruppo('bagRoot', posa); corpo = gruppo('body', bag); cern = gruppo('hinge', bag, D['hinge']['point']); cop = gruppo('lid', cern)
    t = time.time(); B = guscio(M, corpo, cop); print(f'  guscio {time.time()-t:.1f} s')
    for f, a in ((zip_diagonale, (B, M, cop)), (zip_principale, (B, M, corpo, cop)), (montanti, (B, M, cop)), (affiora, (B, ('diag_', 'front_seam', 'front_stitch'))), (fondo, (B, M, corpo, cop)), (tasche, (B, M, corpo)), (spallacci, (M, corpo)), (maniglia, (B, M, corpo)), (zip_dorso, (B, M, corpo)), (simbolo, (B, M, cop)), *([(piedini, (M, corpo))] if FORMA['feet'] else [])):
        t = time.time(); f(*a); print(f'  {f.__name__} {time.time()-t:.1f} s')
    t = time.time(); interno.costruisci(globals(), B, M, corpo, cop, ingombri); interno.porta(B, M, cop) if 'door' in FORMA else None; interno.anima(bag, posa, M, corpo); print(f'  interno {time.time()-t:.1f} s')
    carica(opz('carico', 'dispositivi'), corpo)
    return bag

# ---------------------------------------------------------------- studio e viste
def luce(nome, pos, verso, energia, lato, colore=(1, 1, 1)):
    d = bpy.data.lights.new(nome, 'AREA'); d.energy = energia; d.size = lato; d.color = colore; o = bpy.data.objects.new(nome, d); o.location = pos; o.rotation_euler = (Vector(verso)-Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); return o
def semplice(nome, c, r):
    m = bpy.data.materials.new(nome); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; REGISTRO[nome] = dict(colore=[round(x, 5) for x in c], rug=r, met=0.); return m
def rovere(): return materiale('oak', (.5, .33, .18), .50, trama='rovere', tinge=False, forza=.6, scala=1.45)
def piano(nome, v, m): o = bpy.data.meshes.new(nome); o.from_pydata(v, [], [(0, 1, 2, 3)]); o.materials.append(m); u = o.uv_layers.new(name='mm'); u.data.foreach_set('uv', np.array([[a[0]*1000+410, (a[2] if abs(v[0][2]-v[2][2]) > .1 else a[1])*1000+130] for a in v], np.float32).ravel()); q = bpy.data.objects.new(nome, o); bpy.context.scene.collection.objects.link(q); return q
def camera(pos, mira, orto=None, focale=50):
    c = bpy.data.cameras.new('camera'); o = bpy.data.objects.new('camera', c); o.location = pos; o.rotation_euler = (Vector(mira)-Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o)
    if orto: c.type = 'ORTHO'; c.ortho_scale = orto
    else: c.lens = focale
    bpy.context.scene.camera = o; return o
def cielo(c, f, panorama=None, giro=0.):
    """Luce d'ambiente: tinta unita oppure uno dei panorami CC0 inclusi in Blender (Poly Haven)."""
    w = bpy.context.scene.world or bpy.data.worlds.new('mondo'); bpy.context.scene.world = w; w.use_nodes = True; n, l = w.node_tree.nodes, w.node_tree.links; b = n['Background']; b.inputs[1].default_value = f; [l.remove(k) for k in list(b.inputs[0].links)]; b.inputs[0].default_value = (*c, 1)
    if panorama:
        t = n.new('ShaderNodeTexEnvironment'); t.image = bpy.data.images.load(str(Path(bpy.utils.system_resource('DATAFILES'))/'studiolights'/'world'/f'{panorama}.exr'), check_existing=True); m = n.new('ShaderNodeMapping'); m.inputs['Rotation'].default_value = (0, 0, math.radians(giro)); k = n.new('ShaderNodeTexCoord'); l.new(k.outputs['Generated'], m.inputs[0]); l.new(m.outputs[0], t.inputs[0]); q = n.new('ShaderNodeHueSaturation'); q.inputs['Saturation'].default_value = .35; l.new(t.outputs[0], q.inputs['Color']); l.new(q.outputs[0], b.inputs[0])
def ulivo(rami, seme, fuori=None):
    """Rami d'ulivo: (origine, direzione, lunghezza) in metri. fuori(p) = True dove le foglie non devono stare."""
    r = np.random.default_rng(seme); v, f, mi, uv = [], [], [], []
    def foglia(p, d, n, L, w):
        l = d.cross(n).normalized(); K = 7; i = sum(len(x) for x in v); q = []; curva = float(r.uniform(-.25, .5)); 
        for k in range(K): t = k/(K-1); h = w*math.sin(math.pi*min(1, t*.93+.035))**.8; c = p+d*(L*t)-n*(curva*L*t*t*.5); q += [c-l*h+n*h*.22, c, c+l*h+n*h*.22]
        v.append([tuple(x) for x in q]); [f.extend([(i+3*k, i+3*k+1, i+3*k+4, i+3*k+3), (i+3*k+1, i+3*k+2, i+3*k+5, i+3*k+4)]) for k in range(K-1)]; mi.extend([int(r.integers(0, 3))]*(2*(K-1)))
    def ramo(p, d, L, liv=0):
        n = max(4, int(L/.016)); s = Vector(r.normal(0, 1, 3).tolist()); lato = 1; pr = []
        for i in range(n):
            d = (d+Vector(r.normal(0, .055, 3).tolist())+Vector((0, 0, -.012))).normalized(); p = p+d*.016; pr.append((p.copy(), .0021*(1-i/n)*(1 if liv == 0 else .6)+.0006)); a = d.cross(s).normalized(); b = d.cross(a)
            if fuori and fuori(p): continue
            if liv == 0 and i > 3 and r.random() < .17: k = float(r.uniform(0, 6.28)); ramo(p.copy(), (d*.75+(a*math.cos(k)+b*math.sin(k))*.7).normalized(), L*float(r.uniform(.25, .5)), 1)
            for u in (0, math.pi):
                if r.random() < .14: continue
                k = u+i*1.57+float(r.normal(0, .3)); e = a*math.cos(k)+b*math.sin(k); q = (d*float(r.uniform(.55, 1.1))+e*.8).normalized(); foglia(p, q, (Vector((0, 0, 1))-q*q.z+Vector(r.normal(0, .35, 3).tolist())).normalized(), float(r.uniform(.034, .058)), float(r.uniform(.0045, .0068)))
        i = sum(len(x) for x in v); q = []
        for c, h in pr: q += [tuple(c+a*(h*math.cos(k))+b*(h*math.sin(k))) for k in (0, 2.09, 4.19)]
        v.append(q); [f.append((i+3*j+k, i+3*j+(k+1) % 3, i+3*j+3+(k+1) % 3, i+3*j+3+k)) for j in range(len(pr)-1) for k in range(3)]; mi.extend([3]*(3*(len(pr)-1)))
    for a, b, L in rami: ramo(Vector(a), Vector(b).normalized(), L)
    m = bpy.data.meshes.new('ulivo'); m.from_pydata([x for q in v for x in q], [], f); [m.materials.append(semplice('leaf_'+str(i), c, q)) for i, (c, q) in enumerate((((.085, .115, .045), .42), ((.125, .150, .070), .48), ((.060, .085, .036), .40), ((.13, .085, .05), .8)))]; m.polygons.foreach_set('material_index', np.array(mi, np.int32)); m.polygons.foreach_set('use_smooth', np.ones(len(f), bool)); o = bpy.data.objects.new('ulivo', m); bpy.context.scene.collection.objects.link(o); return o
def sagome(dirz, dist, centro, libero, rami, montanti, seme):
    """Finestra e ulivo fuori campo che spezzano il sole; `libero` è la metà della zona sempre illuminata, nel piano del sole."""
    ax = dirz.cross(Vector((0, 0, 1))).normalized(); ay = ax.cross(dirz); o = Vector(centro)-dirz*dist; qui = lambda u, w: o+ax*u+ay*w; via = lambda p: abs((p-o).dot(ax)) < libero[0] and abs((p-o).dot(ay)) < libero[1]
    u = ulivo([(qui(a, b), ax*c+ay*d, L) for a, b, c, d, L in rami], seme, via); f, p = [], []
    for a, b, c, d in montanti: i = len(p); p += [qui(a, b), qui(c, b), qui(c, d), qui(a, d)]; f.append((i, i+1, i+2, i+3))
    r = [u]
    if f: m = bpy.data.meshes.new('finestra_sagoma'); m.from_pydata(p, [], f); q = bpy.data.objects.new('finestra_sagoma', m); bpy.context.scene.collection.objects.link(q); r.append(q)
    for q in r: q.visible_camera = q.visible_glossy = q.visible_diffuse = False
    return r
LUCI = dict(mattino=((.80, .46, -.50), 5.6, (1, .91, .80), 1., .50), tramonto=((.86, .42, -.285), 5.4, (1, .70, .43), .6, .34))      # verso del sole, forza, tinta, finestre, stanza
def limbo():
    """Fondale continuo da studio fotografico: piano, raccordo e parete in un solo foglio."""
    p = [(y, 0.) for y in np.linspace(-3, .75, 12)]+[(.75+.75*math.sin(a), .75-.75*math.cos(a)) for a in np.linspace(.08, math.pi/2, 24)]+[(1.5, z) for z in np.linspace(.95, 3, 6)]; x = np.linspace(-3.5, 3.5, 8); m = bpy.data.meshes.new('limbo')
    m.from_pydata([(a, y, z) for y, z in p for a in x], [], [(i*8+j, i*8+j+1, i*8+j+9, i*8+j+8) for i in range(len(p)-1) for j in range(7)]); m.polygons.foreach_set('use_smooth', np.ones(len(m.polygons), bool)); m.materials.append(semplice('carta', (.66, .655, .64), .95)); o = bpy.data.objects.new('limbo', m); bpy.context.scene.collection.objects.link(o); return o
def studio(tipo):
    v = []
    if tipo in LUCI:
        verso, forza, tinta, finestre, sf = LUCI[tipo]
        v += [piano('table', [(-2, -1.2, 0), (2, -1.2, 0), (2, .85, 0), (-2, .85, 0)], rovere()), piano('wall', [(-3, 1.3, -.6), (3, 1.3, -.6), (3, 1.3, 2.4), (-3, 1.3, 2.4)], materiale('mineral', (.60, .50, .375), .92, trama='intonaco'))]
        s = bpy.data.lights.new('sole', 'SUN'); s.energy = forza; s.angle = .011; s.color = tinta; o = bpy.data.objects.new('sole', s); o.rotation_euler = Vector(verso).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); v.append(o)
        dirz = Vector(verso).normalized(); v += sagome(dirz, 1.9, (0, 0, .3), (.33, .40), [(-1.3, .55, 1, -.15, 1.0), (-1.4, .1, 1, .12, .95), (-1.2, .8, 1, -.45, 1.0), (1.2, .7, -1, -.25, .85), (1.3, .25, -1, .15, .8), (-.9, 1.0, .5, -1, .8), (.7, 1.1, -.2, -1, .7)], [(-.62, -1, -.585, 1.4), (-1.3, .28, -.45, .315), (.62, -1, .655, 1.4)], 5); v.append(ulivo([((.66, .20, .86), (-.75, -.1, -.42), .50), ((.70, .24, .74), (-1, 0, -.12), .38), ((.50, .18, .92), (-.5, -.05, -.65), .36), ((.72, .28, .62), (-1, .1, .05), .26)], 8))
        v += [luce('finestra', (-1.5, -1.3, 1.5), (0, 0, .25), 9*finestre, 1.1, (.97, 1, .97)), luce('schiarita', (1.7, -.9, .9), (0, 0, .25), 4*finestre, 1.2, (1, .98, .95))]; cielo((.80, .78, .75), sf, 'interior')
    elif tipo == 'limbo':
        v.append(limbo()); cielo((.95, .95, .95), .22)
        for a, b, c, k in (((-1.6, -1.4, 1.35), 40, .9, (1, .985, .96)), ((1.8, -1.1, 1.0), 6, 1.2, (1, 1, 1)), ((.1, -.2, 2.3), 13, 1.5, (1, 1, 1)), ((1.0, 1.0, 1.5), 16, .7, (.97, .985, 1))): v.append(luce('softbox', a, (0, 0, .24), b, c, k))
    elif tipo == 'tavolo':
        v.append(piano('table', [(-2, -2, 0), (2, -2, 0), (2, 2, 0), (-2, 2, 0)], rovere())); dirz = Vector((.62, -.42, -.80)).normalized()
        s = bpy.data.lights.new('sole', 'SUN'); s.energy = 5.6; s.angle = .009; s.color = (1, .91, .80); o = bpy.data.objects.new('sole', s); o.rotation_euler = dirz.to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.collection.objects.link(o); v.append(o)
        v += [luce('finestra', (-1.7, 1.0, 1.5), (0, 0, .1), 6, 1.3, (1, .97, .93))]; cielo((.80, .78, .75), .40, 'interior')
        v += sagome(dirz, 1.5, (0, 0, 0), (.40, .30), [(-1.3, .5, 1, -.2, 1.0), (-1.3, .2, 1, .05, .85), (-1.2, -.3, 1, .2, .8), (1.3, .5, -1, -.1, .9), (1.2, -.1, -1, -.2, .75), (.2, 1.0, -.3, -1, .7), (-.6, .95, .3, -1, .75)], [(-.72, -1.2, -.675, 1.2), (-1.3, .33, -.42, .37), (-1.3, -.12, -.60, -.08), (.80, -1.2, .845, 1.2)], 11); v.append(ulivo([((.52, .42, .20), (-.9, -.45, -.12), .24), ((.55, .30, .16), (-1, -.1, -.1), .20)], 9))
    else:
        v += [piano('fondale', [(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], semplice('carta', (.70, .665, .63), .95))]; cielo((.95, .93, .91), .32)
        for a, b in (((-1.5, -1.1, 1.5), 34), ((1.3, 1.2, 1.7), 34), ((1.9, -.5, 1.6), 20), ((-1.6, .9, 1.0), 6)): v.append(luce('softbox', a, (0, 0, .24), b, 1.1))
    return v
ESPO = dict(mattino=-.10, tramonto=.10, limbo=.62)
VISTE = {'r01': ('mattino', (1500, 1000)), 'r01t': ('tramonto', (1500, 1000)), 'r01s': ('limbo', (1500, 1000)), 'r01p': ('limbo', (720, 960)), 'fronte': ('neutro', (700, 1000)), 'fianco': ('neutro', (560, 1000)), 'dorso': ('neutro', (700, 1000)), 'diag': ('mattino', (1200, 800)), 'cima': ('mattino', (1200, 800)), 'prova': ('neutro', (900, 1000)), 'aperto': ('tavolo', (1500, 1000)), 'aperto34': ('tavolo', (1500, 1000)), 'mezzo': ('tavolo', (1500, 1000)), 'tasca': ('tavolo', (1500, 1000)), 'porta': ('mattino', (1500, 1000)), 'chiusa': ('mattino', (1500, 1000)), 'sinistra': ('neutro', (560, 1000)), 'libero': ('tavolo', (1500, 1000)), 'catalogo': ('tavolo', (1500, 1000)), 'ottica': ('tavolo', (1500, 1000)), 'catalogo2': ('tavolo', (1500, 1000)), 'macro1': ('tavolo', (1200, 800)), 'macro2': ('tavolo', (1200, 800)), 'macro3': ('tavolo', (1200, 800)), 'macro4': ('tavolo', (1200, 800))}
FOTOGRAMMA = {'aperto': interno.T_COP[1], 'aperto34': interno.FINE, 'libero': interno.FINE, 'mezzo': 70, 'tasca': interno.FINE, 'porta': interno.PORTA[1]}
def oggetti_prova(caso, escludi=None):
    """Ingombri del catalogo nelle pose di app/dati/scenari.json."""
    leggi = lambda f: json.loads((APP/f'dati/{f}.json').read_text(encoding='utf-8')); it = {o['id']: o for o in leggi('oggetti')['items']}; o = []
    tinte = dict(laptop16=(.42, .44, .46), tablet=(.10, .11, .13), camera=(.05, .05, .055), lens=(.12, .12, .13), book=(.55, .16, .07), glasses=(.35, .20, .09), bottle=(.20, .36, .42), phone=(.02, .05, .14))
    for q in next(c for c in leggi(SCENARI)['cases'] if c['id'] == caso)['placed']:
        if escludi and q['item'] in escludi: continue
        g = it[q['item']]; d = np.array([g['size']['xyz'.index(k)] for k in q['orientation']], float); c = np.array(q['min'], float)+d/2; m = semplice('prova_'+q['item'], tinte[q['item']], .45)
        if g['shape'] == 'cylinderY': bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=d[0]/2000, depth=d[1]/1000)
        else: bpy.ops.mesh.primitive_cube_add(size=1); bpy.context.object.scale = (d[0]/1000, d[2]/1000, d[1]/1000); bpy.ops.object.transform_apply(location=False, rotation=False)
        x = bpy.context.object; x.name = 'prova_'+q['item']; x.location = (c[0]/1000, -c[2]/1000, c[1]/1000); x.data.materials.append(m); b = x.modifiers.new('smusso', 'BEVEL'); b.width = min(d)*.12/1000; b.segments = 4; b.limit_method = 'ANGLE'; o.append((q['item'], q['zone'], x) if escludi else x)
    return o
def rendi(bag, nomi, uscita, campioni):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices: d.use = d.type == 'OPTIX'
    s.cycles.device = opz('motore', 'GPU'); s.cycles.samples = campioni; s.cycles.use_denoising = True; s.render.use_persistent_data = True; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; att = None; extra = []
    for n in nomi:
        tipo, (w, h) = VISTE[n]
        if tipo != att:
            for o in extra: bpy.data.objects.remove(o)
            extra = studio(tipo); att = tipo
        s.frame_set(FOTOGRAMMA.get(n, 0)); prove = []; cop = [o for o in bag.children_recursive if o.type == 'MESH'] if n in oggetti.VISTE else []
        for o in cop: o.hide_render = True
        s.view_settings.exposure = {'mattino': -.10, 'tavolo': -.25, 'tramonto': ESPO['tramonto'], 'limbo': ESPO['limbo']}.get(tipo, .1)
        bag.rotation_euler[2] = math.radians(-25 if n.startswith('r01') else 0); bag.location = (0, .09, 0) if n.startswith('r01') else (0, 0, 0)
        if n in oggetti.VISTE: prove = oggetti.esponi(n not in ('catalogo', 'ottica'))
        c = {'r01p': lambda: camera((.02, -2.4, .47), (.005, 0, .282), focale=119), 'catalogo2': lambda: camera((0, -.62, 1.55), (0, -.012, .0), focale=88), 'macro1': lambda: camera((.10, -.42, .46), (.09, .10, .03), focale=60), 'macro2': lambda: camera((-.12, -.62, .30), (-.03, -.11, .06), focale=80), 'macro3': lambda: camera((-.27, -.52, .42), (-.265, -.115, .04), focale=66), 'macro4': lambda: camera((.27, -.42, .32), (.255, -.06, .02), focale=56), 'catalogo': lambda: camera((0, -.62, 1.55), (0, -.012, .0), focale=88), 'ottica': lambda: camera((-.20, -.62, .24), (.01, -.10, .045), focale=85), 'sinistra': lambda: camera((-3, -.07, .27), (0, -.07, .27), .62), 'libero': lambda: camera((0, -.003, 4.6), (0, 0, .06), focale=168), **{k: lambda: camera((.02, -1.95, .43), (.025, 0, .25), focale=71) for k in ('r01', 'r01t', 'r01s')}, 'porta': lambda: camera((.42, -1.05, .52), (.0, -.12, .12), focale=62), 'chiusa': lambda: camera((.10, -.80, .22), (.03, -.2, .10), focale=62), 'fronte': lambda: camera((0, -3, .27), (0, 0, .27), .62), 'fianco': lambda: camera((3, -.07, .27), (0, -.07, .27), .62), 'dorso': lambda: camera((0, 3, .27), (0, 0, .27), .62),
             'diag': lambda: camera((-.15, -.46, .25), (-.10, -.2, .20), focale=62), 'cima': lambda: camera((.33, -.52, .60), (.09, -.12, .455), focale=58), 'prova': lambda: camera((.75, -1.75, .85), (.02, -.05, .25), focale=88), 'aperto': lambda: camera((0, -.003, 4.6), (0, 0, .06), focale=168), 'aperto34': lambda: camera((.55, -1.25, 1.05), (0, -.01, .07), focale=62), 'tasca': lambda: camera((-.12, -.42, .72), (-.215, .10, .05), focale=66), 'mezzo': lambda: camera((.55, -1.35, 1.0), (.04, 0, .14), focale=58)}[n]()
        s.render.resolution_x, s.render.resolution_y = w, h; s.render.filepath = str(Path(uscita)/f'{n}.png'); t = time.time(); bpy.ops.render.render(write_still=True); print(f'VISTA {n} {time.time()-t:.1f} s'); opz('anteprime', '') and shutil.copy(s.render.filepath, opz('anteprime', '')); bpy.data.objects.remove(c)
        for o in cop: o.hide_render = False
        for o in prove: [bpy.data.objects.remove(q) for q in list(o.children_recursive)+[o]]
def video(uscita, da, a, passo=1):
    """Fotogrammi dell'apertura con EEVEE; la camera accompagna fino alla vista dall'alto."""
    s = bpy.context.scene; s.render.engine = 'BLENDER_EEVEE'; s.eevee.taa_render_samples = 32; s.eevee.use_raytracing = True; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.view_settings.exposure = .1
    s.render.resolution_x, s.render.resolution_y = 1280, 720; studio('tavolo'); bpy.data.objects['table'].scale = (3, 3, 1); c = camera((0, 0, 1), (0, 0, 0), focale=80); luce('fronte', (-.9, -2.2, 1.3), (0, 0, .25), 34, 1.4, (1, .97, .93)); None
    for m in bpy.data.materials:   # a questa distanza la trama sarebbe più fine di un pixel
        for q in (m.node_tree.nodes if m.node_tree else ()):
            if q.type == 'NORMAL_MAP': q.inputs['Strength'].default_value *= .3
    K = [(0, (.75, -2.25, 1.35), (.0, 0, .235)), (24, (.70, -1.95, 1.45), (.13, 0, .08)), (54, (.62, -1.75, 1.65), (.08, 0, .10)), (74, (.45, -1.55, 1.90), (.03, .0, .17)), (93, (.18, -.75, 2.45), (0, 0, .06)), (125, (0, -.02, 2.65), (.02, .01, .05))]; T = [k[0] for k in K]
    def tra(f, i): v = np.array([k[i] for k in K]); j = max(0, min(len(K)-2, int(np.searchsorted(T, f, 'right'))-1)); t = interno.dolce((f-T[j])/(T[j+1]-T[j])); return Vector((v[j]*(1-t)+v[j+1]*t).tolist())
    for f in range(da, a+1, passo):
        s.frame_set(f); p, m = tra(f, 1), tra(f, 2); c.location = p; c.rotation_euler = (m-p).to_track_quat('-Z', 'Y').to_euler(); s.render.filepath = str(Path(uscita)/f'f{f:04d}.png'); t = time.time(); bpy.ops.render.render(write_still=True); print(f'FOTOGRAMMA {f} {time.time()-t:.2f} s')
def controlla_vani():
    """Quanti punti dei gusci entrano nei vani interni e di quanto (mm)."""
    es = {}
    for n in ('front_shell', 'back_shell', 'padding'):
        o = bpy.data.objects[n]; v = np.empty(len(o.data.vertices)*3); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3); m = np.array(o.matrix_world); v = (v@m[:3, :3].T+m[:3, 3])*1000; v = np.c_[v[:, 0], v[:, 2], -v[:, 1]]
        for z in D['zones']:
            if z.get('external'): continue
            a, b = np.array(z['min'], float), np.array(z['max'], float); d = np.minimum(v-a, b-v).min(1)
            if 'upperLimitAbsXPlusY' in z: d = np.minimum(d, (z['upperLimitAbsXPlusY']-np.abs(v[:, 0])-v[:, 1])/math.sqrt(2))
            if (d > 0).any(): i = int(np.argmax(d)); es[f"{z['id']} / {n}"] = (int((d > 0).sum()), round(float(d.max()), 1), v[i].round().tolist())
    print('VANI', 'nessuno sconfinamento' if not es else es); return es
def misure():
    g = {}
    for o in bpy.data.objects:
        if o.type != 'MESH' or o.name in ('table', 'wall', 'fondale', 'foglie'): continue
        v = np.array([(o.matrix_world@Vector(c))[:] for c in o.bound_box])*1000; q = np.c_[v[:, 0], v[:, 2], -v[:, 1]]; a = 'corpo' if o.name.startswith(('front_shell', 'back_shell', 'pocket_side')) else 'tutto'
        for k in ({a, 'tutto'}): g.setdefault(k, []).append(q)
    for k, q in g.items(): q = np.vstack(q); print('MISURE', k, q.min(0).round(1).tolist(), q.max(0).round(1).tolist(), 'dimensioni', np.ptp(q, 0).round(1).tolist())
    V = 0.   # flusso lungo Z riferito al piano della cerniera: la fessura della zip non contribuisce
    for n in ('front_shell', 'back_shell'):
        me = bpy.data.objects[n].data; k = len(me.polygons); a, c, nn = np.empty(k), np.empty(k*3), np.empty(k*3); me.polygons.foreach_get('area', a); me.polygons.foreach_get('center', c); me.polygons.foreach_get('normal', nn); dz = ZC/1000 if n == 'back_shell' else 0
        V += float((a*(-c.reshape(-1, 3)[:, 1]-dz)*-nn.reshape(-1, 3)[:, 1]).sum())
    print(f'VOLUME esterno del corpo {V*1000:.1f} L')
    print('FACCE', sum(len(o.data.polygons)*(4**max([m.render_levels for m in o.modifiers if m.type == 'SUBSURF'] or [0])) for o in bpy.data.objects if o.type == 'MESH'))

if __name__ == '__main__':
    t = time.time(); svuota(); bag = costruisci(opz('tinta', 'salvia')); bpy.context.scene.frame_set(0); bpy.context.view_layer.update(); print(f'COSTRUITO {time.time()-t:.1f} s'); misure(); controlla_vani()
    if '--urti' in arg: t = time.time(); interno.urti(); print(f'  controllo {time.time()-t:.1f} s')
    u = opz('uscita', os.environ.get('ORVA_USCITA', str(APP/'rendering')))
    if '--video' in arg: da, a, q = [int(x) for x in opz('fotogrammi', '0,125,1').split(',')]; video(opz('video', ''), da, a, q)
    if '--salva' in arg: bpy.ops.file.pack_all()      # le trame viaggiano dentro il file
    if '--salva' in arg: bpy.ops.wm.save_as_mainfile(filepath=opz('salva', ''))
    v = opz('viste', ''); rendi(bag, v.split(','), u, int(opz('campioni', '64'))) if v else None

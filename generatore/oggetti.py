"""ORVA 28, accessori originali senza marchi. Ogni oggetto è centrato nella propria scatola di catalogo: X destra, Y alto, Z fronte, mm."""
import bpy, json, math
import numpy as np
from pathlib import Path
from types import SimpleNamespace
from mathutils import Matrix
g = None; MAT = {}
VISTE = ('catalogo', 'ottica', 'catalogo2', 'macro1', 'macro2', 'macro3', 'macro4')
def prepara(ns): global g; g = SimpleNamespace(**ns); MAT.clear()
C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)         # da mm (X, Y, Z) agli assi di Blender
rad = math.radians
def rot(asse, a): c, s = math.cos(rad(a)), math.sin(rad(a)); return {'x': np.array([[1, 0, 0], [0, c, -s], [0, s, c]]), 'y': np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]]), 'z': np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])}[asse]
SU = rot('x', -90)       # porta l'asse Z di costruzione su Y; (x, y, z) -> (x, z, -y)
GIU = rot('x', 90)
LATO = rot('y', 90)      # Z di costruzione su X
I3 = np.eye(3)

# ---------------------------------------------------------------- materiali
def mat(k):
    if k in MAT: return MAT[k]
    m = g.materiale; T = dict(
        magnesio=lambda: m('obj_body', (.012, .012, .013), .52, trama='grana', forza=1.6), pelle=lambda: m('obj_leather', (.013, .0125, .012), .60, trama='pelle', forza=1.0), gomma=lambda: m('obj_rubber', (.0125, .0125, .0125), .66, trama='grana', forza=.8),
        anodo=lambda: m('obj_barrel', (.010, .010, .011), .40, .35, trama='grana', forza=.8), nero=lambda: m('obj_black', (.004, .004, .004), .55), opaco=lambda: m('obj_flock', (.0022, .0022, .0024), .92),
        vetro=lambda: m('obj_glass', (1, 1, 1), .0, Transmission_Weight=1., IOR=1.5, Thin_Film_Thickness=145., Thin_Film_IOR=1.38), lente=lambda: m('obj_inner', (.004, .009, .009), .04, Coat_Weight=.6, Coat_Roughness=.02, Thin_Film_Thickness=520., Thin_Film_IOR=1.42),
        lucido=lambda: m('obj_screen', (.0035, .0038, .0045), .06, Coat_Weight=1., Coat_Roughness=.03), schermo=lambda: m('obj_panel', (.0065, .0072, .0085), .10, Coat_Weight=1., Coat_Roughness=.03), acciaio=lambda: m('obj_steel', (.62, .605, .58), .27, 1., trama='spazzolato'), cromo=lambda: m('obj_chrome', (.66, .65, .63), .16, 1.),
        bianco=lambda: m('obj_white', (.72, .72, .70), .6), rosso=lambda: m('obj_red', (.45, .02, .012), .5), vernice=lambda: m('obj_enamel', (.098, .128, .092), .46, trama='grana', forza=1.8, Coat_Weight=.12, Coat_Roughness=.4),
        grigio=lambda: m('obj_alu', (.135, .14, .152), .38, .92, trama='grana', forza=.5), argento=lambda: m('obj_frame', (.40, .405, .415), .30, .95, trama='grana', forza=.4), lino=lambda: m('obj_linen', (.43, .37, .275), .86, trama='fodera', forza=.8), pagine=lambda: m('obj_pages', (.70, .645, .53), .9, trama='pagine'),
        inchiostro=lambda: m('obj_ink', (.028, .046, .036), .62), cuoio=lambda: m('obj_hide', (.072, .028, .012), .48, trama='pelle', scala=1.25, forza=.65, Coat_Weight=.15, Coat_Roughness=.35), sabbiato=lambda: m('obj_silver', (.46, .455, .44), .36, .92, trama='grana', forza=.5), polimero=lambda: m('obj_polymer', (.62, .585, .51), .42, trama='grana', forza=.35), grafite=lambda: m('obj_graphite', (.020, .021, .023), .5, trama='grana', forza=.7), rame=lambda: m('obj_copper', (.55, .24, .11), .32, .95, trama='spazzolato'),
        scocca=lambda: m('obj_shellcase', (.022, .024, .026), .80, trama='nylon', forza=.9, lanugine=.03), nastro=lambda: m('obj_tape', (.012, .013, .012), .82, trama='cinghia', scala=2.0), tela=lambda: m('obj_canvas', (.30, .235, .145), .88, trama='fodera', scala=.72, forza=1.1, lanugine=.05, pieghe=1.6), ombrello=lambda: m('obj_canopy', (.010, .040, .047), .62, trama='nylon', scala=1.7, forza=.55), felpa=lambda: m('obj_fleece', (.205, .202, .198), .94, trama='maglia', lanugine=.22, pieghe=1.2), costina=lambda: m('obj_rib', (.18, .177, .173), .94, trama='maglia', lanugine=.2), interno=lambda: m('obj_fleece_in', (.105, .103, .10), .96, trama='maglia', scala=1.3, lanugine=.25), corda=lambda: m('obj_cord', (.68, .65, .58), .85, trama='cinghia', scala=2.2), cavo=lambda: m('obj_cable', (.55, .52, .455), .5),
        filo=lambda: m('obj_thread', (.55, .38, .20), .7), notte=lambda: m('obj_back', (.022, .040, .068), .34, trama='grana', forza=.35, Coat_Weight=.25, Coat_Roughness=.25))
    MAT[k] = T[k](); return MAT[k]

# ---------------------------------------------------------------- forme
def raccorda(P, chiuso=True, seg=6):
    """Polilinea (x, y, raggio) con angoli ad arco."""
    P = [tuple(map(float, p)) if len(p) == 3 else (float(p[0]), float(p[1]), 0.) for p in P]; o = []; n = len(P)
    for i, (x, y, r) in enumerate(P):
        p = np.array([x, y])
        if r <= 0 or (not chiuso and i in (0, n-1)): o.append(p); continue
        a, b = np.array(P[i-1][:2])-p, np.array(P[(i+1) % n][:2])-p; la, lb = np.linalg.norm(a), np.linalg.norm(b); a, b = a/la, b/lb; m = math.acos(float(np.clip(a@b, -1, 1)))/2
        if m > math.pi/2-.02: o.append(p); continue
        t = min(r/math.tan(m), la*.49, lb*.49); r = t*math.tan(m); c = p+(a+b)/np.linalg.norm(a+b)*r/math.sin(m); u, v = p+a*t-c, p+b*t-c; w = math.atan2(u[0]*v[1]-u[1]*v[0], u@v); k = max(2, int(math.ceil(seg*abs(w)/(math.pi/2))))
        for f in np.linspace(0, w, k+1): o.append(c+np.array([u[0]*math.cos(f)-u[1]*math.sin(f), u[0]*math.sin(f)+u[1]*math.cos(f)]))
    return np.array(o)
def rett(x0, x1, y0, y1, r, seg=6): r = r if isinstance(r, (tuple, list)) else (r,)*4; return raccorda([(x0, y0, r[0]), (x1, y0, r[1]), (x1, y1, r[2]), (x0, y1, r[3])], seg=seg)
def cerchio(r, n=48, c=(0, 0)): t = np.linspace(0, 2*math.pi, n, False); return np.c_[c[0]+r*np.cos(t), c[1]+r*np.sin(t)]
def rientro(c, d):
    e = np.roll(c, -1, 0)-c; e /= np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-9); n = np.c_[e[:, 1], -e[:, 0]]; m = np.roll(n, 1, 0); k = 1+(n*m).sum(1, keepdims=True); return c-(n+m)/np.maximum(k, .35)*d
class Pezzo:
    """Un solo oggetto con più materiali: poche chiamate di disegno nell'app."""
    def __init__(s): s.v, s.f, s.uv, s.mi, s.m, s.n = [], [], [], [], [], 0
    def agg(s, v, f, uv, m, R=I3, t=(0, 0, 0)):
        if m not in s.m: s.m.append(m)
        s.v.append(np.asarray(v, float)@R.T+np.asarray(t, float)); s.f += [tuple(int(i)+s.n for i in q) for q in f]; s.uv += [np.asarray(q, float) for q in uv]; s.mi += [s.m.index(m)]*len(f); s.n += len(v)
    def prisma(s, c, z0, z1, m, b0=0., b1=0., R=I3, t=(0, 0, 0), seg=4, tappi=(1, 1), mt=None, girauv=False):
        """Contorno antiorario c estruso fra z0 e z1, con spigoli raccordati b0 e b1."""
        a = np.linspace(0, math.pi/2, seg+1); righe = [(b0*(1-math.sin(q)), z0+b0*(1-math.cos(q))) for q in a] if b0 else [(0, z0)]; righe += [(b1*(1-math.cos(q)), z1-b1*(1-math.sin(q))) for q in a] if b1 else [(0, z1)]
        L = [np.c_[rientro(c, d) if d else c, np.full(len(c), z)] for d, z in righe]; n = len(c); arc = np.r_[0, np.cumsum(np.linalg.norm(np.roll(c, -1, 0)-c, axis=1))]; lz = np.r_[0, np.cumsum([math.hypot(righe[i+1][0]-righe[i][0], righe[i+1][1]-righe[i][1]) for i in range(len(righe)-1)])]
        f, uv = [], []
        for i in range(len(L)-1):
            for j in range(n): k = (j+1) % n; f.append((i*n+j, i*n+k, (i+1)*n+k, (i+1)*n+j)); uv.append([(arc[j], lz[i]), (arc[j+1], lz[i]), (arc[j+1], lz[i+1]), (arc[j], lz[i+1])])
        s.agg(np.vstack(L), f, uv, m, R, t); w = (lambda p: p[:, [1, 0]]) if girauv else (lambda p: p)
        if tappi[0]: q = L[0][::-1]; s.agg(q, [tuple(range(n))], [w(q[:, :2])], mt or m, R, t)
        if tappi[1]: s.agg(L[-1], [tuple(range(n))], [w(L[-1][:, :2])], mt or m, R, t)
    def tornio(s, p, m, n=96, R=I3, t=(0, 0, 0), coste=None, seg=4, interno=False):
        """Profilo (r, z, raggio) attorno a Z, dal basso verso l'alto. coste = (numero, profondità, z0, z1[, forma])."""
        q = raccorda(p, False, seg); 
        if coste:
            N, dep, z0, z1 = coste[:4]; n = N*6; e = min(1.2, (z1-z0)*.12); q = np.vstack([q]+[[(np.interp(z, q[:, 1], q[:, 0]), z)] for z in (z0, z0+e, z1-e, z1)]); q = q[np.argsort(q[:, 1], kind='stable')]
        a = np.linspace(0, 2*math.pi, n, False); r = np.maximum(q[:, 0], .01)[:, None]*np.ones(n); z = q[:, 1]
        if coste: onda = np.array([0, 0, .15, 1, 1, .15]) if len(coste) < 5 else np.array([0, .25, .75, 1, .75, .25]); w = np.clip(np.minimum(z-z0, z1-z)/e, 0, 1); r = r-dep*w[:, None]*(1-np.tile(onda, N))
        v = np.stack([r*np.cos(a), r*np.sin(a), z[:, None]*np.ones(n)], -1).reshape(-1, 3); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; ru = float(np.median(q[:, 0])) or 1.; u = np.linspace(0, 2*math.pi*ru, n+1); f, uv = [], []
        for i in range(len(q)-1):
            for j in range(n): k = (j+1) % n; h = (i*n+j, i*n+k, (i+1)*n+k, (i+1)*n+j); d = [(u[j], l[i]), (u[j+1], l[i]), (u[j+1], l[i+1]), (u[j], l[i+1])]; f.append(h[::-1] if interno else h); uv.append(d[::-1] if interno else d)
        s.agg(v, f, uv, m, R, t)
    def toro(s, r, k, m, R=I3, t=(0, 0, 0), n=32): a = np.linspace(-math.pi, math.pi, 13); s.tornio(np.c_[r+k*np.cos(a), k*np.sin(a)], m, n, R, t)
    def tubo(s, p, r, m, chiuso=True, n=8):
        p = np.asarray(p, float); d = (np.roll(p, -1, 0)-np.roll(p, 1, 0)) if chiuso else np.gradient(p, axis=0); d = g.norma(d); a = np.tile([0., 0, 1], (len(p), 1)); a[np.abs(d[:, 2]) > .95] = [1, 0, 0]; e = g.norma(np.cross(d, a)); h = np.cross(e, d); w = np.linspace(0, 2*math.pi, n, False)
        v = (p[:, None]+r*(e[:, None]*np.cos(w)[None, :, None]+h[:, None]*np.sin(w)[None, :, None])).reshape(-1, 3); K = len(p); f = [(i*n+j, i*n+(j+1) % n, ((i+1) % K)*n+(j+1) % n, ((i+1) % K)*n+j) for i in range(K if chiuso else K-1) for j in range(n)]
        s.agg(v, f, [np.array([(0, 0), (1, 0), (1, 1), (0, 1)]) for _ in f], m)
    def testo(s, x, alt, m, R=I3, t=(0, 0, 0), spes=.06, piega=None, corsivo=0., spazio=1.):
        """Caratteri Inter (licenza OFL inclusa in Blender). piega = raggio: ('c', r) sul cilindro, ('a', r) lungo una circonferenza."""
        f = Path(bpy.utils.system_resource('DATAFILES'))/'fonts'/'Inter.woff2'; c = bpy.data.curves.new('t', 'FONT'); c.font = next((k for k in bpy.data.fonts if k.filepath == str(f)), None) or bpy.data.fonts.load(str(f)); c.body = x; c.size = alt*1.38; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.resolution_u = 3; c.space_character = spazio
        o = bpy.data.objects.new('t', c); me = o.to_mesh(); v = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); F = [tuple(p.vertices) for p in me.polygons]; nz = [p.normal.z for p in me.polygons]; o.to_mesh_clear(); bpy.data.objects.remove(o); bpy.data.curves.remove(c)
        if not len(v): return
        F = [q if z > 0 else q[::-1] for q, z in zip(F, nz)]; v[:, 2] = spes
        if piega: k, r = piega; a = v[:, 0]/r; v = np.c_[(r+v[:, 2])*np.sin(a), v[:, 1], (r+v[:, 2])*np.cos(a)] if k == 'c' else np.c_[(r+v[:, 1])*np.sin(a), (r+v[:, 1])*np.cos(a), v[:, 2]]
        s.agg(v, F, [v[list(q), :2] for q in F], m, R, t)
    def crea(s, nome, padre, dim=None, mats=None, spigolo=38):
        v = np.vstack(s.v); a, b = v.min(0), v.max(0); d = np.array(dim or (1e6,)*3, float); fuori = np.maximum(b-d/2, -d/2-a)
        if fuori.max() > .06: print(f'  OGGETTO {nome}: fuori dalla scatola di {fuori.round(2)} mm')
        me = bpy.data.meshes.new(nome); me.from_pydata((v@C.T)/1000, [], s.f); [me.materials.append(k) for k in (mats or [mat(k) for k in s.m])]; me.polygons.foreach_set('material_index', np.array(s.mi, np.int32)); me.polygons.foreach_set('use_smooth', np.ones(len(s.f), bool)); l = me.uv_layers.new(name='mm'); l.data.foreach_set('uv', np.vstack(s.uv).astype(np.float32).ravel())
        me.update(); me.set_sharp_from_angle(angle=rad(spigolo)); o = bpy.data.objects.new(nome, me); bpy.context.scene.collection.objects.link(o); o.parent = padre; w = o.modifiers.new('normali', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 60
        if dim: print(f'  OGGETTO {nome}: {(b-a).round(1)} mm, {sum(len(f)-2 for f in s.f)} triangoli')
        return o

# ---------------------------------------------------------------- ottica comune a fotocamera e obiettivo
def ottica(p, z0, z1, R, R_, t=(0, 0, 0), scala=True):
    """Barilotto fra z0 (attacco) e z1 (lente frontale), raggio massimo R."""
    L = z1-z0; z = lambda f: z0+L*f; k = dict(R=R_, t=t)
    p.tornio([(R*.80, z0), (R*.84, z0, .4), (R*.88, z(.05), .8), (R*.90, z(.12), .5), (R*.90, z(.20)), (R*.885, z(.203)), (R*.885, z(.215))], 'anodo', 128, **k)
    p.tornio([(R*.885, z(.215)), (R*.955, z(.222), .5), (R*.955, z(.40), .5), (R*.90, z(.405)), (R*.90, z(.42))], 'gomma', coste=(84, 1.15, z(.232), z(.392)), **k)
    p.tornio([(R*.90, z(.42)), (R*.935, z(.425), .3), (R*.935, z(.545), .3), (R*.905, z(.55)), (R*.905, z(.56))], 'anodo', 128, **k)
    p.tornio([(R*.905, z(.56)), (R*.985, z(.568), .5), (R*.985, z(.82), .5), (R*.93, z(.826)), (R*.93, z(.836))], 'gomma', coste=(72, 1.3, z(.58), z(.81)), **k)
    p.tornio([(R*.93, z(.836)), (R*.965, z(.842), .4), (R, z(.875), 1.2), (R, z(.982), .9), (R*.985, z1, .5), (R*.94, z1, .5), (R*.925, z(.978), .3), (R*.915, z(.965))], 'anodo', 160, **k)
    # filettatura del filtro, cono interno, anello con le scritte
    f = [(R*.915, z(.965))]
    for i in range(5): f += [(R*.905, z(.96)-i*.75-.35), (R*.915, z(.96)-i*.75-.7)]
    zi = z(.96)-4.4; f += [(R*.89, zi, .3), (R*.66, zi-1.6, .3), (R*.64, zi-1.9)]; p.tornio(f, 'nero', 128, **k)
    p.testo('ORVA  28–70 mm  1:2.8–4', R*.075, 'bianco', R=R_, t=np.asarray(t)+R_@np.array([0, 0, zi-.30]), piega=('a', R*.775)); p.testo('Ø 67', R*.075, 'bianco', R=R_@rot('z', 180), t=np.asarray(t)+R_@np.array([0, 0, zi-.30]), piega=('a', R*.775))
    r0 = R*.64; zl = zi-1.9; a = np.linspace(0, 1, 14); p.tornio(np.c_[r0*(1-a), zl+R*.17*(1-(1-a)**2)], 'vetro', 96, **k)
    # tubo interno: anelli anti riflesso, seconda lente, diaframma
    q = [(r0, zl-.4)]
    for i in range(7): x = r0*(1-.055*i); q += [(x*.985, zl-2.2-i*2.6), (x*.945, zl-2.3-i*2.6), (x*.945, zl-2.9-i*2.6)]
    p.tornio(q, 'opaco', 72, interno=False, **k); zb = zl-2.9-6*2.6; rb = r0*(1-.055*6)*.945; p.tornio(np.c_[rb*(1-a), zb-1.2+rb*.30*(1-(1-a)**2)], 'lente', 72, **k)
    p.tornio([(r0*.80, zl-9.6), (r0*.785, zl-9.2), (r0*.77, zl-9.6)], 'anodo', 72, **k)
    if scala:
        for i, w in enumerate(('28', '35', '50', '70')): p.testo(w, R*.085, 'bianco', R=R_@rot('z', 24-i*16)@rot('x', -90)@rot('z', 180), t=np.asarray(t)+R_@np.array([0, 0, z(.485)]), piega=('c', R*.935), spes=.05)
        p.prisma(cerchio(.8, 16), R*.90-.1, R*.90+.10, 'bianco', R=R_@rot('x', -90), t=np.asarray(t)+R_@np.array([0, 0, z(.16)]))
def ghiera(p, x, z, r, y0, y1, m='anodo', N=44, segni=None):
    """Ghiera zigrinata con asse verticale."""
    p.tornio([(r*.93, y0), (r, y0+.6, .3), (r, y1-.4, .5), (r*.90, y1, .3), (r*.86, y1-.25, .2), (.0, y1-.25)], m, coste=(N, r*.055, y0+.9, y1-.9), R=SU, t=(x, 0, z))
    for i, c in enumerate(segni or ()): a = -i*360/len(segni); p.testo(c, 1.75, 'bianco', R=SU@rot('z', a), t=np.array([x, y1-.22, z])+SU@rot('z', a)@np.array([0, r*.66, 0]))
def pulsante(p, x, y, z, r, h, m, R=I3): p.tornio([(r, 0), (r, h, min(.5, h*.45)), (0, h)], m, 32, R=R, t=(x, y, z))

# ---------------------------------------------------------------- oggetti
def camera(padre):
    p = Pezzo(); B = -49.8      # base
    # pianta: corpo e impugnatura, estrusa verso l'alto (y della pianta = -Z)
    F = lambda d=0.: raccorda([(-66-d, 52+d, 7), (-66-d, -2-d, 13), (-40+d, -4-d, 12), (-31+d, 20-d, 12), (60, 20-d, 12), (66+d, 28, 8), (66+d, 52+d, 7)][::-1], seg=8)
    F_ = lambda d=0.: (lambda c: c if (c[:, 0]*np.roll(c[:, 1], -1)-np.roll(c[:, 0], -1)*c[:, 1]).sum() > 0 else c[::-1])(F(d))
    p.prisma(F_(), B, -43, 'magnesio', 1.6, .3, R=SU); p.prisma(F_(.55), -43, 8.5, 'pelle', .5, .5, R=SU, tappi=(1, 1)); p.prisma(F_(), 8.5, 23, 'magnesio', .3, 3.2, R=SU, seg=6)
    # mirino
    gob = raccorda([(-25, 18, 0), (33, 18, 0), (25, 39, 5), (20, 45.4, 4), (-12, 45.4, 4), (-17, 39, 5)], seg=6); p.prisma(gob, -53, -17.5, 'magnesio', 2.2, 3.4, seg=5)
    p.prisma(rett(-15, 23, 22, 42, 5), -58.4, -52, 'gomma', 1.6, .4); p.prisma(rett(-9, 17, 25.5, 38.5, 3), -58.9, -58.2, 'lucido', .3, 0)
    # slitta
    p.prisma(rett(-6, 14, 26, 45, 1), 45.2, 46.3, 'nero', 0, .3, R=SU)
    for x in (-6.0, 11.4): p.prisma(rett(x, x+2.6, 26, 45, .4), 46.2, 49.0, 'nero', 0, .3, R=SU); p.prisma(rett(x-(.0 if x < 0 else 1.6), x+(4.2 if x < 0 else 2.6), 26, 45, .4), 48.2, 49.4, 'acciaio', .2, .3, R=SU)
    for x, z in ((2, 34), (6, 34), (4, 38)): p.prisma(cerchio(.9, 14, (x, z)), 46.2, 46.5, 'cromo', R=SU)
    # comandi superiori
    ghiera(p, -37, -39, 9.6, 23, 31.5, segni=('P', 'A', 'S', 'M', '1', '2', '•')); ghiera(p, 46, -37, 10.2, 23, 29.5, segni=('0', '1', '2', '3', '−3', '−2', '−1')); ghiera(p, -56, -39, 6.4, 23, 28.5, N=30)
    p.tornio([(8.4, 22.6), (8.0, 24.6, .5), (6.3, 25.2, .3), (6.0, 24.2)], 'anodo', R=SU, t=(-53, 0, -8), coste=(30, .4, 22.9, 24.4)); p.tornio([(5.6, 23), (5.6, 26.6, .7), (0, 26.1)], 'cromo', 48, R=SU, t=(-53, 0, -8))
    pulsante(p, -39, 22.9, -20, 2.7, 1.1, 'nero', SU); pulsante(p, 31, 22.9, -29, 2.5, 1.0, 'nero', SU); pulsante(p, 60, 22.9, -27, 2.5, 1.0, 'rosso', SU)
    # frontale: attacco, sblocco, spia, attacchi della cinghia
    p.tornio([(33.5, -21), (33.5, -18.8, .6), (31.6, -17.8, .4), (29, -17.8)], 'magnesio', 128, t=(5, -12.5, 0)); p.tornio([(30.5, -18.5), (30.5, -16.6, .3), (28, -16.6)], 'acciaio', 128, t=(5, -12.5, 0))
    pulsante(p, 46.5, -24, -20.3, 5, 2.4, 'magnesio'); pulsante(p, -27, 15, -21, 2.6, 1.6, 'lente'); p.testo('ORVA', 3.6, 'bianco', t=(4, 30.5, -17.42), spazio=1.15)
    for s in (-1, 1): p.tornio([(3.2, 0), (3.2, 1.2, .3), (1.5, 1.6), (1.5, 2.6), (2.4, 3.0, .3), (0, 3.2)], 'cromo', 24, R=LATO if s > 0 else rot('y', -90), t=(66*s, 13, -36))
    # dorso
    p.prisma(rett(-46, 30, -41, 13, 2.5), -55.0, -52, 'magnesio', .8, 0); p.prisma(rett(-43, 27, -38, 10.5, 1.2), -55.35, -54.8, 'lucido', .25, 0); p.prisma(rett(-39.5, 23.5, -34, 8, .4), -55.42, -55.3, 'schermo')
    p.tornio([(9.5, 0), (9.5, 2.0, .6), (7.0, 2.2, .3), (6.6, 1.6), (0, 1.6)], 'anodo', R=rot('y', 180), t=(48, -16, -52), coste=(40, .5, .3, 1.7)); pulsante(p, 48, -16, -53.4, 3.6, 1.0, 'nero', rot('y', 180))
    for x, y in ((40, 4), (56, 4), (40, -35), (56, -35), (38, 16)): pulsante(p, x, y, -51.9, 2.5, 1.1, 'nero', rot('y', 180))
    p.prisma(rett(44, 65, 8, 21, 4), -55.5, -52.2, 'gomma', 1.6, 0)
    ottica(p, -17, 59.9, 36.2, I3, (5, -12.8, 0)); return p.crea('camera', padre, (140, 100, 120))
def lens(padre):
    p = Pezzo(); t = (0, 0, 0)
    p.tornio([(20, -59.9), (29.5, -59.9, .5), (29.5, -56.5, .3), (31, -56.3, .3), (31, -53.5)], 'acciaio', 96, R=SU); p.tornio([(20, -59.7), (19.4, -52), (.0, -52)], 'opaco', 48, R=SU); p.tornio([(31, -54), (34.5, -53.6, .5), (34.5, -50)], 'anodo', 96, R=SU)
    ottica(p, -52, 59.9, 39.9, SU@rot('z', 180)); p.prisma(rett(-4.5, 4.5, -46, -34, 1.5), 35.3, 37.1, 'magnesio', 0, .5); p.prisma(rett(-1.7, 1.7, -42.5, -37.5, 1.2), 36.9, 38.0, 'nero', 0, .4); return p.crea('lens', padre, (80, 120, 80))
def bottle(padre):
    p = Pezzo(); r = 39.9
    p.tornio([(0, -129.2), (33, -129.2, .5), (34, -129.9, .5), (36.6, -129.9, .8), (37.4, -127.5, .6), (37.4, -126.6)], 'acciaio', 128, R=SU)
    s = [(math.cos(a), math.sin(a)) for a in np.linspace(0, 1.18, 16)]; P = [(37.4, -126.8), (r-.7, -125.6, 1.5), (r, -121, 4), (r, 45)]
    k = np.linspace(0, 1, 26)[1:]; w = k*k*(3-2*k); P += [(r+(23.2-r)*x, 45+42*y) for x, y in zip(w, k)]+[(23.2, 91), (22.7, 93.2, .5), (21.5, 93.4)]; p.tornio(P, 'vernice', 160, R=SU)
    p.tornio([(21.5, 93.2), (22.4, 93.8, .2), (22.4, 95.3, .2), (21.2, 95.6)], 'acciaio', 128, R=SU); p.tornio([(21, 95), (21, 97)], 'opaco', 96, R=SU)
    p.tornio([(21, 96.4), (24.1, 96.4, .5), (24.1, 102.0, .3), (23.7, 102.3, .1), (23.7, 103.1, .1), (24.1, 103.4, .3), (24.1, 128.0, 1.7), (19, 129.6, 6), (0, 129.9)], 'acciaio', 160, R=SU, seg=8)
    p.testo('ORVA', 5, 'bianco', R=I3, t=(0, -96, 0), piega=('c', r), spazio=1.25, spes=.04); return p.crea('bottle', padre, (80, 260, 80))
def book(padre):
    """Cartonato in tela: in piedi u = larghezza 150, w = altezza 210; disteso con il dorso in alto."""
    p = Pezzo(); G = rot('z', -90); T = np.array([-105., 75., 0]); Q = SU          # costruzione: (u, z) estruso lungo w
    base = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1]], float); K = base@np.array([[1, 0, 0], [0, 0, 1], [0, 1, 0]], float); K = K*1.; flip = np.linalg.det(K) < 0
    def lungo(c, w0, w1, m, b=0., **k):      # contorno in (u, z)
        c = np.asarray(c, float); c = np.c_[c[:, 0], -c[:, 1]]; a = (c[:, 0]*np.roll(c[:, 1], -1)-np.roll(c[:, 0], -1)*c[:, 1]).sum(); p.prisma(c if a > 0 else c[::-1], w0, w1, m, b, b, R=G@SU, t=T, **k)
    h = 14.6; sp = 2.7
    for s in (-1, 1): lungo(raccorda([(8.5, s*h, .8), (149.9, s*h, .8), (149.9, s*(h-sp), .8), (8.5, s*(h-sp), .8)], seg=4), .1, 209.9, 'lino', .8, seg=3)
    a = np.linspace(-1, 1, 25); est = [(4.6-4.5*math.sqrt(max(0, 1-x*x*.96)), x*(h-1.7)) for x in a]; giun = [(6.2, h-3.3), (7.6, h-3.1), (9.5, h-1.6)]; e = np.array([(9.5, -(h-1.6)), (7.6, -(h-3.1)), (6.2, -(h-3.3))]+est+giun); d = np.gradient(e, axis=0); n = np.c_[d[:, 1], -d[:, 0]]; n /= np.linalg.norm(n, axis=1, keepdims=True); lungo(np.vstack([e, (e+n*1.3)[::-1]]), .1, 209.9, 'lino', .4, seg=2)
    zb = h-sp; b = np.linspace(-1, 1, 17); blocco = [(5.6-2.6*math.sqrt(max(0, 1-x*x)), x*(zb-.1)) for x in b]+[(146.2-3.0*math.sqrt(max(0, 1-x*x)), x*(zb-.1)) for x in b[::-1]]; lungo(blocco, 3.2, 206.8, 'pagine', girauv=True)
    for w in (3.1, 206.9): q = np.array([(3.6+1.4*0-2.2*math.sqrt(max(0, 1-x*x)), x*(zb-1), w) for x in np.linspace(-.95, .95, 20)]); p.tubo((np.c_[q[:, 0], -q[:, 1], q[:, 2]]@(G@SU).T)+T, 1.0, 'cuoio', False)
    X = lambda u, w: G@np.array([u, w, 0.])+T+np.array([0, 0, h])
    p.testo('LUCE\nDEL\nMATTINO', 13.5, 'inchiostro', R=G, t=X(79, 158), spes=.03, spazio=1.04)
    c = np.array([cerchio(1, 72)[i]*17 for i in range(72)]); p.tubo(np.c_[c, np.zeros(72)]@G.T+X(79, 74), .42, 'inchiostro', n=6)
    for i, l in enumerate((52, 62, 52)): p.prisma(rett(-l/2, l/2, -.42, .42, .4), -.02, .12, 'inchiostro', R=G, t=X(79, 74-i*5))
    p.testo('LUCE DEL MATTINO', 5.0, 'inchiostro', R=G@rot('y', -90)@rot('z', -90), t=G@np.array([.1, 118., 0])+T, spes=.10); return p.crea('book', padre, (210, 150, 30))
# ---------------------------------------------------------------- superfici morbide, nastri, cuciture
class Morbido:
    """Scatola dagli spigoli raccordati (raggi per asse) con uno spostamento lungo la normale; q è un punto della scatola piena."""
    def __init__(s, dim, r, c=(0, 0, 0), sposta=None, giro=0., dopo=None): s.dopo = dopo; s.h = np.asarray(dim, float)/2; s.r = np.minimum(np.asarray(r, float)*np.ones(3), s.h*.999); s.c = np.asarray(c, float); s.f = sposta; s.G = rot('z', giro)
    def __call__(s, q):
        q = np.atleast_2d(np.asarray(q, float)); i = np.clip(q, -(s.h-s.r), s.h-s.r); d = (q-i)/s.r; d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9); v = i+d*s.r; n = d/s.r; n /= np.linalg.norm(n, axis=1, keepdims=True)
        if s.f is not None: v = v+n*np.asarray(s.f(v, n))[:, None]
        if s.dopo is not None: v = s.dopo(v)
        return v@s.G.T+s.c, n@s.G.T
    def asse(s, k, passo, seg=6): h, r = s.h[k], s.r[k]; m = max(1, int(round(2*(h-r)/passo))); t = np.tan(np.linspace(0, math.pi/4, seg+1))[1:]; a = np.r_[np.linspace(-(h-r), h-r, m+1), h-r+r*t]; a = np.r_[-(h-r)-r*t[::-1], a]; arco = np.where(np.abs(a) <= h-r, a, np.sign(a)*(h-r+r*np.arctan((np.abs(a)-(h-r))/r))); return a, arco
    def in_pezzo(s, p, m, passo=5., seg=6, dove=None, sotto=True):
        A = [s.asse(k, passo, seg) for k in range(3)]; ids, V, F, U = {}, [], [], []
        def vert(q):
            k = tuple(np.round(q, 4))
            if k not in ids: ids[k] = len(V); V.append(q)
            return ids[k]
        for k in range(3):
            i, j = (k+1) % 3, (k+2) % 3; (ai, ui), (aj, uj) = A[i], A[j]
            for sg in (-1, 1) if sotto or k != 2 else (1,):
                def pt(a, b): q = [0., 0., 0.]; q[k], q[i], q[j] = sg*s.h[k], ai[a], aj[b]; return vert(q)
                for a in range(len(ai)-1):
                    for b in range(len(aj)-1):
                        t = [(a, b), (a+1, b), (a+1, b+1), (a, b+1)]; t = t if sg > 0 else t[::-1]; F.append([pt(*x) for x in t]); uv = np.array([(ui[x], uj[y]) for x, y in t]); U.append(uv if k == 2 else uv[:, ::-1] if k == 1 else uv+[0, 40.])
        v, _ = s(np.array(V)); F = np.array(F)
        if dove is None: p.agg(v, F, U, m); return
        lab = np.array([dove(c) for c in np.array(V)[F].mean(1)])
        for q in sorted(set(lab.tolist())-{''}): k = np.flatnonzero(lab == q); u, inv = np.unique(F[k], return_inverse=True); p.agg(v[u], inv.reshape(-1, 4), [U[x] for x in k], q)
def rum(v, scala, seme=0., ottave=2):
    from mathutils import noise, Vector
    sc = np.asarray(scala, float)*np.ones(3); return np.array([noise.fractal(Vector((a/sc[0]+seme, b/sc[1]-seme*.7, c/sc[2]+seme*1.3)), 1., 2., ottave) for a, b, c in v])
def cresta(v, scala, seme=0.): return np.exp(-np.abs(rum(v, scala, seme, 1))*7)
def telaio_curva(c, nrm, chiuso=False): c = np.asarray(c, float); T = g.norma((np.roll(c, -1, 0)-np.roll(c, 1, 0)) if chiuso else np.gradient(c, axis=0)); L = g.norma(np.cross(T, nrm)); return c, T, L, np.cross(L, T)
def fascia(p, c, nrm, w, h, m, chiuso=False, r=.35):
    """Nastro di larghezza w e spessore h lungo la curva c."""
    c, T, L, N = telaio_curva(c, nrm, chiuso); z = rett(-w/2, w/2, 0, h, min(r, h*.45), 2); k = len(z); v = (c[:, None]+L[:, None]*z[None, :, :1]+N[:, None]*z[None, :, 1:]).reshape(-1, 3); n = len(c); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([c, c[:1]]), axis=0), axis=1))]; a = np.r_[0, np.cumsum(np.linalg.norm(np.roll(z, -1, 0)-z, axis=1))]; F, U = [], []
    for i in range(n if chiuso else n-1):
        for j in range(k): x, y = (i+1) % n, (j+1) % k; F.append((i*k+j, x*k+j, x*k+y, i*k+y)); U.append([(s[i], a[j]), (s[i+1], a[j]), (s[i+1], a[j+1]), (s[i], a[j+1])])
    if not chiuso: F += [tuple(range(k)), tuple(range((n-1)*k, n*k))[::-1]]; U += [z, z[::-1]]
    p.agg(v, F, U, m)
def grani(p, c, nrm, passo, dim, m, alterna=0., alza=0., chiuso=False):
    """Piccoli blocchi smussati a passo costante: denti delle zip e punti di cucitura. dim = lungo, largo, alto."""
    q = np.vstack([c, c[:1]]) if chiuso else np.asarray(c, float); nn = np.broadcast_to(np.asarray(nrm, float), np.shape(c)); nn = np.vstack([nn, nn[:1]]) if chiuso else nn; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; t = np.arange(passo/2, s[-1]-passo*.3, passo); I = lambda a: np.stack([np.interp(t, s, a[:, k]) for k in range(3)], 1); q, T, L, N = telaio_curva(I(q), g.norma(I(nn)))
    b = np.array([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0), (-.72, -.72, 1), (.72, -.72, 1), (.72, .72, 1), (-.72, .72, 1)], float)*[dim[0]/2, dim[1]/2, dim[2]]; l = np.where(np.arange(len(q)) % 2, 1, -1)*alterna; v = q[:, None]+L[:, None]*l[:, None, None]+N[:, None]*(b[None, :, 2:]+alza)+T[:, None]*b[None, :, :1]+L[:, None]*b[None, :, 1:2]
    f = [(4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]; F = [tuple(x+8*i for x in y) for i in range(len(q)) for y in f]; p.agg(v.reshape(-1, 3), F, [np.array([(0, 0), (1, 0), (1, 1), (0, 1)])]*len(F), m)
def lampo(p, c, nrm, chiuso=False, w=13., cursore=.5, tiretto='cuoio', giu=None):
    """Zip completa: nastro, denti alternati, cursore con tiretto."""
    fascia(p, c, nrm, w, .9, 'nastro', chiuso); nn = np.broadcast_to(np.asarray(nrm, float), np.shape(c)); grani(p, c, nn, 1.55, (1.15, 3.0, 1.15), 'anodo', .75, .8, chiuso); c, T, L, N = telaio_curva(c, nn, chiuso); i = int(len(c)*cursore); R = np.stack([L[i], T[i], N[i]], 1); R = R if np.linalg.det(R) > 0 else R*[-1, 1, 1]
    p.prisma(raccorda([(-3.6, -6, 1.5), (3.6, -6, 1.5), (4.6, 5, 2), (-4.6, 5, 2)]), 1.0, 4.0, 'acciaio', .3, .9, R=R, t=c[i], seg=3); p.prisma(rett(-1.5, 1.5, -4, 3, .8), 3.8, 5.2, 'acciaio', 0, .5, R=R, t=c[i])
    d = g.norma(np.asarray(giu if giu is not None else -T[i], float)[None])[0]; e = np.cross(d, N[i]); e = g.norma(e[None])[0]; Q = np.stack([e, d, np.cross(e, d)], 1); s = np.sign(Q[:, 2]@N[i]); Q = Q*[s, 1, s]; b = c[i]+N[i]*4.4
    p.tubo(np.array([b+Q@np.array([2.6*math.cos(a), 2.2+3.4*math.sin(a), .2]) for a in np.linspace(0, 2*math.pi, 20, False)]), .55, 'acciaio', n=6); p.prisma(rett(-3.4, 3.4, 4.2, 25, (1.2, 1.2, 3.2, 3.2)), -.7, 1.0, tiretto, .4, .5, R=Q, t=b, seg=2)
def telaio(p, w, h, r, z0, z1, m, b): p.prisma(rett(-w/2, w/2, -h/2, h/2, r, 12), z0, z1, m, b, b, seg=5)
def phone(padre):
    """Il dorso con le lenti guarda +Z: appoggiato con lo schermo verso il basso."""
    p = Pezzo(); w, h = 159.8, 74.8; telaio(p, w, h, 12, -3.7, 2.6, 'argento', 1.5); p.prisma(rett(-w/2+1.1, w/2-1.1, -h/2+1.1, h/2-1.1, 11, 12), 2.2, 2.95, 'notte', 0, .6); p.prisma(rett(-w/2+1.1, w/2-1.1, -h/2+1.1, h/2-1.1, 11, 12), -4.0, -3.3, 'lucido', .5, 0); p.prisma(rett(-w/2+3.4, w/2-3.4, -h/2+3.4, h/2-3.4, 8.5, 10), -4.0, -3.98, 'schermo')
    p.prisma(rett(-w/2+6, -w/2+42, -h/2+31, h/2-6, 11, 10), 2.8, 3.55, 'notte', 0, .5, seg=5)
    for x, y in ((-64, 21.5), (-46.5, 21.5), (-55, 5.5)): p.tornio([(7.1, 3.4), (7.1, 3.95, .25), (6.0, 3.98), (5.9, 3.75)], 'argento', 64, t=(x, y, 0)); p.tornio([(5.95, 3.7), (3.6, 3.62), (3.4, 3.3)], 'nero', 48, t=(x, y, 0)); p.tornio([(3.5, 3.35), (2.5, 3.55), (1.2, 3.66), (0, 3.7)], 'lente', 40, t=(x, y, 0)); p.tornio([(6.0, 3.88), (0, 3.90)], 'vetro', 48, t=(x, y, 0))
    pulsante(p, -43.6, 7.5, 3.4, 1.9, .35, 'bianco')
    for a, b in ((-38, -28), (-24, -14), (20, 34)): p.prisma(rett(a, b, -1.6, .6, 1), 37.2, 37.5-.1, 'argento', 0, .2, R=SU)
    p.prisma(rett(-4.4, 4.4, -2.0, .9, 1.4), 79.82, 79.88, 'nero', R=LATO@rot('z', 90)); 
    for s in (-1, 1):
        for i in range(5): p.prisma(cerchio(.75, 12, (s*(11+i*3), -.5)), 79.82, 79.88, 'nero', R=LATO@rot('z', 90))
    return p.crea('phone', padre, (160, 75, 8))
def glasses(padre):
    """Custodia rigida a conchiglia in cuoio, cucita a sella."""
    p = Pezzo(); q = rett(-84.6, 84.6, -34.6, 34.6, 27, 14); p.prisma(q, -24.9, 2.2, 'cuoio', 21, 1.1, seg=12); p.prisma(q, 3.0, 24.9, 'cuoio', 1.1, 19, seg=12); p.prisma(rientro(q, 1.6), 1.5, 3.6, 'opaco')
    for z in (-1.6, 6.8):
        c = rientro(q, -.12); l = np.r_[0, np.cumsum(np.linalg.norm(np.roll(c, -1, 0)-c, axis=1))]; n = int(l[-1]/4.6); cc = np.vstack([c, c[:1]])
        for i in range(n): u = (np.linspace(0, 3.2, 5)+i*l[-1]/n) % l[-1]; b = np.c_[np.interp(u, l, cc[:, 0]), np.interp(u, l, cc[:, 1]), z+np.array([-.25, -.1, 0, .1, .25])]; p.tubo(b*np.array([.998, .996, 1]), .36, 'filo', False, 6)
    p.testo('ORVA', 5, 'filo', t=(0, 0, 24.86), spes=.03, spazio=1.3); return p.crea('glasses', padre, (170, 70, 50))
def laptop16(padre):
    p = Pezzo(); w, h = 354.7, 249.7; q = rett(-w/2, w/2, -h/2, h/2, 12, 12); p.prisma(q, -7.9, 2.6, 'grigio', 3.4, .7, seg=6); p.prisma(rientro(q, 1.2), 2.4, 3.5, 'nero'); p.prisma(q, 3.3, 8.9, 'grigio', .6, 2.4, seg=6)
    p.prisma(rett(-128, 128, -2.8, 1.8, 1.5), 124.0, 124.88, 'nero', R=SU)
    p.prisma(rett(-32, 32, -2.6, -1.2, .6), 124.0, 124.88, 'nero', R=GIU)
    for s, L in ((-1, ((-70, 9), (-52, 9), (-88, 4))), (1, ((-70, 9), (-48, 15)))):
        for y, l in L: c = rett(-l/2, l/2, -1.45, 1.45, 1.4) if l > 5 else cerchio(1.75, 24); p.prisma(c, 177.0, 177.45, 'nero', R=(LATO if s > 0 else rot('y', -90))@rot('z', 90), t=(0, -y, -2.2)); p.prisma(rientro(c, .6), 177.2, 177.48, 'cromo' if l > 5 else 'opaco', R=(LATO if s > 0 else rot('y', -90))@rot('z', 90), t=(0, -y, -2.2))
    for x in (-150, 150):
        for y in (-100, 100): p.tornio([(6.5, 7.5), (6.2, 8.9, .5), (0, 8.95)], 'gomma', 32, R=rot('y', 180), t=(x, y, 0))
    return p.crea('laptop16', padre, (355, 250, 18))
def tablet(padre):
    p = Pezzo(); w, h = 249.8, 179.8; telaio(p, w, h, 14, -3.45, 2.9, 'argento', 1.3); p.prisma(rett(-w/2+1, w/2-1, -h/2+1, h/2-1, 13, 12), 2.6, 3.45, 'lucido', 0, .5); p.prisma(rett(-w/2+9, w/2-9, -h/2+9, h/2-9, 5, 8), 3.44, 3.47, 'schermo'); pulsante(p, 0, h/2-5, 3.44, 1.3, .03, 'lente'); pulsante(p, -w/2+5, 0, 3.44, 1.3, .03, 'lente')
    for a, b in ((-112, -98), (-92, -78)): p.prisma(rett(a, b, -1, 1, .9), 89.6, 89.99, 'argento', 0, .2, R=SU)
    p.prisma(rett(-4.4, 4.4, -1.4, 1.4, 1.3), 124.7, 124.95, 'nero', R=LATO@rot('z', 90)); return p.crea('tablet', padre, (250, 180, 7))
def laptop13(padre):
    """Ultraportatile chiuso, alluminio chiaro."""
    p = Pezzo(); w, h = 299.7, 209.7; q = rett(-w/2, w/2, -h/2, h/2, 11, 12); p.prisma(q, -6.5, 2.0, 'sabbiato', 3.0, .6, seg=6); p.prisma(rientro(q, 1.1), 1.8, 2.9, 'nero'); p.prisma(q, 2.7, 7.4, 'sabbiato', .5, 2.0, seg=6)
    p.prisma(rett(-104, 104, -2.4, 1.5, 1.3), 104.0, 104.88, 'nero', R=SU); p.prisma(rett(-27, 27, -2.2, -1.0, .55), 104.0, 104.88, 'nero', R=GIU)
    for s, L in ((-1, ((-58, 9), (-43, 9))), (1, ((-58, 9), (-42, 4)))):
        for y, l in L: c = rett(-l/2, l/2, -1.4, 1.4, 1.35) if l > 5 else cerchio(1.75, 24); R = (LATO if s > 0 else rot('y', -90))@rot('z', 90); p.prisma(c, 149.5, 149.92, 'nero', R=R, t=(0, -y, -2.0)); p.prisma(rientro(c, .6), 149.7, 149.95, 'cromo' if l > 5 else 'opaco', R=R, t=(0, -y, -2.0))
    p.testo('ORVA', 7, 'acciaio', t=(0, 0, 7.4), spes=.03, spazio=1.35)
    for x in (-125, 125):
        for y in (-84, 84): p.tornio([(6, 6.2), (5.7, 7.4, .5), (0, 7.45)], 'gomma', 32, R=rot('y', 180), t=(x, y, 0))
    return p.crea('laptop13', padre, (300, 210, 15))
def headset(padre):
    """Custodia rigida per cuffie: due gusci rivestiti, zip sul bordo, maniglia a nastro."""
    p = Pezzo(); q = rett(-108.6, 108.6, -93.6, 90.6, (66, 66, 84, 84), 16)
    for s in (1, -1): R = I3 if s > 0 else rot('y', 180); p.prisma(q, 5.2, 39.2, 'scocca', .6, 25, R=R, seg=14); p.tubo(np.c_[rientro(q, .1), np.full(len(q), 0)]@np.eye(3)+[0, 0, s*5.4], 1.25, 'gomma'); k = rientro(q, 31); p.tubo(np.c_[k, np.full(len(k), s*39.2)], .7, 'gomma')
    p.prisma(rientro(q, 1.7), -5.6, 5.6, 'opaco', tappi=(0, 0)); c = g.ricampiona(rientro(q, 1.7), 420)[0]; e = np.roll(c, -1, 0)-np.roll(c, 1, 0); n = g.norma(np.c_[e[:, 1], -e[:, 0], np.zeros(len(c))]); C3 = np.c_[c, np.zeros(len(c))]; i = int(np.argmin(np.abs(c[:, 0]-70)+(c[:, 1] < 0)*900))
    grani(p, C3, n, 1.55, (1.15, 3.0, 1.0), 'anodo', .75, .75, True); fascia(p, C3, n, 10.4, .8, 'nastro', True)
    R = np.stack([np.cross(e3 := g.norma(np.r_[e[i], 0.][None])[0], n[i]), e3, n[i]], 1); p.prisma(rett(-4.2, 4.2, -6, 6, 1.8), .8, 2.4, 'acciaio', .2, .7, R=R, t=C3[i], seg=3); p.prisma(rett(-3.2, 3.2, -24, -4, (3, 3, 1, 1)), 2.0, 3.4, 'cuoio', .3, .5, R=R, t=C3[i]-n[i]*1.6, seg=2)
    t = np.linspace(-1, 1, 40); fascia(p, np.c_[t*30, 90.4+3.6*(1-t**4)**.7, np.zeros(40)], np.tile([0, 1., 0], (40, 1)), 15, 1.3-.4, 'nastro')
    # simbolo in rilievo: archetto e padiglioni
    a = np.linspace(rad(-8), rad(188), 44); p.tubo(np.c_[17*np.cos(a), 5+17*np.sin(a), np.full(44, 39.2)], .7, 'gomma', False, 6)
    for x in (-17, 17): p.prisma(rett(x-3.6, x+3.6, -10, 5, 3.4), 39.0, 39.9, 'gomma', 0, .4)
    p.testo('ORVA', 4.6, 'rame', t=(0, -22, 39.2), spes=.06, spazio=1.5); return p.crea('headset', padre, (220, 190, 80))
def presa_c(p, R, t, m='acciaio'): c = rett(-4.5, 4.5, -1.6, 1.6, 1.55, 6); p.prisma(rientro(c, -.35), -.1, .10, m, 0, .05, R=R, t=t); p.prisma(c, .02, .14, 'opaco', R=R, t=t); p.prisma(rett(-3.2, 3.2, -.35, .35, .2), .1, .16, 'cromo', R=R, t=t)
def power(padre):
    """Batteria da viaggio: scocca opaca grafite, fascia in rame, quattro spie."""
    p = Pezzo(); q = rett(-69.7, 69.5, -34.8, 34.8, 13, 12); telaio(p, 139.4, 69.6, 13, -9.9, 9.9, 'grafite', 4.6); p.prisma(rientro(q, -.05), -1.1, 1.1, 'rame', .2, .2, tappi=(0, 0))
    R = LATO@rot('z', 90)
    for y in (-14, 0): presa_c(p, R, (69.75, y, 0))
    p.prisma(rett(-6.6, 6.6, -2.7, 2.7, .5), -.1, .1, 'acciaio', R=R, t=(69.75, 17, 0)); p.prisma(rett(-6.0, 6.0, -2.2, 2.2, .3), .02, .14, 'opaco', R=R, t=(69.75, 17, 0)); p.prisma(rett(-5.4, 5.4, -.2, 1.5, .2), .1, .17, 'bianco', R=R, t=(69.75, 17, 0))
    pulsante(p, 52, 24, 9.75, 4.2, .2, 'gomma'); p.toro(4.4, .16, 'rame', t=(52, 24, 9.86), n=40)
    for i in range(4): p.prisma(cerchio(.95, 18, (22+i*5.5, 24)), 9.84, 9.94, 'bianco' if i < 3 else 'nero')
    p.testo('ORVA', 7.5, 'rame', t=(-46, 22.5, 9.9), spes=.03, spazio=1.3); p.testo('20 000 mAh  ·  74 Wh', 3.1, 'bianco', t=(-37.5, -26, 9.9), spes=.03); return p.crea('power', padre, (140, 70, 20))
def charger(padre):
    """Alimentatore con il suo cavo avvolto e fermato da una fascetta."""
    p = Pezzo(); b = 30.6; p.prisma(rett(-b, b, -b, b, 11, 12), -14.8, 7.6, 'polimero', 4, 3.4, seg=7); K = 9; N = 900; t = np.linspace(0, K, N); st = 4.35; strato = np.clip(np.floor(t/3), 0, 2); dentro = t/3-strato; off = 2.2+4.25*(strato+g.liscio(.90, 1., dentro)*(strato < 2)); ziz = np.where(strato % 2 == 0, dentro, 1-dentro); z = -11.6+st*3*ziz; z = g.ammorbidisci(np.c_[z, z, z], 6)[:, 0]
    B = g.ricampiona(rett(-b, b, -b, b, 11, 14), 720)[0]; e = np.roll(B, -1, 0)-np.roll(B, 1, 0); n = g.norma(np.c_[e[:, 1], -e[:, 0], np.zeros(720)])[:, :2]; f = (t+.62) % 1*720; J = lambda a: np.stack([np.interp(f, np.arange(721), np.r_[a[:, k], a[0, k]]) for k in (0, 1)], 1); c = np.c_[J(B)+J(n)*off[:, None], z]
    # il capo libero sale sulla faccia e finisce con il connettore
    d = g.norma((c[-1]-c[-4])[None])[0]; P = np.array([c[-1], c[-1]+d*9+[0, 0, 5.0], [-20, 36.5, 11.2], [-13, 24, 11.4], [-13, 14, 11.3]]); u = np.linspace(0, 1, 60)[:, None]; from mathutils import Vector
    pt = [Vector(x) for x in P]; cam = []; ext = [pt[0]*2-pt[1]]+pt+[pt[-1]*2-pt[-2]]
    for i in range(1, len(ext)-2): cam += [(.5*((2*ext[i])+(ext[i+1]-ext[i-1])*s+(2*ext[i-1]-5*ext[i]+4*ext[i+1]-ext[i+2])*s*s+(3*ext[i]-ext[i-1]-3*ext[i+1]+ext[i+2])*s**3))[:] for s in np.linspace(0, 1, 14, False)]
    p.tubo(np.vstack([c, np.array(cam)[1:], P[-1:]]), 2.05, 'cavo', False, 10); R = GIU; T = np.array([-13, 0, 11.35])
    p.tornio([(2.1, 0), (2.9, .8, .4), (2.7, 9, .5), (2.2, 9.4)], 'cavo', 24, R=R, t=T+[0, 16, 0]); p.prisma(rett(-5.6, 5.6, -3.05, 3.05, 2.6, 8), -8, 11, 'sabbiato', .8, .8, R=R, t=T); p.prisma(rett(-4.1, 4.1, -1.2, 1.2, 1.15, 6), 10.8, 17.4, 'cromo', 0, .3, R=R, t=T); p.prisma(rett(-3.4, 3.4, -.6, .6, .5), 17.2, 17.5, 'opaco', R=R, t=T)
    r = rett(30.9, 44.2, -14.2, 4.0, 4, 6); fascia(p, np.c_[r[:, 0], np.full(len(r), -8.), r[:, 1]][::-1], g.norma(np.c_[r[:, 0]-37.7, np.zeros(len(r)), r[:, 1]+5.0])[::-1], 11, .55, 'nastro', True)
    p.testo('100 W', 6.4, 'inchiostro', t=(14.5, 9, 7.6), spes=.04); p.testo('USB-C', 3.2, 'inchiostro', t=(14.5, 1, 7.6), spes=.04); p.testo('ORVA', 3.6, 'inchiostro', t=(14.5, -20, 7.6), spes=.04, spazio=1.3)
    for x in (-9.5, 9.5): p.prisma(rett(x-3.2, x+3.2, -17, 20, 3), -14.95, -14.6, 'opaco'); p.prisma(rett(x-2, x+2, -14, 18, 1.9), -14.99, -14.7, 'cromo')
    return p.crea('charger', padre, (90, 90, 30))
def umbrella(padre):
    """Ombrello pieghevole chiuso: telo avvolto a spicchi, laccio, impugnatura opaca con cordino."""
    p = Pezzo(); nz, nt = 50, 8*22; Z = np.linspace(-113, 62, nz); a0 = np.linspace(0, 2*math.pi, nt+1); R0 = np.interp(Z, [-113, -108, -90, -30, -22, -14, 30, 54, 62], [15.5, 19, 23.0, 23.6, 22.0, 23.6, 23.9, 21.6, 17.5]); V = []
    for i, z in enumerate(Z):
        w = np.r_[np.tile(np.arange(22)/22, 8), 0]; piega = np.sin(np.clip(w/.93, 0, 1)*math.pi/2)**.7*(w < .94); a = a0-.16*2*math.pi*(z+113)/175; r = R0[i]*(.835+.165*piega)+.55*np.sin(3*a+z*.05)*np.sin(z*.09+a)-.2; r = np.minimum(r, 24.6); V.append(np.c_[r*np.cos(a), r*np.sin(a), np.full(nt+1, z)])
    V = np.array(V); v = V[:, :-1].reshape(-1, 3); F, U = [], []; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(V[nz//2], axis=0), axis=1))]
    for i in range(nz-1):
        for j in range(nt): k = (j+1) % nt; F.append((i*nt+j, i*nt+k, (i+1)*nt+k, (i+1)*nt+j)); U.append([(s[j], Z[i]), (s[j+1], Z[i]), (s[j+1], Z[i+1]), (s[j], Z[i+1])])
    p.agg(v, F, U, 'ombrello', R=SU)
    p.tornio([(0, -124.9), (9, -124.9, 3), (13.5, -119, 3), (15.2, -112.5, .5), (13, -111)], 'grafite', 64, R=SU)
    for i in range(8): b = i*math.pi/4+.2; p.tornio([(0, -118.5), (1.5, -118, .8), (1.5, -109), (0, -109)], 'cromo', 14, R=SU, t=SU@np.array([17.0*math.cos(b), 17.0*math.sin(b), 0]))
    t = np.linspace(0, 2*math.pi, 90, False); fascia(p, (np.c_[23.1*np.cos(t), 23.1*np.sin(t), -22+2.2*np.sin(t)])@SU.T, np.c_[np.cos(t), np.sin(t), 0*t]@SU.T, 15, .9, 'ombrello', True); p.tornio([(5.2, 0), (5.0, .8, .4), (3.4, .9, .3), (3.1, .5), (0, .5)], 'acciaio', 32, t=(0, -22, 23.7))
    p.tornio([(15, 60.5), (18.2, 60.5, .8), (18.6, 64, .6), (17.2, 65, .4)], 'acciaio', 80, R=SU); p.tornio([(17.0, 64.6), (17.6, 72, 4), (15.8, 88, 14), (17.4, 104, 6), (15.6, 112, 5), (0, 112.6)], 'grafite', 80, R=SU, seg=8); pulsante(p, 0, 80, 15.6, 4.4, 1.5, 'gomma')
    b = np.linspace(0, math.pi, 40); p.tubo(np.c_[9.5*np.cos(b), 109+15*np.sin(b)**.8, 2.0*np.sin(2*b)], 1.0, 'corda', False); return p.crea('umbrella', padre, (50, 250, 50))
def wash(padre):
    """Beauty case in tela con base e finiture in cuoio."""
    p = Pezzo(); f = lambda v, n: -1.2+np.clip(.9*rum(v, (70, 46, 60), 3.1)-1.7*cresta(v, (95, 34, 60), 7.7)*g.liscio(-62, -10, v[:, 1]), -3.2, 1.1); M = Morbido((210, 133, 89.0), (24, 19, 27), (-2.4, -3.4, 0), f); taglio = -32.; M.in_pezzo(p, 'tela', 4.2, 8, lambda c: 'cuoio' if c[1] < taglio else 'tela')
    h = M.h; giro = [(x, z) for x, z in np.r_[np.c_[np.linspace(-h[0], h[0], 90, False), np.full(90, h[2])], np.c_[np.full(40, h[0]), np.linspace(h[2], -h[2], 40, False)], np.c_[np.linspace(h[0], -h[0], 90, False), np.full(90, -h[2])], np.c_[np.full(40, -h[0]), np.linspace(-h[2], h[2], 40, False)]]]
    q = lambda y: M(np.array([(x, y, z) for x, z in giro])); c, n = q(taglio); p.tubo(c+n*.15, 1.05, 'cuoio'); c, n = q(taglio-4.2); c, n = c[::-1], n[::-1]; grani(p, c, n, 4.0, (2.7, .8, .35), 'filo', 0, .05, True)
    # zip dal fianco sinistro a quello destro, passando in alto
    y0 = 6.; k = np.vstack([np.c_[np.full(24, -h[0]), np.linspace(y0, h[1], 24, False)], np.c_[np.linspace(-h[0], h[0], 120, False), np.full(120, h[1])], np.c_[np.full(25, h[0]), np.linspace(h[1], y0, 25)]]); c, n = M(np.c_[k, np.zeros(len(k))]); c = g.ammorbidisci(c, 2); n[:, 2] = 0; n = g.norma(n); lampo(p, c, n, False, 15, .27, 'cuoio', (.25, 0, 1.))
    for s in (-1, 1): a, m = M(np.c_[k, np.full(len(k), s*11.5)]); p.tubo(a+m*.1, .8, 'tela', False, 6); a, m = M(np.c_[k, np.full(len(k), s*14.5)]); grani(p, a, m, 4.0, (2.7, .8, .35), 'filo', 0, .05)
    t = np.linspace(-1, 1, 40); x = np.interp(np.abs(t), [0, .55, 1], [109.3, 107.2, 101.6]); fascia(p, np.c_[x-.9, t*30-12, np.zeros(40)][::-1], np.tile([1., 0, 0], (40, 1)), 17, 1.5, 'cuoio')
    P, N = M(np.array([(x, y, h[2]) for x in np.linspace(33, 72, 9) for y in np.linspace(5, 21, 5)])); P[0, 2] = P[:, 2].max()-.2; p.prisma(rett(-19, 19, -8, 8, 2.2), P[0, 2]-4, P[0, 2]+.9, 'cuoio', 0, .5, t=(52, 12, 0)); p.testo('ORVA', 5.2, 'filo', t=(52, 12, P[0, 2]+.9), spes=.03, spazio=1.35); b = np.c_[rett(-17.4, 17.4, -6.4, 6.4, 1.2), np.zeros(28)] if False else None
    e = rett(-17.4, 17.4, -6.4, 6.4, 1.2); grani(p, np.c_[e+[52, 12], np.full(len(e), P[0, 2]+.85)], np.tile([0, 0, 1.], (len(e), 1)), 2.6, (1.7, .55, .25), 'filo', 0, 0, True); return p.crea('wash', padre, (220, 140, 90))
def distanza(P, C, chiuso=True):
    """Distanza dei punti P dal contorno C; negativa all'interno se il contorno è chiuso."""
    P, C = np.asarray(P, float)[:, :2], np.asarray(C, float)[:, :2]; A = C if chiuso else C[:-1]; B = np.roll(C, -1, 0) if chiuso else C[1:]; m = np.full(len(P), 1e9); d = np.zeros(len(P), bool)
    for a, b in zip(A, B):
        e = b-a; w = P-a; k = np.clip((w@e)/max(e@e, 1e-9), 0, 1); m = np.minimum(m, np.linalg.norm(w-k[:, None]*e, axis=1))
        if chiuso: q = (a[1] > P[:, 1]) != (b[1] > P[:, 1]); d ^= q & (P[:, 0] < e[0]*(P[:, 1]-a[1])/(e[1] if abs(e[1]) > 1e-9 else 1e-9)+a[0])
    return np.where(d, -m, m) if chiuso else m
def goccia(y0, y1, w, colmo, esp=1., n=60):
    """Contorno antiorario a goccia: punta in basso, tondo in alto, largo al massimo a `colmo` dell'altezza."""
    s = (1-np.cos(np.linspace(0, math.pi, n)))/2; x = np.where(s < colmo, np.sin(math.pi/2*np.minimum(1, s/colmo))**esp, np.sqrt(np.clip(1-((s-colmo)/(1-colmo))**2, 0, 1)))*w; y = y0+s*(y1-y0); return np.vstack([np.c_[x, y], np.c_[-x[-2:0:-1], y[-2:0:-1]]])
def sweat(padre):
    """Felpa con cappuccio piegata, davanti in alto: cappuccio imbottito e aperto, collo a V con i lacci, tasca a marsupio, bordo a costine."""
    p = Pezzo(); L = g.liscio
    for i, (w, h, x, y, z) in enumerate([(289, 241, 1.2, .8, -28.9), (293, 243, -1.2, 0, -8.6)]):   # le due falde dietro, con la piega tonda
        f = lambda v, n, i=i: np.clip(1.6*rum(v, (70, 60, 40), 7.7*i+2)-2.4*cresta(v, (130, 40, 50), 5.1*i+1)-.9, -4, .5); Morbido((w, h, 21.5), (15, 13, 10.4), (x, y, z), f).in_pezzo(p, 'felpa', 8, 6)
    apre, fuori = goccia(-6, 98, 57, .56, 1.1), goccia(-28, 113, 114, .60, .8); tasca = raccorda([(-90, -108, 0), (90, -108, 0), (90, -80, 5), (60, -30, 5), (-60, -30, 5), (-90, -80, 5)]); mani = [np.array([(s*90, -80), (s*60, -30)], float) for s in (1, -1)]
    spalle = [np.array([(s*x, y) for x, y in zip(np.interp(np.linspace(0, 1, 30), [0, .4, 1], [62, 96, 149]), np.interp(np.linspace(0, 1, 30), [0, .4, 1], [2, -26, -58]))]) for s in (1, -1)]; spalle = [np.c_[g.ammorbidisci(np.c_[q, q[:, :1]*0], 4)[:, :2]] for q in spalle]
    def f(v, n):
        x, y = v[:, 0], v[:, 1]; su = L(.35, .9, n[:, 2]); do, di, dt = distanza(v, fuori), distanza(v, apre), distanza(v, tasca); petto = L(0, 14, do)
        z = (1.5*rum(v, (58, 46, 40), 3.3)-2.6*cresta(v, (74, 118, 60), 9.2)*petto-1.6*np.exp(-(do/5.)**2)-.8)                                         # petto, con la grinza attorno al collo
        for q in spalle: z = z-1.7*np.exp(-(distanza(v, q, False)/2.2)**2)*petto
        z = z+3.0*L(2.6, -2.6, dt)
        for q in mani: k = distanza(v, q, False); z = z+np.where(dt < 0, 1.8*L(14, 5, k)-5.2*np.exp(-(k/3.5)**2), -5.2*np.exp(-(k/7.)**2))                                                  # le due aperture del marsupio
        gonfio = 15.6*(1-(1-np.clip(-do/27, 0, 1))**2.4); rotolo = 2.9*np.clip(1-((di-9.5)/11)**2, 0, 1); pieghe = (-3.4*cresta(v, (30, 70, 40), 4.4)+1.2*rum(v, (40, 36, 40), 8.8))*L(19, 27, di)*L(0, -14, do)
        dentro = -27*L(0, -11, di)+(-3.2*cresta(v, (26, 60, 40), 6.1)+2.2*rum(v, (34, 40, 40), 1.9)-1.8*np.exp(-(x/2.6)**2)*L(30, 44, y))*L(-9, -20, di); giro = -1.4*np.exp(-((di-20.5)/2.8)**2)*L(0, -6, do)
        croce = -2.6*np.exp(-((x+.30*(y+4)-.2)/1.9)**2)*L(-28, -22, y)*L(0, -5, y); return np.where(do < 0, gonfio+rotolo+pieghe+dentro+giro+croce, 0)*su+z*(.25+.75*L(-10, 0, do))
    F = Morbido((297, 247, 24), (12, 11, 11), (0, 0, 6.6), f); F.in_pezzo(p, 'felpa', 1.9, 5, lambda c: '' if c[2] > 11 and distanza(c[None], apre)[0] < -5 else 'felpa', sotto=False)
    S = lambda c, a=0.: (lambda q: (q[0]+q[1]*a, q[1]))(F(np.c_[np.asarray(c, float)[:, :2], np.full(len(c), 12.)]))
    # fodera del cappuccio: anelli dal labbro verso il centro
    c0 = np.array([0., 52.]); K = np.r_[np.linspace(1.0, .62, 14), np.linspace(.56, .02, 11)]; n = len(apre); v, _ = S(np.vstack([c0+(apre-c0)*k for k in K])); v[:, 2] += .35; p.agg(v, [(i*n+j, i*n+(j+1) % n, (i+1)*n+(j+1) % n, (i+1)*n+j)[::1] for i in range(len(K)-1) for j in range(n)], [v[[i*n+j, i*n+(j+1) % n, (i+1)*n+(j+1) % n, (i+1)*n+j], :2] for i in range(len(K)-1) for j in range(n)], 'interno')
    # bordo a costine: avvolge la piega in basso
    ax, ux = F.asse(0, 1.12, 9); q = np.r_[[(y, 12.) for y in np.linspace(-101, -112.5, 6)], [(-123.5+11-11*math.tan(k), 12.) for k in np.linspace(.12, math.pi/4, 6)], [(-123.5, 1+11*math.tan(k)) for k in np.linspace(math.pi/4-.13, 0, 6)], [(-123.5, -5.), (-123.5, -9.)]]; n, k = len(ax), len(q)
    v, nn = F(np.c_[np.repeat(ax, k), np.tile(q, (n, 1))]); ru = np.repeat(ux, k); orlo = np.tile(np.r_[-1.2, .8, np.ones(k-2)], n); v = v+nn*(orlo*(.7+.85*np.abs(np.cos(ru*math.pi/4.5))))[:, None]*np.repeat(L(148, 141, np.abs(ux)), k)[:, None]; lu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(v.reshape(n, k, 3)[n//2], axis=0), axis=1))]
    p.agg(v, [(i*k+j, i*k+j+1, (i+1)*k+j+1, (i+1)*k+j) for i in range(n-1) for j in range(k-1)], [np.array([(ux[i], lu[j]), (ux[i], lu[j+1]), (ux[i+1], lu[j+1]), (ux[i+1], lu[j])]) for i in range(n-1) for j in range(k-1)], 'costina')
    # cuciture: orlo del cappuccio, spalle, marsupio
    for c, chiuso in ((rientro(apre, -17), True), (rientro(tasca, 2.4)[1:], False), (np.c_[np.linspace(-138, 138, 90), np.full(90, -98.6)], False), *((q+[0, 3.4], False) for q in spalle)): c, w = S(c, .25); grani(p, c, w, 3.4, (2.3, .7, .4), 'corda', 0, .0, chiuso)
    c, w = S(np.c_[np.zeros(30), np.linspace(46, 92, 30)], .1); grani(p, c+[2.6, 0, 0], w, 3.4, (2.2, .6, .35), 'corda')
    e, _ = S([(0., 25.)]); z = e[0, 2]+1.6; p.prisma(rett(-13, 13, -6, 6, .6), 0, .8, 'inchiostro', 0, .2, t=(0, 25, z-.4)); p.testo('ORVA', 5., 'corda', t=(0, 25, z+.45), spes=.05, spazio=1.25)
    # occhielli e lacci
    for s in (-1, 1):
        o, w = S([(s*35., 5.)]); o, w = o[0], w[0]; p.toro(3.5, .95, 'acciaio', t=(o[0], o[1], o[2]+.35), n=28); y = np.linspace(0, 1, 70); lung = 88 if s > 0 else 76; c = np.c_[o[0]-s*(13*np.sin(y*1.9)-7*y**3)+2.4*np.sin(y*6+s), o[1]-y*lung]; h = S(c)[0][:, 2]; h = np.maximum(h, g.ammorbidisci(np.c_[h, h, h], 5)[:, 0]); h = g.ammorbidisci(np.c_[h, h, h], 2)[:, 0]+2.0; h[:3] = np.array([-1.5, .6, 1.8])+o[2]; c = np.c_[c, np.minimum(h, 37.6)]
        p.tubo(c, 2.2, 'corda', False, 12); d = g.norma((c[-1]-c[-3])[None])[0]; R = np.stack([np.cross([0, 0, 1.], d), [0, 0, 1.], d], 1); R[:, 0] = np.cross(R[:, 1], R[:, 2]); p.tornio([(0, -2), (2.6, -2, .3), (2.6, 13, .5), (0, 13.2)], 'rame', 20, R=R, t=c[-1])
    return p.crea('sweat', padre, (300, 250, 80), spigolo=78)
TUTTI = dict(camera=camera, lens=lens, bottle=bottle, book=book, phone=phone, glasses=glasses, laptop16=laptop16, tablet=tablet, laptop13=laptop13, headset=headset, power=power, charger=charger, umbrella=umbrella, wash=wash, sweat=sweat)
SEGNI = dict(xyz=(1, 1, 1), yxz=(-1, 1, 1), xzy=(1, -1, 1), zyx=(-1, 1, 1), yzx=(1, 1, 1), zxy=(1, 1, 1))
def orienta(o):
    R = np.zeros((3, 3))
    for i, k in enumerate(o): R[i, 'xyz'.index(k)] = SEGNI[o][i]
    assert np.linalg.det(R) > .9, o; return R
def metti(nome, a, b, o, padre):
    """Oggetto nella posa di catalogo: scatola fra a e b (mm), permutazione o."""
    e = g.gruppo('item_'+nome, padre); TUTTI[nome](e); c = (np.asarray(a)+np.asarray(b))/2; m = Matrix((C@orienta(o)@C.T).tolist()).to_4x4(); m.translation = (c@C.T/1000).tolist(); e.matrix_local = m; return e
def esponi(nuovi=False):
    """Tavola dei singoli oggetti, per il controllo ravvicinato."""
    r = []
    P = dict(laptop16=(-265, 130, 'disteso'), tablet=(-265, -120, 'disteso'), book=(40, 160, 'disteso'), bottle=(345, 25, 'disteso'), camera=(-55, -85, 'dritto'), lens=(95, -110, 'dritto'), phone=(245, -45, 'disteso'), glasses=(230, 120, 'disteso')); dim = {o['id']: o['size'] for o in json.loads((g.RADICE/'app/dati/oggetti.json').read_text(encoding='utf-8'))['items']}
    if nuovi: P = dict(laptop13=(-262, 135, 'disteso'), sweat=(88, 122, 'disteso'), headset=(-265, -115, 'disteso'), wash=(-30, -112, 'dritto'), charger=(150, -112, 'disteso'), power=(285, -118, 'disteso'), umbrella=(330, 75, 'disteso'))
    for n, (x, y, k) in P.items(): e = g.gruppo('mostra_'+n); TUTTI[n](e); d = dim[n]; e.rotation_euler = (rad(-90) if k == 'disteso' else 0, 0, rad({'camera': -14, 'laptop16': 3, 'book': -6, 'phone': 12, 'bottle': 4, 'laptop13': 4, 'sweat': -4, 'headset': 6, 'wash': -10, 'charger': 9, 'power': -12, 'umbrella': -7}.get(n, 0))); e.location = (x/1000, y/1000, (d[2] if k == 'disteso' else d[1])/2000+.0002); r.append(e)
    return r

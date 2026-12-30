"""ORVA, interno e apertura. Riceve le funzioni di base da orva.py; quote in mm come nel generatore."""
import bpy, math
import numpy as np
from types import SimpleNamespace
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

FPS = 30
T_POSA, T_ZIP, T_COP, T_FIB = (0, 24), (24, 54), (50, 93), (93, 110)      # fotogrammi delle quattro fasi
FINE = 125
OLTRE = 6.0      # gradi oltre i 180: il coperchio, meno alto del corpo, si adagia verso il tavolo
PORTA = (130, 190)      # la seconda metà del tempo: a zaino chiuso si apre lo sportello, dove c'è
Y_CINGHIE = ()
g = None
def prepara(ns): global g, Y_CINGHIE, OLTRE; g = SimpleNamespace(**ns); Y_CINGHIE = tuple(g.D['compressionStrapsY']); OLTRE = float(g.FORMA['overOpenDegrees'])
dolce = lambda t: float(np.clip(t, 0, 1)**2*(3-2*np.clip(t, 0, 1)))
def B3(p): p = np.asarray(p, float); return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)/1000

# ---------------------------------------------------------------- superfici
def superficie(nome, righe, mat, padre, chiusa=True, tappo=False, verso=None, uv=None, uvda=None, piani=None):
    """Righe di punti; le facce guardano verso il punto `verso`."""
    v = np.array(righe, float); nr, nc = v.shape[:2]; f = g.griglia(nr, nc, chiusa); v = v.reshape(-1, 3)
    if verso is not None:
        c = v[f].mean(1); n = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 3]]-v[f[:, 0]])
        if ((np.asarray(verso, float)-c)*n).sum(1).mean() < 0: f = f[:, ::-1]
    f = [tuple(int(i) for i in t) for t in f]
    if tappo: k = tuple(range((nr-1)*nc, nr*nc)); f.append(k if verso is None or np.cross(v[k[1]]-v[k[0]], v[k[nc//3]]-v[k[0]])@(np.asarray(verso, float)-v[k[0]]) > 0 else k[::-1])
    if uv is None:
        q = (v if uvda is None else np.asarray(uvda, float)).reshape(nr, nc, 3); a = np.zeros((nr, nc)); a[:, 1:] = np.cumsum(np.linalg.norm(np.diff(q, axis=1), axis=2), 1).max(0); b = np.zeros((nr, nc)); b[1:] = np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=2).mean(1))[:, None]; uv = np.stack([a, b], -1).reshape(-1, 2)
    return g.oggetto(nome, v, f, mat, padre, uv, uv2=None if piani is None else v[:, :2].copy(), dal=None if piani is None else piani*(nc if chiusa else nc-1))
def rettango(x0, x1, y0, y1, rb, ra, n=14):
    """Contorno di un rettangolo con raggi diversi in basso e in alto, in senso antiorario."""
    o = []
    for cx, cy, r, a in ((x1-rb, y0+rb, rb, -90), (x1-ra, y1-ra, ra, 0), (x0+ra, y1-ra, ra, 90), (x0+rb, y0+rb, rb, 180)): o += [(cx+r*math.cos(math.radians(a+t)), cy+r*math.sin(math.radians(a+t))) for t in np.linspace(0, 90, n)]
    return g.ricampiona(np.array(o), 320)[0]
def cuscino(nome, c, z0, z1, mat, padre, bordo=None, gonfio=0.):
    """Lastra morbida dal contorno c, fra z0 e z1, con bordo raccordato."""
    h = (z1-z0)/2; r = min(bordo or h, h); m = c.mean(0); t = np.roll(c, -1, 0)-np.roll(c, 1, 0); n = g.norma(np.c_[t[:, 1], -t[:, 0]]); R = []
    dentro = lambda s, z, k: np.c_[m+(c-n*r-m)*s, np.full(len(c), z)+k*gonfio*(1-s**4)]
    R += [dentro(s, z0, 0) for s in (.02, .5, .97)]+[np.c_[c-n*(r-r*math.cos(a))[..., None] if False else c-n*(r-r*math.cos(a)), np.full(len(c), z0+r+r*math.sin(a))] for a in np.linspace(-math.pi/2, 0, 5)]
    R += [np.c_[c-n*(r-r*math.cos(a)), np.full(len(c), z1-r+r*math.sin(a))] for a in np.linspace(0, math.pi/2, 5)]+[dentro(s, z1, 1) for s in (.97, .85, .65, .4, .2, .02)]
    v = np.array(R); return g.oggetto(nome, v.reshape(-1, 3), [tuple(int(i) for i in t) for t in g.griglia(len(R), len(c))]+[tuple(range(len(c)))[::-1], tuple(range((len(R)-1)*len(c), len(R)*len(c)))], mat, padre, v[:, :, :2].reshape(-1, 2))
def punti(nome, xy, z, M, padre, verso=1): p = np.c_[np.asarray(xy, float), np.broadcast_to(z, len(xy))]; return g.semina(nome, p, np.array([0, 0, float(verso)]), 4.2, (2.9, .8, .75), M['filo_int'], padre)
def linea(a, b, n=60): return np.linspace(a, b, n)

# ---------------------------------------------------------------- fodere
def fodera_corpo(M, corpo):
    PR, NR, ZC, SR = g.PR, g.NR, g.ZC, g.SR; k = slice(None, None, 2); p, n, s = PR[k], NR[k], SR[k]; ny = np.abs(n[:, 1])*np.abs(n[:, 0])*2
    R = [(1.0, ZC-6), (1.6, ZC-3.6), (3.2, ZC-2.4), (5.4, ZC-2.8), (7.0, ZC-5), (7.5, ZC-8.5), (6.6, ZC-13), (5.6, ZC-19)]+[(5.4, z) for z in np.linspace(ZC-28, 30, 12)]+[(5.4+13*(1-math.cos(a)), 28.4-13*math.sin(a)) for a in np.linspace(.12, math.pi/2, 8)]
    righe = []
    for e, z in R:
        w = float(g.liscio(ZC-6, ZC-16, z)*g.liscio(30, 60, z)); righe.append(np.c_[p-n*(e-(.8*np.sin(s*2*math.pi/13)+.8)*ny*w)[:, None], np.full(len(p), z)])
    b = righe[-1]; righe += [np.c_[g.C0+(b[:, :2]-g.C0)*q, np.full(len(p), 15.4)] for q in (.96, .7, .4, .02)]
    superficie('lining_body', righe, M['fodera'], corpo, tappo=True, verso=(0, 235, ZC+80), piani=27); q = np.c_[p-n*8.0, np.full(len(p), ZC-15.)]; n3 = np.c_[-n, np.zeros(len(n))]; g.semina('lining_body_stitch', np.vstack([q, q[:1]])+np.vstack([n3, n3[:1]])*.0, np.vstack([n3, n3[:1]]), 4.2, (2.9, .8, .75), M['filo_int'], corpo)
def imbottitura(M, corpo):
    """Bordo imbottito lungo tutta la parete; in basso è più spesso e fa da base agli oggetti."""
    p, n, s = g.PR, g.NR, g.SR; giu = g.liscio(.55, 1., -n[:, 1]) if n[np.argmin(p[:, 1]), 1] < 0 else g.liscio(.55, 1., n[:, 1]); L = float(np.linalg.norm(np.diff(np.vstack([p, p[:1]]), axis=0), axis=1).sum()); k = round(L/52); d = np.abs((s/L*k+.5) % 1-.5)*L/k
    t = 5.6+6.9*giu*g.FORMA.get('padding', 1.)-1.7*np.exp(-(d/3.0)**2)-.5*np.exp(-(d/11)**2); z0, z1 = g.Z_['main']['min'][2]-.4, g.ZC-19.5; R = []
    for a in np.linspace(0, math.pi, 25):   # sezione gonfia: piena al centro, chiusa sulla parete
        q = math.sin(a)**.42; z = (z0+z1)/2-(z1-z0)/2*np.sign(math.cos(a))*abs(math.cos(a))**.62; R.append(np.c_[p-n*(5.1+t*q)[:, None], np.full(len(p), z)])
    superficie('padding', R, M['fodera'], corpo, verso=(0, 235, (z0+z1)/2)); c = np.c_[p-n*(5.1+t*.93)[:, None], np.full(len(p), z1-3.4)]; w = np.c_[-n, np.zeros(len(n))]; g.semina('padding_stitch', np.vstack([c, c[:1]]), np.vstack([w, w[:1]]), 4.2, (2.9, .8, .7), M['filo_int'], corpo)
def fodera_coperchio(B, M, cop):
    G, N = B['gf'][:, ::2], B['nf'][:, ::2]; n = g.NR[::2]; R0 = G[0]; z = np.array([0, 0, 1.]); dentro = np.c_[-n, np.zeros(len(n))]; nr = len(G)
    righe = [R0+dentro*a+z*b for a, b in ((1., .6), (1.6, -1.2), (3.2, -2.2), (5.2, -1.8), (6.3, .4), (6.4, 3.6), (5.2, 8))]
    for i in list(range(3, 27))+list(range(28, nr, 3))+[nr-1]: righe.append(G[i]-N[i]*(2.6 if i < 14 else float(np.interp(i, [14, 30], [2.6, 1.3]))))
    o = superficie('lining_lid', righe, M['fodera'], cop, tappo=True, verso=(0, 235, -200), piani=29); v = np.vstack(righe); return BVHTree.FromPolygons([Vector(a) for a in v], [tuple(int(i) for i in t) for t in g.griglia(len(righe), len(n))])

# ---------------------------------------------------------------- scomparto basso: tramezzo e sportello
def tramezzo(M, corpo):
    """Ripiano imbottito fra scomparto basso e vano principale, cucito alle pareti e al dorso."""
    y = (g.Z_['base']['max'][1]+g.Z_['main']['min'][1])/2; z0, z1 = g.Z_['main']['min'][2]-.6, g.Z_['main']['max'][2]-3; X, F = g.W-5.5, g.W-19.; o = g.oggetti; zc = (z0+z1)/2; up = np.array([0, 1., 0])
    c = o.raccorda([(-X, z0, 6), (X, z0, 6), (X, g.ZC-9, 8), (F, g.ZC-3, 8), (F, z1, 20), (-F, z1, 20), (-F, g.ZC-3, 8), (-X, g.ZC-9, 8)]); c = g.ricampiona(np.array(c), 400)[0]; m = np.array([0, zc]); R = []
    for e, h in ((1.0, -1.25), (.3, -1.0), (0, -.5), (0, .5), (.3, 1.0), (1.0, 1.25)): k = o.rientro(c, e); R.append(np.c_[k[:, 0], np.full(len(k), y+h), k[:, 1]])
    R = [np.c_[m+(R[0][:, [0, 2]]-m)*q, R[0][:, 1]][:, [0, 2, 1]] for q in (.02, .3, .6, .9)]+R+[np.c_[m+(R[-1][:, [0, 2]]-m)*q, R[-1][:, 1]][:, [0, 2, 1]] for q in (.9, .6, .3, .02)]
    v = np.array(R); n = len(c); g.oggetto('divider', v.reshape(-1, 3), [tuple(int(i) for i in t) for t in g.griglia(len(R), n)]+[tuple(range(n))[::-1], tuple(range((len(R)-1)*n, len(R)*n))], M['fodera'], corpo, v[:, :, [0, 2]].reshape(-1, 2))
    f = c[(c[:, 1] > g.ZC-2)]; f = f[np.argsort(f[:, 0]+(f[:, 1]-z1)*np.sign(f[:, 0])*-.001)]; a = np.arctan2(f[:, 1]-g.ZC, f[:, 0]); f = g.ricampiona(f[np.argsort(-a)], 160, False)[0]; g.tubo('divider_hem', np.c_[f[:, 0], np.full(160, y), f[:, 1]], up, g.tondo(2.1, 12), M['fodera'], corpo)
    for s in (1, -1): x = np.linspace(-F+12, F-12, 60); g.semina(f'divider_stitch{s}', np.c_[x, np.full(60, y+s*1.3), np.full(60, z1-7)], up*s, 4.2, (2.9, .8, .75), M['filo_int'], corpo)
def contorno_porta(e=0.):
    d = g.FORMA['door']; return rettango(d['min'][0]-e, d['max'][0]+e, d['min'][1]-e, d['max'][1]+e, 16+e, 24+e)
def ritaglia(nome, c, zmin):
    """Taglia la superficie lungo il contorno c e restituisce ciò che sta dentro come oggetto a sé: chiuso, combacia esattamente."""
    import bmesh; o = bpy.data.objects[nome]; m = o.data; b = bmesh.new(); b.from_mesh(m); O = origine(o); loc = lambda x, y, z: Vector(((x-O[0])/1000, -(z-O[2])/1000, (y-O[1])/1000)); q = g.ricampiona(c, 120)[0]; avanti = lambda f: -f.calc_center_median().y*1000+O[2] > zmin
    lim = lambda f: (min(v.co.x for v in f.verts)*1000+O[0], max(v.co.x for v in f.verts)*1000+O[0], min(v.co.z for v in f.verts)*1000+O[1], max(v.co.z for v in f.verts)*1000+O[1]); att = {}   # solo le facce a cavallo del bordo
    for f in b.faces:
        if avanti(f):
            x0, x1, y0, y1 = lim(f)
            if len(f.verts) < 9 and x1 > q[:, 0].min()-2 and x0 < q[:, 0].max()+2 and y1 > q[:, 1].min()-2 and y0 < q[:, 1].max()+2 and np.hypot(q[:, 0]-(x0+x1)/2, q[:, 1]-(y0+y1)/2).min() < math.hypot(x1-x0, y1-y0)/2+7: att[f] = (x0, x1, y0, y1)
    for i in range(len(q)):
        p, r = q[i], q[(i+1) % len(q)]; t = (r-p)/np.linalg.norm(r-p); n = np.array([t[1], -t[0]]); a, z = np.minimum(p, r)-.6, np.maximum(p, r)+.6; s = []
        att = {f: w for f, w in att.items() if f.is_valid}; s = [f for f, (x0, x1, y0, y1) in att.items() if x1 > a[0] and x0 < z[0] and y1 > a[1] and y0 < z[1]]
        if not s: continue
        k = set(s); taglio = bmesh.ops.bisect_plane(b, geom=s+list({e for f in k for e in f.edges})+list({v for f in k for v in f.verts}), dist=2e-6, plane_co=loc(*p, 0), plane_no=Vector((n[0], 0, n[1])))
        for f in {f for e in taglio['geom_cut'] if isinstance(e, bmesh.types.BMEdge) for f in e.link_faces} | {f for f in s if f.is_valid}: att[f] = lim(f)
    from mathutils.geometry import intersect_point_tri_2d
    P = np.vstack([q, q[:1]])
    def dentro(x, y): a, d = P[:-1], P[1:]; k = (a[:, 1] > y) != (d[:, 1] > y); return (k & (x < (d[:, 0]-a[:, 0])*(y-a[:, 1])/np.where(d[:, 1] == a[:, 1], 1e-9, d[:, 1]-a[:, 1])+a[:, 0])).sum() % 2 == 1
    di = [f.index for f in b.faces if False]; b.faces.ensure_lookup_table(); b.faces.index_update(); di = {f.index for f in b.faces if avanti(f) and dentro((f.calc_center_median().x*1000+O[0]), f.calc_center_median().z*1000+O[1])}
    altro = b.copy(); altro.faces.ensure_lookup_table(); bmesh.ops.delete(altro, geom=[f for f in altro.faces if f.index not in di], context='FACES'); bmesh.ops.delete(b, geom=[f for f in b.faces if f.index in di], context='FACES'); b.to_mesh(m); m.update(); b.free()
    n = bpy.data.meshes.new('door_'+nome); altro.to_mesh(n); altro.free(); [n.materials.append(x) for x in m.materials]; d = bpy.data.objects.new('door_'+nome, n); bpy.context.scene.collection.objects.link(d); print(f'  sportello {nome}: {len(n.polygons)} facce, restano {len(m.polygons)}'); return d
def porta(B, M, cop):
    """Sportello dello scomparto basso, ritagliato nel frontale e nella sua fodera; zip a U e perno in basso."""
    d = g.FORMA['door']; gr = g.gruppo('door', cop, np.array(d['hinge'], float)-origine_di(cop)); c = contorno_porta(); Lg = []
    for nome in ('front_shell', 'lining_lid'): Lg.append(ritaglia(nome, c, g.ZC+40))
    for o in Lg: v = lettura(o)+origine_di(cop); o.parent = gr; o.data.vertices.foreach_set('co', B3(v-origine(o)).ravel()); o.data.update()
    # il percorso della zip: dal basso a destra, su, in cima, giù a sinistra; il lato inferiore è la piega
    q = g.ricampiona(np.vstack([c, c[:1]]), 1200, False)[0]; y0 = d['min'][1]+14; u = q[(q[:, 1] > y0)]; a = np.arctan2(u[:, 1]-90, u[:, 0]); a = np.where(a < -math.pi/2, a+2*math.pi, a); u = g.ricampiona(u[np.argsort(a)], 420, False)[0]
    p, n = g.sul_fronte(B['f'], u); p, n = g.ammorbidisci(p, 4), g.norma(g.ammorbidisci(n, 10)); F = g.norma(np.cross(g.norma(np.gradient(p, axis=0)), n)); F = F*np.sign((F[:, :2]*(p[:, :2]-[0, 90])).sum(1).mean())
    for lato, s, pad in (('lid', 1, cop), ('door', -1, gr)):
        g.tubo('dzip_tape_'+lato, p+F*s*2.9+n*.7, n, g.rettangolo(5.6, 1.1, .4, 2), M['nastro'], pad); g.semina('dzip_teeth_'+lato, (p+F*s*1.0+n*1.5)[0 if s > 0 else 1:], n[0 if s > 0 else 1:], 2.6, (1.55, 3.9, 2.0), M['denti'], pad, testa=(-F*s)[0 if s > 0 else 1:])
        g.tubo('dzip_lip_'+lato, p+F*s*7.2+n*.8, n, [(x, max(w, -.3)) for x, w in g.tondo(2.3, 12, 1.5)], M['fondo'], pad, scala=np.interp(np.arange(420), [0, 10, 409, 419], [.4, 1, 1, .4])); o = u+(F*s*12)[:, :2]; a, b = g.sul_fronte(B['f'], o); g.semina('dzip_stitch_'+lato, g.ammorbidisci(a, 4)+b*.25, g.norma(g.ammorbidisci(b, 6)), 4.2, (2.9, .75, .7), M['filo'], pad)
        # bordino interno: chiude lo spessore fra tessuto e fodera
        w = np.r_[np.roll(np.arange(len(c)), 0)]; k = c-(c-c.mean(0))/np.linalg.norm(c-c.mean(0), axis=1)[:, None]*(-1.0 if s > 0 else 1.0); f, m = g.sul_fronte(B['f'], k); g.tubo('door_binding_'+lato, f-m*1.9, m, g.tondo(1.7, 10, 1.9), M['fodera'], pad, chiuso=True)
    # piega in basso: una striscia di tessuto che resta sullo sportello e una sul frontale, a cavallo del perno
    x = np.linspace(d['min'][0]+16, d['max'][0]-16, 60); f, m = g.sul_fronte(B['f'], np.c_[x, np.full(60, d['min'][1]+.2)]); g.tubo('door_fold', f+m*.5, m, g.tondo(3.4, 12, 1.5), M['fondo'], cop, scala=np.interp(np.arange(60), [0, 6, 53, 59], [.15, 1, 1, .15]))
    j = 6; giu, nd = g.sul_fronte(B['f'], [(p[j][0]-7-.05*k, p[j][1]-k*.35) for k in np.linspace(5, 34, 12)]); t = p[j+1]-p[j]; cor = [(p[j][0]+.5-.02*k, p[j][1]-k) for k in np.linspace(4, 22, 12)]; giu, nd = g.sul_fronte(B['f'], cor); g.ANIM['porta'] = (p, n, j); g.cursore('slider_door', p[j]+n[j]*.4, t, n[j], g.ammorbidisci(giu+nd*3.2, 3), nd, M, cop)
def origine_di(o):
    q, d = o, np.zeros(3)
    while q is not None: d += np.array([q.location.x, q.location.z, -q.location.y])*1000; q = q.parent
    return d
def anima_porta():
    """Dal fotogramma 126 lo zaino è di nuovo chiuso; poi il cursore corre lungo la U e lo sportello si posa sul tavolo."""
    a, b = PORTA; azioni = {o.animation_data.action for o in bpy.data.objects if o.animation_data and o.animation_data.action} | {o.data.shape_keys.animation_data.action for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys and o.data.shape_keys.animation_data and o.data.shape_keys.animation_data.action}
    for x in azioni:
        for l in x.layers:
            for s in l.strips:
                for q in s.channelbags:
                    for c in q.fcurves: v, w = c.evaluate(0), c.evaluate(FINE); c.keyframe_points.insert(FINE, w); c.keyframe_points.insert(FINE+1, v); [setattr(w, 'interpolation', 'LINEAR') for w in c.keyframe_points]
    gr = bpy.data.objects['door']; gr.rotation_mode = 'XYZ'; fine = g.FORMA['door']['openDegrees']; z0 = a+26
    for f in [0]+list(range(z0-1, b+1)): t = max(0, (f-z0)/(b-z0)); gr.rotation_euler[0] = math.radians(fine*(dolce(t)*.94+.06*math.sin(math.pi*min(1, t))*0+.06*dolce(t))); gr.keyframe_insert('rotation_euler', index=0, frame=f)
    lineare(gr); gr.rotation_euler[0] = 0; p, n, j = g.ANIM['porta']; idx = np.linspace(j, len(p)-1-j, 28).round().astype(int); Q = lambda i: quadro(p[i]+n[i]*.4, p[min(i+2, len(p)-1)]-p[max(i-2, 0)], n[i]); o = bpy.data.objects['slider_door']
    rigido(o, Q(j), [Q(j)]*2+[Q(i) for i in idx]+[Q(idx[-1])], [0, a]+[a+2+24*k/27 for k in range(28)]+[b], origine_di(o.parent))

# ---------------------------------------------------------------- custodie
def custodie(M, corpo):
    for nome, w, y0, y1, zf, z0 in (('notebook', 131, 22, 332, 40.4, 15.6), ('tablet', 124, 24, 258, 55.3, 42.6)):
        if nome not in g.Z_: continue
        c = rettango(-w, w, y0, y1, 16, 3); cuscino('sleeve_'+nome, c, zf, zf+2.2, M['fodera'], corpo)
        u = np.array([q for q in c if q[1] < y1-2]); a = np.argsort([(math.atan2(q[0], -(q[1]-(y0+y1)/2))) for q in u]); u = u[a]; superficie('sleeve_side_'+nome, [np.c_[u, np.full(len(u), z)] for z in np.linspace(z0, zf+.8, 5)], M['fodera'], corpo, chiusa=False)
        o = np.c_[linea((-w+1, y1-.4), (w-1, y1-.4), 80), np.full(80, zf+1.1)]; g.tubo('sleeve_hem_'+nome, o, (0, 0, 1), g.tondo(2.0, 12, 1.7), M['fodera'], corpo); punti('sleeve_stitch_top_'+nome, linea((-w+4, y1-8), (w-4, y1-8)), zf+2.3, M, corpo)
        i = rettango(-w+5, w-5, y0+5, y1-10, 12, 2); punti('sleeve_stitch_'+nome, [q for q in i if q[1] < y1-13], zf+2.3, M, corpo)
    for o in [o for o in bpy.data.objects if o.name.startswith('sleeve_')]:
        v = lettura(o); w = v.copy(); q = np.ones(len(v)); z = v[:, 2]
        if 'side' in o.name: q = np.clip((z-z.min())/np.ptp(z), 0, 1)
        w[:, 2] += ALZA*np.clip(v[:, 1]-22, 0, None)*q; chiave(o, 'alza', w)
ALZA = .286      # pendenza della custodia sollevata, la stessa in app/src/varchi.ts

# ---------------------------------------------------------------- coperchio: rete, zip e tasca alta
def contorno_coperchio(rientro):
    p = g.PR-g.NR*(g.RAS1+rientro)[:, None]; return p
def larghezza(p, y):
    d = p[p[:, 0] > 0]; o = np.argsort(d[:, 1]); return float(np.interp(y, d[o, 1], d[o, 0]))
SCATTI = 4       # posizioni intermedie dei cursori: apre1…4 = zip aperta per un quarto, metà, tre quarti, tutta
def corsa(i, x, X0, sfuma=26):
    """Quanto è aperta la bocca nel punto x con il cursore alla posizione i; il cursore parte da +X0."""
    X = X0-2*X0*i/SCATTI; return float(g.liscio(X0, X0-sfuma, x)*g.liscio(X, X+sfuma+4, x))*min(1, i/2.4)
def forme(o, dove, piena, apre):
    """dove(v, j) → (x, y, sotto la zip?): il punto che ogni vertice segue. `piena` e `apre` danno lo spostamento; si sommano."""
    v = lettura(o); r = [dove(a, j) for j, a in enumerate(v)]
    if piena: chiave(o, 'piena', v+np.array([piena(x, y) for x, y, _ in r]))
    for i in range(1, SCATTI+1): chiave(o, f'apre{i}', v+np.array([apre(i, x, y) if giu else np.zeros(3) for x, y, giu in r]))
def denti_zip(nome, q, s, passo, dim, XZ, YZ, piena, apre, M, gr):
    d = g.semina(nome, q, np.array([0, 0, -1.]), passo, dim, M['denti'], gr, seg=(4, 6), tondo_=.4); m = 2+4*6; cx = lettura(d).reshape(-1, m, 3).mean(1)[:, 0]; forme(d, lambda a, j: (float(np.clip(cx[j//m], -XZ, XZ)), YZ, s < 0), piena, apre)
def scorri(gr, piena, passo):
    """Il cursore trasla soltanto."""
    for o in gr.children:
        v = lettura(o)
        if piena is not None: chiave(o, 'piena', v+piena)
        for i in range(1, SCATTI+1): chiave(o, f'apre{i}', v+np.array([-passo*i/SCATTI, 0, 0]))
def rete(M, cop):
    """Rete a maglia di 2,4 mm: due famiglie di fili incrociati, tagliate lungo il contorno del coperchio."""
    zo = g.Z_['organizer']; Y = zo['max'][1]+16.; Y0 = zo['min'][1]-6. if 'base' in g.Z_ else None; org = g.gruppo('organizer', cop); Z = zo['min'][2]-.4; p = contorno_coperchio(9.); pz, filo = 2.4, .72; v, f = [], []
    onda = lambda x, y: Z+.9*np.sin(x/37+y/60)*np.sin(y/45)*np.clip(np.minimum((Y-6-y)/30, (y-(Y0 or 14))/30), 0, 1)
    d = p[p[:, 0] > 0]; o = np.argsort(d[:, 1]); ys, xs = d[o, 1], d[o, 0]; dentro = lambda x, y: (y > (Y0+6.6 if Y0 else max(8, ys[0]))) & (y < Y-3) & (np.abs(x) < np.interp(y, ys, xs))
    for verso in (1, -1):
        u, n = np.array([1, verso])/math.sqrt(2), np.array([-verso, 1])/math.sqrt(2); q = pz/math.sqrt(2)
        for i in range(-170 if not Y0 else -230, 171 if not Y0 else 231):
            c = np.array([0, (Y0+Y)/2 if Y0 else 128.])+n*q*i; s = np.arange(-260, 260, .5); r = c+u*s[:, None]; ok = np.flatnonzero(dentro(r[:, 0], r[:, 1]))
            if len(ok) < 6: continue
            a, b = s[ok[0]], s[ok[-1]]; m = c+u*np.linspace(a, b, max(2, round((b-a)/11)+1))[:, None]; k = len(v)
            for x, y in m:
                z = float(onda(x, y))-.12*verso
                v += [(x-n[0]*filo/2, y-n[1]*filo/2, z), (x, y, z-.26), (x+n[0]*filo/2, y+n[1]*filo/2, z)]
            f += [(k+3*j+w, k+3*j+3+w, k+3*j+4+w, k+3*j+1+w)[::-verso] for j in range(len(m)-1) for w in (0, 1)]
    rete_ = g.oggetto('organizer_mesh', np.array(v, float), f, M['rete_fine'], org)
    # bordino arancione, con la fascia che scende alla parete
    i = [k for k in range(g.NC) if p[k, 1] < Y]; a = min(k for k in i if p[k, 0] < 0); giro = list(range(a, g.NC))+[k for k in i if k < a]; q = np.c_[p[giro], np.full(len(giro), Z-.2)]; w, m = contorno_coperchio(2.4)[giro], contorno_coperchio(6.2)[giro]
    if Y0:   # sopra lo scomparto basso la rete ha un lato inferiore suo
        def chiude(r):
            c = contorno_coperchio(r); y = Y0+r-2.4; L = larghezza(c, y); R = 16-r*.6; l = c[(c[:, 0] < 0) & (c[:, 1] < Y) & (c[:, 1] > y+R)]; a = np.linspace(math.pi, 1.5*math.pi, 14); an = np.c_[-L+R+R*np.cos(a), y+R+R*np.sin(a)]; return g.ricampiona(np.vstack([l, an, an[::-1]*[-1, 1], l[::-1]*[-1, 1]]), 900, False)[0]
        q, w, m = np.c_[chiude(9.), np.full(900, Z-.2)], chiude(2.4), chiude(6.2); giro = list(range(900)); sotto = np.abs(w[:, 1]-Y0) < .6; zf = g.P-7.5
        superficie('organizer_wall', [np.c_[w[sotto], np.full(sotto.sum(), k)] for k in np.linspace(Z-2.2, zf, 6)], M['fodera'], org, chiusa=False, verso=(0, -400, Z))
    dentro_ = q[:, :2]
    g.tubo('organizer_piping', q[::2], (0, 0, -1), g.tondo(2.6, 12), M['fodera'], org); superficie('organizer_band', [q[::2], np.c_[(dentro_+w)[::2]/2, np.full(len(giro[::2]), Z-2.0)], np.c_[w[::2], np.full(len(giro[::2]), Z-2.2)]], M['fodera'], org, chiusa=False, verso=(0, 235, -200))
    g.semina('organizer_stitch', np.c_[m, np.full(len(m), Z-1.9)], (0, 0, -1), 4.2, (2.9, .8, .75), M['filo_int'], org)
    L = larghezza(p, Y)-1; x = np.linspace(-L, L, 90); r = np.c_[x, np.full(90, Y), np.full(90, Z-.6)]; n = np.array([0, 0, -1.]); XZ = L-9
    apre = lambda i, x, y: np.array([0, -10, -46])*corsa(i, x, XZ, 40)*float(np.clip((min(y, Y)-Y+134)/134, 0, 1))**1.6; giu_, su_ = (lambda a, j: (float(a[0]), Y, True)), (lambda a, j: (float(a[0]), Y, False))
    forme(rete_, lambda a, j: (float(a[0]), float(a[1]), True), None, apre)
    # solo per l'app: superficie invisibile che fa l'ombra media della rete, senza le bande dei fili troppo sottili per la mappa
    lim = lambda y: float(np.interp(y, ys, xs)); om = superficie('organizer_ombra', [[(a, y, float(onda(a, y))+.5) for a in np.linspace(-lim(y), lim(y), 48)] for y in np.linspace(Y0+7 if Y0 else max(10, ys[0]+1), Y-3, 30)], M['rete_ombra'], org, chiusa=False); om.hide_render = True; forme(om, lambda a, j: (float(a[0]), float(a[1]), True), None, apre)
    for s, k, w in ((1, 'su', su_), (-1, 'giu', giu_)):
        forme(g.tubo('organizer_tape_'+k, r+[0, s*4.35, 0], n, g.rettangolo(8.3, 1.1, .4, 2), M['nastro'], org), w, None, apre); forme(g.tubo('organizer_edge_'+k, r+[0, s*9.4, -.4], n, g.tondo(1.5, 8, 1.1), M['fodera' if s > 0 else 'nastro'], org), w, None, apre)
        q = r+n*1.1+[0, s*1.0, 0]; denti_zip('organizer_teeth_'+k, q[1:-1] if s < 0 else q[1:-1]+[1.35, 0, 0], s, 2.7, (1.4, 3.5, 1.9), L, Y, None, apre, M, org)
    giu = np.array([(L-14+.02*k, Y-k, Z-4.2) for k in np.linspace(5, 36, 12)]); scorri(g.cursore('slider_organizer', (L-14, Y, Z-.6), (1, 0, 0), n, giu, np.broadcast_to(n, giu.shape), M, org), None, 2*(L-14))
def tasca_alta(Bl, M, cop):
    """Tasca a soffietto con zip (quote del 28): piatta da vuota, si apre fino a Z 118,6 per la custodia degli occhiali.
    Forme: `piena` e `apre1…4`, la zip aperta fino a un quarto, metà, tre quarti, tutta. Le seconde si sommano alla prima."""
    top = g.gruppo('top', cop); p = contorno_coperchio(3.4); zt = g.Z_['top']; YZ, FINE_Y, XZ, F, N = zt['max'][1]-24., zt['max'][1]-2., float(zt['max'][0]), zt['min'][2]-1.4, np.array([0, 0, -1.]); mem = {}; YR = g.Z_['organizer']['max'][1]+16.
    def fodera(x, y):
        c = (round(x, 2), round(y, 2))
        if c not in mem: h = Bl.ray_cast(Vector((x, y, 100)), Vector((0, 0, 1))); mem[c] = min(g.P-18.1, (h[0].z if h[0] else g.P-18.)-.9)+.25*math.sin(x/23+y/31)-.9*(1-min(1, abs(x)/120)**2)*float(g.liscio(YZ-74, YZ-10, y)*g.liscio(FINE_Y, FINE_Y-16, y))+1.2*float(g.liscio(FINE_Y-6, FINE_Y, y))
        return mem[c]
    def piena(x, y):
        """Dove va, a tasca piena, il punto che da vuota sta in (x, y)."""
        z = fodera(x, y); k = float(g.liscio(100, 90.5, abs(x)))
        if y <= YZ: q = np.array([x, y+12*float(g.liscio(YZ-57, YZ, y)), z+(F-z)*float(g.liscio(YZ-66, YZ-57, y))])
        else:   # sopra la zip la stoffa gira sullo spigolo e torna alla fodera
            a = y-YZ; r = 6.; fondo = fodera(x, FINE_Y); s = max(0, a-7)/(FINE_Y-YZ-7)*(math.pi/2*r+fondo-F-r); w = min(s/r, math.pi/2); q = np.array([x, YZ+12+min(a, 7)+r*math.sin(w), F+r*(1-math.cos(w))+max(0, s-math.pi/2*r)])
        return np.array([x, y, z])*(1-k)+q*k
    def apre(i, x, y):
        """Abbassamento del lembo inferiore quando il cursore è arrivato alla posizione i."""
        t = max(0, (min(y, YZ)-YZ+62)/62); return np.array([0, -37*t**1.3, -9*t-17*math.sin(math.pi*t**.8)])*corsa(i, x, XZ)
    va = lambda x, y: piena(x, y)-(x, y, fodera(x, y))
    righe = np.r_[np.linspace(YR+10, YZ-69, 28), np.linspace(YZ-67, YZ-55, 13), np.linspace(YZ-52.5, YZ-3, 24), np.linspace(YZ+3, YZ+7, 4), np.linspace(YZ+8, FINE_Y, 22)]; taglio = 28+13+24-1
    dx = np.r_[np.linspace(0, XZ, 46), np.linspace(89.4, 101, 13)]; ordine = lambda y: np.r_[dx, np.linspace(104, max(108, larghezza(p, y)), 8)]; col = lambda y: np.r_[-ordine(y)[:0:-1], ordine(y)]; nc = len(col(YZ-114))
    v = np.array([(x, y, fodera(x, y)) for y in righe for x in col(y)]); b = np.array([piena(x, y) for x, y, _ in v]); f = [q for i, q in enumerate(g.griglia(len(righe), nc, False)) if not (i//(nc-1) == taglio and abs(v[q].mean(0)[0]) < XZ)]
    c = b[:, :].reshape(len(righe), nc, 3); U, V = np.zeros((len(righe), nc)), np.zeros((len(righe), nc)); U[:, 1:] = np.cumsum(np.linalg.norm(np.diff(c, axis=1), axis=2), 1).max(0); V[1:] = np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=2).max(1))[:, None]
    k = f[0]; f = [tuple(int(i) for i in (q[::-1] if np.cross(v[k[1]]-v[k[0]], v[k[3]]-v[k[0]])[2] > 0 else q)) for q in f]; o = g.oggetto('top_pocket', v, f, M['fodera'], top, np.stack([U, V], -1).reshape(-1, 2)); forme(o, lambda a, j: (v[j][0], v[j][1], j//nc <= taglio), va, apre)
    # nastri, orli, denti: ogni pezzo segue rigidamente il punto della zip che ha accanto
    xs = np.linspace(-XZ, XZ, 80); bordo = lambda y, e: np.array([(x, y, fodera(x, YZ)-e) for x in xs])
    for lato, s in (('giu', -1), ('su', 1)):
        vicino = lambda a, j, s=s: (float(np.clip(a[0], -XZ, XZ)), YZ, s < 0)
        forme(g.tubo('top_tape_'+lato, bordo(YZ+s*3.0, .3), N, g.rettangolo(5.6, 1, .4, 2), M['nastro'], top), vicino, va, apre)
        forme(g.tubo('top_edge_'+lato, bordo(YZ+s*6.2, .7), N, g.tondo(1.5, 8, 1.1), M['fodera'], top), vicino, va, apre)
        q = bordo(YZ+s*.95, 1.5); q = q[1:-1] if s < 0 else q+np.array([1.15, 0, 0]); denti_zip('top_teeth_'+lato, q, s, 2.3, (1.15, 3.3, 1.8), XZ, YZ, va, apre, M, top)
        forme(g.semina('top_stitch_'+lato, bordo(YZ+s*9.4, .5), N, 4.2, (2.9, .8, .75), M['filo_int'], top), (lambda a, j: (float(a[0]), YZ-9.4, True)) if s < 0 else (lambda a, j: (float(a[0]), YZ+6.9, False)), va, apre)
    for k, x in enumerate((-XZ-1.2, XZ+1.2)): z = fodera(x, YZ)-.9; forme(g.tubo(f'top_end{k}', np.array([(x, YZ-6.6, z), (x, YZ, z-.2), (x, YZ+6.6, z)]), N, g.tondo(1.6, 8, 1.3), M['fodera'], top), lambda a, j, x=x: (x, YZ, False), va, apre)
    g.semina('top_stitch_low', np.array([(x, YR+13.5, fodera(x, YR+13.5)-.3) for x in np.linspace(-larghezza(p, YR+13)+2, larghezza(p, YR+13)-2, 90)]), N, 4.2, (2.9, .8, .75), M['filo_int'], top)
    # cursore a zip chiusa, dal lato della cerniera opposto come quello della rete; nelle forme scorre soltanto
    x0 = XZ-5; z0 = fodera(x0, YZ)-1.0; giu = np.array([(x0+.02*k, YZ-k, min(z0, fodera(x0, YZ-k))-3.6) for k in np.linspace(5, 32, 12)])
    scorri(g.cursore('top_slider', (x0, YZ, z0), (1, 0, 0), N, giu, np.broadcast_to(N, giu.shape), M, top), va(x0, YZ), 2*XZ-10)

# ---------------------------------------------------------------- chiavi di forma e fotogrammi
def origine(o):
    q, d = o.parent, np.zeros(3)
    while q is not None: d += np.array([q.location.x, q.location.z, -q.location.y])*1000; q = q.parent
    return d
def lettura(o): v = np.empty(len(o.data.vertices)*3); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3)*1000; return np.c_[v[:, 0], v[:, 2], -v[:, 1]]+origine(o)
def chiave(o, nome, v):
    if o.data.shape_keys is None: o.shape_key_add(name='base', from_mix=False)
    k = o.shape_key_add(name=nome, from_mix=False); k.data.foreach_set('co', B3(np.asarray(v)-origine(o)).ravel()); k.value = 0; return k
def sequenza(o, forme, tempi):
    """Passa da una forma alla successiva; la prima è la base."""
    K = [chiave(o, f'passo{i}', v) for i, v in enumerate(forme[1:], 1)]
    for i, k in enumerate(K, 1):
        for j in (i-1, i, i+1):
            if j < len(forme): k.value = float(j == i); k.keyframe_insert('value', frame=tempi[j])
        if i > 1: k.value = 0; k.keyframe_insert('value', frame=tempi[0])
    lineare(o.data.shape_keys)
def lineare(d):
    a = d.animation_data and d.animation_data.action
    if not a: return
    for l in a.layers:
        for s in l.strips:
            for b in s.channelbags:
                for c in b.fcurves:
                    for q in c.keyframe_points: q.interpolation = 'LINEAR'
def quadro(p, t, n):
    """Matrice (Blender) del riferimento con origine p, tangente t e normale n in mm."""
    t = g.norma(np.asarray(t, float)); n = np.asarray(n, float); n = g.norma(n-t*(n@t)); l = np.cross(n, t); m = Matrix(np.c_[B3(t)*1000, B3(l)*1000, B3(n)*1000].tolist()).to_4x4(); m.translation = Vector(B3(p)); return m
def rigido(o, M0, matrici, tempi, perno=(0, 0, 0)):
    """Moto rigido da M0 a ogni matrice. perno: origine del padre in mm, se non è quella dello zaino."""
    c = Vector(B3(perno))
    o.rotation_mode = 'QUATERNION'; prec = None
    for m, t in zip(matrici, tempi):
        u = m @ M0.inverted(); loc, q, _ = u.decompose(); loc = u @ c-c
        if prec is not None and prec.dot(q) < 0: q.negate()
        prec = q; o.location = loc; o.rotation_quaternion = q; o.keyframe_insert('location', frame=t); o.keyframe_insert('rotation_quaternion', frame=t)
    lineare(o); o.location = (0, 0, 0); o.rotation_quaternion = (1, 0, 0, 0)

# ---------------------------------------------------------------- cinghie con fibbia a sgancio
def cammino(y, ingombri):
    """Percorso teso fra le due pareti sopra gli ingombri [(x0, x1, z)]: involucro superiore nel piano XZ."""
    A, Zb = g.Z_['main']['max'][0]+2., g.Z_['main']['min'][2]+1.4; q = [(-A, Zb), (A, Zb)]+[(x, z+2.6) for a, b, z in ingombri for x in (a-1, b+1)]; q = sorted(q); h = []
    for c in q:
        while len(h) > 1 and (h[-1][0]-h[-2][0])*(c[1]-h[-2][1])-(h[-1][1]-h[-2][1])*(c[0]-h[-2][0]) >= 0: h.pop()
        h.append(c)
    return np.array(h)
def meta(h, s, n=64):
    """Metà del cammino, dalla parete al centro: punti e direzioni locali (verso l'interno positivo)."""
    h = h if s < 0 else h[::-1]; o = []
    for a, b in zip(h[:-1], h[1:]):
        if (a[0]*s > 0) and (b[0]*s > 0) or a[0]*s > 0 and b[0]*s <= 0: o.append(a)
        if a[0]*s > 0 and b[0]*s <= 0: k = a[0]/(a[0]-b[0]); o.append(a+(b-a)*k); break
    q = np.array(o)
    if len(q) < 2: q = np.array([h[0], [0, h[0][1]]])
    q, _ = g.ricampiona(q, n, False); q = g.ammorbidisci(q, 3); d = np.diff(q, axis=0); return q[0], np.arctan2(d[:, 1], -d[:, 0]*s), np.linalg.norm(d, axis=1)
def da_angoli(p0, an, l, s): return np.vstack([p0, p0+np.cumsum(np.c_[-np.cos(an)*l*s, np.sin(an)*l], 0)])
def cinghie(M, corpo, ingombri):
    F = np.linspace(0, 1, 9); tempi = [T_FIB[0]+(T_FIB[1]-T_FIB[0])*t for t in F]; esiti = []
    for nome, y in zip(('compressionLower', 'compressionUpper'), Y_CINGHIE):
        gr = g.gruppo(nome, corpo); h = cammino(y, [(a[0], b[0], b[2]) for a, b in ingombri if a[1] < y+14 and b[1] > y-14])
        for s, lato in ((1, 'r'), (-1, 'l')):
            p0, an, l = meta(h, s); u = np.cumsum(l)-l/2; su = g.ZC+5-p0[1]; fin = math.radians(203 if s > 0 else 192)
            lib = np.where(u < su, math.pi/2, math.pi/2+(fin-math.pi/2)*g.liscio(su-2, su+44, u)); P = [da_angoli(p0, an*(1-dolce(t))+lib*dolce(t), l, s) for t in F]
            tre = [np.c_[q[:, 0], np.full(len(q), y), q[:, 1]] for q in P]; T = [g.norma(np.gradient(q, axis=0)) for q in tre]; N = [np.cross([0, 1., 0], t)*(1 if s < 0 else -1) for t in T]; N = [n*np.sign((n[len(n)//8:]*0+n[len(n)//8:]).mean(0)@np.array([0, 0, 1.]) or 1) if i == 0 else n for i, n in enumerate(N)]
            for i in range(1, len(N)): N[i] = N[i]*np.sign((N[i]*N[i-1]).sum(1).mean())
            sez = g.rettangolo(25, 1.7, .6, 3); m = len(tre[0])-7; o = g.tubo(f'{nome}_web_{lato}', tre[0][:m], N[0][:m], sez, M['cinghia'], gr)
            def corpo_tubo(p, n): t = g.norma(np.gradient(p, axis=0)); L = g.norma(np.cross(t, n)); K = np.cross(L, t); a = np.array(sez); return (p[:, None]+L[:, None]*a[None, :, 0, None]+K[:, None]*a[None, :, 1, None]).reshape(-1, 3)
            sequenza(o, [corpo_tubo(p[:m], n[:m]) for p, n in zip(tre, N)], tempi)
            for pezzo, i in (('buckle', len(tre[0])-1), ('ring', 9)):
                e = g.gruppo(f'{nome}_{pezzo}_{lato}', gr); i0 = min(i, len(tre[0])-6) if pezzo == 'buckle' else i; c, t, n = tre[0][i], T[0][i0], N[0][i0]; (fibbia if pezzo == 'buckle' else anello)(f'{nome}_{pezzo}_{lato}', c, t, n, s > 0, M, e)
                rigido(e, quadro(c, t, n), [quadro(q[i], a[i0], b[i0]) for q, a, b in zip(tre, T, N)], tempi)
        esiti.append(h)
    return esiti
def barra(nome, a, b, n, w, h, M, padre, r=1.4): return g.tubo(nome, linea(np.asarray(a, float), np.asarray(b, float), 4), n, g.rettangolo(w, h, min(r, h/2-.05, w/2-.05)), M['fibbia'], padre)
def anello(nome, c, t, n, _, M, padre):
    y = np.array([0, 1., 0]); c = c+n*1.2
    for k in (-8, 8): barra(f'{nome}_y{k}', c+t*k-y*16.5, c+t*k+y*16.5, n, 4.6, 4.4, M, padre)
    barra(f'{nome}_c', c-y*15, c+y*15, n, 4.0, 3.0, M, padre)
    for k in (-15.6, 15.6): barra(f'{nome}_t{k}', c+y*k-t*9.5, c+y*k+t*9.5, n, 4.4, 4.6, M, padre)
def antiorario(q): x, y = np.array([(a, b) for a, b, _ in q]).T; return q if (x*np.roll(y, -1)-np.roll(x, -1)*y).sum() > 0 else q[::-1]
def fibbia(nome, c, t, n, femmina, M, padre):
    """c è il centro della fibbia chiusa, t punta verso il centro."""
    y = np.array([0, 1., 0]); c = c+n*2.2; b = lambda k, *a, **q: barra(f'{nome}_{k}', *a, M, padre, **q); o = g.oggetti; R = np.stack([np.cross(t, n), t, n], 1); p = o.Pezzo()      # colonne: larghezza, lunghezza, spessore
    specchia = lambda q: q+[(-x, v, r) for x, v, r in q[::-1]]
    if femmina:   # guscio con due finestre laterali da cui sporgono i denti a molla
        q = specchia([(16.5, -26, 3), (16.5, -16, 2), (13.2, -13, 2.5), (13.2, -5.5, 2.5), (16.4, -2.8, 1.6), (16.4, 2.8, 1.6), (8, 2.8, 4), (3.5, .4, 5)]); p.prisma(o.raccorda(antiorario(q)), -4.1, 4.1, 'f', .9, 1.1, R=R, t=c, seg=4); p.prisma(o.rett(-8, 8, -21, -8, 2.5), 4.0, 4.35, 'f', 0, .35, R=R, t=c); fine = 26
    else:         # telaio, due bracci elastici con dente e linguetta centrale di guida
        q = specchia([(15.6, -25, 3), (15.6, -11, 2), (14.4, -4, 5), (14.3, 1.6, 1.5), (16.6, 4.6, 1.3), (15.2, 9.5, 3), (12.4, 15, 1.4), (9.6, 15, 1.4), (10.2, -6.5, 2), (3.6, -6.5, 1.5), (3.2, 12, 1.8)]); p.prisma(o.raccorda(antiorario(q)), -2.7, 2.7, 'f', .7, .7, R=R, t=c, seg=3); p.prisma(o.rett(-13.5, 13.5, -23, -11.5, 2.5), 2.6, 3.4, 'f', 0, .7, R=R, t=c); fine = 25
    p.crea(nome+'_body', padre, None, [M['fibbia']])
    for s in (-15, 15): b(f'lato{s}', c-t*(fine-2)+y*s, c-t*(fine+12)+y*s, n, 4.2, 5.2)
    b('fondo', c-t*(fine+12)-y*16.5, c-t*(fine+12)+y*16.5, n, 4.6, 5.0); b('mezzo', c-t*(fine+5)-y*15, c-t*(fine+5)+y*15, n, 3.0, 3.4)

# ---------------------------------------------------------------- piega in tessuto, spallacci, cursori, coperchio
def bordo_perno(y0, y1):
    """Colonne del profilo lungo il perno. Il piano di lavoro è (verso fuori, Z): a sinistra −X, sul fondo −Y; `monta` riporta in tre dimensioni."""
    h = g.D['hinge']['point']
    if g.BASSO: col = [i for i in range(g.NC) if g.PR[i, 1] < 8 and abs(g.PR[i, 0]) <= y1]; col.sort(key=lambda i: -g.PR[i, 0]); return col, h[1], 156., lambda i: g.PR[i, 1], lambda c, z: np.stack([np.broadcast_to(g.PR[col, 0][:, None], c.shape), c, z], -1), (0, -600, g.ZC), (0, 190*g.SY, g.ZC)
    col = [i for i in range(g.NC) if g.PR[i, 0] < -60 and y0 <= g.PR[i, 1] <= y1]; return col, h[0], 156.-g.W, lambda i: g.PR[i, 0]+g.W, lambda c, z: np.stack([c, np.broadcast_to(g.PR[col, 1][:, None], c.shape), z], -1), (-600, 190*g.SY, g.ZC), (0, 190*g.SY, g.ZC)
def piega(M, corpo):
    """Tessuto fra i due bordi sul fianco sinistro: a ogni angolo l'arco passa dalla parte del perno."""
    hz = g.ZC; col, hx, sp, scosta, monta, fuori, _ = bordo_perno(34., g.FBX if g.BASSO else g.YP); ang = np.linspace(0, 180+OLTRE, 9); F = []
    for a in ang:
        r = math.radians(a); ruota = lambda p: np.array([hx+(p[0]-hx)*math.cos(r)-(p[1]-hz)*math.sin(r), hz+(p[0]-hx)*math.sin(r)+(p[1]-hz)*math.cos(r)]); righe = []
        for i in col:
            dx = scosta(i)+sp; A = [np.array([-157.0+dx, hz-17]), np.array([-157.9+dx, hz-11]), np.array([-158.7+dx, hz-6])]; b = [np.array([-156.3+dx, hz+6]), np.array([-155.4+dx, hz+11]), np.array([-154.4+dx, hz+17])]; b = [ruota(q) for q in b]
            v = np.array([hx, hz])-(A[-1]+b[0])/2; m = np.linalg.norm(v); c = np.array([hx, hz])+(v/m*2.2 if m > .5 else np.array([-math.cos(r/2), math.sin(r/2)])*2.2); t = np.linspace(0, 1, 9)[1:-1, None]
            righe.append(np.vstack([A, (1-t)**2*A[-1]+2*t*(1-t)*c+t*t*b[0], b]))
        q = np.array(righe); F.append(monta(q[:, :, 0], q[:, :, 1]))
    o = superficie('fold_textile', F[0], M['piega'], corpo, chiusa=False, verso=fuori, uvda=F[-1]); te = [tempo_angolo(a) for a in ang]; sequenza(o, [f.reshape(-1, 3) for f in F], te); return o
def copripiega(M, corpo):
    """Fascia interna: a zaino aperto copre i due bordi, da chiuso si ripiega nella fessura."""
    hz = g.ZC; col, hx, sp, scosta, monta, _, dentro = bordo_perno(38., g.FBX-3 if g.BASSO else g.YP-3); ang = np.linspace(0, 180+OLTRE, 13); F = []
    for a in ang:
        r = math.radians(a); ruota = lambda p: np.array([hx+(p[0]-hx)*math.cos(r)-(p[1]-hz)*math.sin(r), hz+(p[0]-hx)*math.sin(r)+(p[1]-hz)*math.cos(r)]); righe = []
        for i in col:
            dx = scosta(i)+sp; A = [np.array(q)+[dx, 0] for q in ((-147.7, hz-12), (-147.8, hz-6), (-149.3, hz-2.0), (-151.5, hz-1.4))]; b = [ruota(np.array(q)+[dx, 0]) for q in ((-151.2, hz+.9), (-148.8, hz+1.2), (-146.5, hz+4.5), (-146.4, hz+10))]
            t = np.linspace(0, 1, 9)[1:-1, None]; m = (A[-1]+b[0])/2; v = np.array([hx, hz])-m; k = np.linalg.norm(v); d = v/k if k > 1.5 else np.array([-math.cos(r/2), math.sin(r/2)]); c = m+d*(5.0 if a < 40 else 3.2); righe.append(np.vstack([A, (1-t)**2*A[-1]+2*t*(1-t)*c+t*t*b[0], b]))
        q = np.array(righe); F.append(monta(q[:, :, 0], q[:, :, 1]))
    o = superficie('fold_cover', F[0], M['piega'], corpo, chiusa=False, verso=dentro, uvda=F[-1]); sequenza(o, [f.reshape(-1, 3) for f in F], [tempo_angolo(a) for a in ang])
def angolo(f):
    """Angolo del coperchio al fotogramma f: si socchiude mentre la zip finisce, poi ruota."""
    a, b = T_COP; s = 3.0*dolce((f-a)/(T_ZIP[1]-a)); return s+(180+OLTRE-3)*dolce((f-T_ZIP[1])/(b-T_ZIP[1])) if f > T_ZIP[1] else s
def tempo_angolo(a):
    f = np.linspace(T_COP[0], T_COP[1], 2000); return float(np.interp(a, [angolo(x) for x in f], f))
def cursori(corpo):
    for nome, c, percorso, scia in g.ANIM['cursori']:
        o = bpy.data.objects[nome]; n = 24; idx = np.linspace(0, len(percorso)-1, n).round().astype(int); Q = lambda j: quadro(g.PZ[j]+g.NZ[j]*.4, np.r_[g.PZ[(j-2) % g.NC][:2]-g.PZ[(j+2) % g.NC][:2], 0], g.NZ[j]); m = [Q(percorso[i]) for i in idx]
        t = [T_ZIP[0]+4+(T_ZIP[1]-T_ZIP[0]-4)*k/(n-1) for k in range(n)]; rigido(o, Q(c), [m[0]]+m, [T_ZIP[0]]+t)
        # il cordino, steso nella scia del cursore
        j = c; p, nn = g.PZ[j]+g.NZ[j]*.4, g.NZ[j]; tt = g.norma(np.r_[g.PZ[(j-2) % g.NC][:2]-g.PZ[(j+2) % g.NC][:2], 0])*scia; k = np.linspace(4, 50, 16)[:, None]; giu = p+tt*k+nn*(4.2-.012*k); tmp = g.cursore('tmp_', p, g.PZ[(j-1) % g.NC]-g.PZ[j], nn, giu, np.broadcast_to(nn, giu.shape), g.ANIM['M'], corpo)
        for q in ('_cord', '_tip'):
            a, b = bpy.data.objects[nome+q], bpy.data.objects['tmp_'+q]; ke = chiave(a, 'scia', lettura(b))
            for f, v in ((T_ZIP[0]-2, 0), (T_ZIP[0]+4, 1)): ke.value = v; ke.keyframe_insert('value', frame=f)
            ke.value = 0
        for q in list(tmp.children): bpy.data.objects.remove(q)
        bpy.data.objects.remove(tmp)
def anima(bag, posa, M, corpo):
    cern = bpy.data.objects['hinge']; cern.rotation_mode = 'XYZ'
    k, s = (0, 1) if g.BASSO else (2, -1)
    for f in range(T_COP[0], T_COP[1]+1): cern.rotation_euler[k] = s*math.radians(angolo(f)); cern.keyframe_insert('rotation_euler', index=k, frame=f)
    lineare(cern); cern.rotation_euler[k] = 0
    # spallacci schiacciati: stessa costruzione su un percorso piatto
    prima = set(bpy.data.objects); g.spallacci(M, corpo, piatti=True); nuovi = [o for o in bpy.data.objects if o not in prima]; coppie = [(bpy.data.objects[o.name.rsplit('.', 1)[0]], o) for o in nuovi]; alto, basso = [], []
    for a, b in coppie:
        k = chiave(a, 'appoggiato', lettura(b)); alto.append(lettura(a)); basso.append(lettura(b))
        for f, v in ((T_POSA[0]+9, 0), (T_POSA[1], 1)): k.value = v; k.keyframe_insert('value', frame=f)
        k.value = 0; lineare(a.data.shape_keys)
    for o in nuovi: bpy.data.objects.remove(o)
    piedi = [lettura(o) for o in bpy.data.objects if o.name.startswith('foot')]; alto, basso = np.vstack(alto+piedi), np.vstack(basso+piedi); posa.rotation_mode = 'XYZ'
    for f in range(T_POSA[0], T_POSA[1]+1):
        t = dolce((f-T_POSA[0])/(T_POSA[1]-T_POSA[0])); a = t*math.pi/2; k = float(np.clip((f-T_POSA[0]-9)/(T_POSA[1]-T_POSA[0]-9), 0, 1)); v = alto*(1-k)+basso*k; h = (v[:, 1]*math.cos(a)+v[:, 2]*math.sin(a)).min(); posa.rotation_euler[0] = -a; posa.location = (0 if g.BASSO else .16*g.SX*t, 0 if g.BASSO else -.24*g.SY*t, max(0, -h)/1000)
        posa.keyframe_insert('rotation_euler', index=0, frame=f); posa.keyframe_insert('location', frame=f)
    lineare(posa); print(f'  spallacci schiacciati: lo zaino appoggia a {posa.location.z*1000:.1f} mm'); posa['appoggio'] = posa.location.z*1000; posa.rotation_euler[0] = 0; posa.location = (0, 0, 0)
    if 'door' in g.FORMA: anima_porta()
    s = bpy.context.scene; s.frame_start, s.frame_end, s.render.fps = 0, PORTA[1] if 'door' in g.FORMA else FINE, FPS

# ---------------------------------------------------------------- dispositivi e controllo del movimento
def dispositivo(nome, a, b, tipo, padre):
    c = rettango(a[0], b[0], a[1], b[1], 13, 13); m = g.semplice('dev_'+nome, (.17, .175, .19) if tipo == 'laptop' else (.02, .021, .024), .42 if tipo == 'laptop' else .16)
    if tipo == 'laptop': m.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .85; m.diffuse_color = (.3, .31, .33, 1)
    o = cuscino(nome, c, a[2], b[2], m, padre, bordo=2.6)
    if tipo == 'tablet': t = g.semplice('dev_bordo', (.42, .43, .45), .3); t.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .9; k = rettango(a[0]-.05, b[0]+.05, a[1]-.05, b[1]+.05, 13, 13); z = (a[2]+b[2])/2; g.tubo(nome+'_frame', np.c_[k, np.full(len(k), z)], (0, 0, 1), g.rettangolo(1.6, 5.4, .7), t, padre, chiuso=True)
    return o
def urti(gradi=range(0, 181, 4)):
    """Compenetrazioni fra coperchio e corpo lungo l'arco, esclusi i bordi cuciti che si toccano per costruzione."""
    def giro(a):
        r = math.radians(a if g.BASSO else -a); c, q = math.cos(r), math.sin(r); return np.array([[1, 0, 0], [0, c, -q], [0, q, c]]) if g.BASSO else np.array([[c, -q, 0], [q, c, 0], [0, 0, 1]])
    s = bpy.context.scene; dg = None; no = ('zip', 'piping', 'fold', 'slider', 'stitch', 'strap', 'ladder', 'handle', 'rear', 'base_', 'diag', 'front_seam', 'back_piping'); es = {}
    def alberi(nodo, saltati):
        o = [q for q in bpy.data.objects[nodo].children_recursive if q.type == 'MESH' and not q.name.startswith(no) and 'stitch' not in q.name and 'slider' not in q.name]; r = []
        for q in o:
            e = q.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh(); w = np.array(q.matrix_world); v = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)@w[:3, :3].T+w[:3, 3]; f = [tuple(p.vertices) for p in me.polygons if len(p.vertices) < 5]; e.to_mesh_clear(); r.append((q.name, v, f))
        return r
    s.frame_set(T_ZIP[1]-6); cern = bpy.data.objects['hinge']; lid, body = alberi('lid', 0), alberi('body', 0); iv = bpy.data.objects['bagRoot'].matrix_world.inverted(); I = np.array(iv); porta = lambda v: v@I[:3, :3].T+I[:3, 3]; r0 = np.array((iv @ cern.matrix_world).inverted())
    lid = [(n, porta(v)@r0[:3, :3].T+r0[:3, 3], f) for n, v, f in lid]; body = [(n, BVHTree.FromPolygons(porta(v).tolist(), f)) for n, v, f in body]; L = np.array(cern.location)
    for a in list(gradi)+list(range(181, 192)):
        R = giro(a)
        for n, v, f in lid:
            t = BVHTree.FromPolygons((v@R.T+L).tolist(), f)
            for m, q in body:
                k = len(t.overlap(q))
                if k: es.setdefault(f'{n} × {m}', []).append((a, k))
    basso = lambda O: min(((v@giro(180+O).T+L)[:, 1]*-1).min() for n, v, f in lid)*1000+bpy.data.objects['pose'].get('appoggio', 0)
    print('URTI altezza del coperchio dal tavolo:', {180+o: round(basso(o)) for o in range(0, 12, 2)}); print('URTI', 'nessuno' if not es else {k: f'{v[0][0]}–{v[-1][0]}°, max {max(x[1] for x in v)}' for k, v in es.items()}); s.frame_set(0); return es
def costruisci(ns, B, M, corpo, cop, ingombri=()):
    prepara(ns); M['filo_int'] = g.materiale('thread_int', '#D06A30', .7); M['rete_fine'] = g.materiale('mesh_fine', g.MT['sRGB']['zip'], .89, tono=1.4); M['rete_ombra'] = g.materiale('mesh_ombra', (0, 0, 0), 1.)
    fodera_corpo(M, corpo); imbottitura(M, corpo); Bl = fodera_coperchio(B, M, cop); custodie(M, corpo); rete(M, cop); tasca_alta(Bl, M, cop) if 'top' in g.Z_ else None; tramezzo(M, corpo) if 'base' in g.Z_ else None; cinghie(M, corpo, ingombri); piega(M, corpo); copripiega(M, corpo); cursori(corpo)

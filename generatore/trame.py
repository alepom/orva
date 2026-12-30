"""ORVA 28, mappe di superficie originali e ripetibili (colore, normale, rugosità). Uso: blender -b --python trame.py -- [nomi]
Le stesse immagini servono a Blender e all'app. Ogni mappa si ripete senza giunte sul lato indicato in LATO (mm)."""
import bpy, json, math, sys, time
import numpy as np
from pathlib import Path
OUT = Path(__file__).resolve().parents[1]/'texture'; OUT.mkdir(exist_ok=True)
LATO = dict(segni=110.0, nylon=67.2, fodera=57.6, cinghia=25.2, rete=30.0, pelle=24.0, rovere=1600.0, intonaco=900.0, grana=16.0, spazzolato=40.0, pagine=30.0, grinze=330.0, maglia=24.0)
def rumore(n, sx, sy, seme):
    """Rumore gaussiano periodico; sx, sy sono le lunghezze di correlazione in pixel."""
    r = np.random.default_rng(seme).standard_normal((n, n)).astype(np.float32); fx, fy = np.fft.rfftfreq(n)[None], np.fft.fftfreq(n)[:, None]
    q = np.fft.irfft2(np.fft.rfft2(r)*np.exp(-2*np.pi**2*((fx*sx)**2+(fy*sy)**2)), s=(n, n)); return (q/q.std()).astype(np.float32)
sm = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
def scrivi(nome, tipo, a, dati):
    a = np.clip(a, 0, 1); a = np.repeat(a[..., None], 3, 2) if a.ndim == 2 else a; h, w = a.shape[:2]; im = bpy.data.images.new(nome+tipo, w, h, alpha=False, float_buffer=False); im.colorspace_settings.name = 'Non-Color' if dati else 'sRGB'
    b = np.ones((h, w, 4), np.float32); b[..., :3] = a; im.pixels.foreach_set(b.ravel()); im.filepath_raw = str(OUT/f'{nome}_{tipo}.png'); im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)
def normale(h, lato):
    """h in mm, lato in mm; asse Y verso l'alto dell'immagine."""
    n = h.shape[0]; p = lato/n; dx = (np.roll(h, -1, 1)-np.roll(h, 1, 1))/(2*p); dy = (np.roll(h, -1, 0)-np.roll(h, 1, 0))/(2*p); v = np.stack([-dx, -dy, np.ones_like(h)], -1); return v/np.linalg.norm(v, axis=-1, keepdims=True)*.5+.5
def passa_basso(a, sx, sy):
    n = a.shape[0]; fx, fy = np.fft.rfftfreq(n)[None], np.fft.fftfreq(n)[:, None]; return np.fft.irfft2(np.fft.rfft2(a)*np.exp(-2*np.pi**2*((fx*sx)**2+(fy*sy)**2)), s=a.shape).astype(np.float32)
def griglia(n): x = (np.arange(n, dtype=np.float32)+.5)/n; return np.meshgrid(x, x)
def tessuto(nome, kx, ky, n=4096, alt=.16, ondula=.10, fibre=.05, mischia=.10, chiari=.0, seme=1, armatura='tela', rug=(.72, .92)):
    X, Y = griglia(n); px = n/kx; py = n/ky
    u = X*kx+ondula*rumore(n, px*.5, py*3, seme); v = Y*ky+ondula*rumore(n, px*3, py*.5, seme+1); iu, iv = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = u-iu, v-iv
    s = np.where((iu+iv) % 2 == 0, 1., -1.) if armatura == 'tela' else np.where((iu+iv) % 4 < 2, 1., -1.)
    gu, gv = 1.10+.13*rumore(n, px*.4, py*4, seme+13), 1.10+.13*rumore(n, px*4, py*.4, seme+14); pu, pv = np.sqrt(np.clip(1-((2*fu-1)*gu)**2*.97, 0, 1)), np.sqrt(np.clip(1-((2*fv-1)*gv)**2*.97, 0, 1)); zo = .5*s*np.cos(np.pi*(fv-.5))+.62*pu; zt = -.5*s*np.cos(np.pi*(fu-.5))+.62*pv; ord_ = zo > zt; h = np.where(ord_, zo, zt)
    filo = np.where(ord_, rumore(n, px*.28, py*9, seme+2), rumore(n, px*9, py*.28, seme+12))   # ogni filo cambia tono lungo il suo percorso, non da un capo all'altro
    # fibrille ritorte: striature inclinate lungo il filo
    fo = np.sin(2*np.pi*(fu*5+v*1.6))*.5+rumore(n, px*.05, py*.5, seme+3)*.5; ft = np.sin(2*np.pi*(fv*5+u*1.6))*.5+rumore(n, px*.5, py*.05, seme+4)*.5; f = np.where(ord_, fo, ft)
    hm = (h-h.min())/np.ptp(h); grande = rumore(n, n/14, n/14, seme+5)
    lanuggine = np.maximum(rumore(n, px*.9, px*.045, seme+6)-2.5, 0)+np.maximum(rumore(n, px*.045, px*.9, seme+7)-2.5, 0)
    c = (.22+.78*sm(.16, .82, hm))*(1+mischia*filo)*(1+.09*f)*(1+.03*grande); c = c*(1+chiari*np.maximum(np.where(ord_, rumore(n, px*.2, py*1.2, seme+8), rumore(n, px*1.2, py*.2, seme+9))-.8, 0)); c = c/c.mean()*.62+lanuggine*.10; m = c.mean(); c = c-.86*(passa_basso(c, px*.9, py*.9)-m)   # senza variazioni larghe la ripetizione non si legge
    H = alt*(hm+fibre*f+.10*filo*hm+.25*lanuggine); scrivi(nome, 'colore', c, False); scrivi(nome, 'normale', normale(H.astype(np.float32), LATO[nome]), True); scrivi(nome, 'rugosita', rug[1]-(rug[1]-rug[0])*sm(.5, 1, hm)+.03*f, True); return float(np.clip(c, 0, 1).mean())
def rete(nome='rete', n=2048, passo=10):
    """Maglia tridimensionale: fori ovali sfalsati, coste lavorate a punto."""
    X, Y = griglia(n); kx, ky = passo, 2*round(passo/.866/2); d = np.full((n, n), 9., np.float32)
    for o in (0, 1):
        x = X*kx+.5*o; y = (Y*ky+o)/2; dx = (x-np.floor(x)-.5); dy = (y-np.floor(y)-.5)*2*.866; d = np.minimum(d, np.sqrt((dx*1.08)**2+(dy*.94)**2))
    d = d+.012*rumore(n, 7, 7, 40); costa = sm(.24, .40, d); m = np.sin(2*np.pi*(X*kx*4+Y*ky*2))*np.sin(2*np.pi*(X*kx*4-Y*ky*2)); f = rumore(n, 1.6, 6, 41)
    h = costa*(1+.10*m+.03*f)+.12*np.minimum(d/.24, 1)**3; c = .07+.75*costa*(1+.22*m+.08*f)*(1+.04*rumore(n, 150, 150, 42)); scrivi(nome, 'colore', c, False); scrivi(nome, 'normale', normale((h*.75).astype(np.float32), LATO[nome]), True); scrivi(nome, 'rugosita', .90-.10*costa, True); return float(np.clip(c, 0, 1).mean())
def pelle(nome='pelle', n=1024, k=20):
    """Grana a ciottoli: celle di Voronoi periodiche, bordo dato dalla differenza fra le due distanze minori."""
    X, Y = griglia(n); r = np.random.default_rng(50); J = r.uniform(.12, .88, (k, k, 2)).astype(np.float32); A = r.standard_normal((k, k)).astype(np.float32)
    u, v = X*k+.10*rumore(n, 12, 12, 51), Y*k+.10*rumore(n, 12, 12, 52); iu, iv = np.floor(u).astype(int), np.floor(v).astype(int); f1 = np.full((n, n), 9., np.float32); f2 = f1.copy(); al = np.zeros((n, n), np.float32)
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            q = J[(iv+dy) % k, (iu+dx) % k]; d = np.hypot(iu+dx+q[..., 0]-u, (iv+dy+q[..., 1]-v)*1.15); m = d < f1; f2 = np.where(m, f1, np.minimum(f2, d)); al = np.where(m, A[(iv+dy) % k, (iu+dx) % k], al); f1 = np.minimum(f1, d)
    c = sm(0, .42, f2-f1); h = c**.7*(1+.10*al)+.05*rumore(n, 3, 3, 53)+.03*rumore(n, 1, 1, 54); scrivi(nome, 'colore', .50+.24*c+.02*al, False); scrivi(nome, 'normale', normale((h*.17).astype(np.float32), LATO[nome]), True); scrivi(nome, 'rugosita', .72-.22*c+.02*rumore(n, 2, 2, 55), True); return .68
def grana(nome='grana', n=1024):
    """Sabbiatura fine: plastiche goffrate, vernice a polvere, alluminio anodizzato."""
    h = .7*rumore(n, 5, 5, 80)+.4*rumore(n, 2, 2, 81); scrivi(nome, 'colore', .80+.012*h, False); scrivi(nome, 'normale', normale((h*.0085).astype(np.float32), LATO[nome]), True); scrivi(nome, 'rugosita', .60+.03*h, True); return .8
def spazzolato(nome='spazzolato', n=1024):
    """Righe di tornitura lungo u."""
    h = .6*rumore(n, 420, .8, 82)+.4*rumore(n, 240, 2.2, 83)+.25*rumore(n, 90, .6, 86); scrivi(nome, 'colore', .80+.014*h, False); scrivi(nome, 'normale', normale((h*.0026).astype(np.float32), LATO[nome]), True); scrivi(nome, 'rugosita', .60+.07*h, True); return .8
def pagine(nome='pagine', n=1024):
    """Taglio del libro: fogli lungo u, variazioni leggere lungo v."""
    h = rumore(n, 1.3, 260, 84)+.5*rumore(n, 5, 400, 85); scrivi(nome, 'colore', .80+.055*h, False); scrivi(nome, 'normale', normale((h*.035).astype(np.float32), LATO[nome]), True); scrivi(nome, 'rugosita', .9+.02*h, True); return .8
def rovere(nome='rovere', n=4096):
    """Doghe in rovere: anelli a fiamma, pori allungati nel legno primaticcio, specchiature."""
    X, Y = griglia(n); L = LATO[nome]; x, y = X*L, Y*L; doghe = 10; larg = L/doghe; id_ = np.floor(y/larg).astype(int); yy = y-(id_+.5)*larg; r = np.random.default_rng(60); C = lambda s: r.uniform(-s, s, doghe)[id_]
    mm = n/L; ond = rumore(n, 170*mm, 26*mm, 61); fine = rumore(n, 60*mm, 5*mm, 62); cx = C(30); prof = 34+r.uniform(-14, 26, doghe)[id_]; pend = C(.028)
    R = np.hypot(yy-cx+4.5*ond, prof+pend*(x-L/2)*2.0+9*ond+3*np.sin(2*np.pi*X*2+C(3)))+.9*fine; passo = r.uniform(2.4, 3.9, doghe)[id_]; t = R/passo; t = t-np.floor(t); tardivo = sm(.35, .93, t)*(1-sm(.95, 1., t))
    poro = .55*sm(1.35, 2.2, rumore(n, 2.4*mm, .5, 63))*(1-sm(.10, .55, t)*.75); fibra = rumore(n, 14*mm, .32*mm, 64); specchi = sm(2.2, 3.0, rumore(n, 2.6*mm, .7*mm, 65)); macro = rumore(n, 110*mm, 34*mm, 66)
    ton = r.uniform(-.15, .15, doghe)[id_]; k = np.clip(.30+.36*tardivo+.075*fibra+.10*macro+ton, 0, 1)[..., None]; chiaro, scuro = np.array([.745, .605, .430]), np.array([.585, .430, .275]); c = chiaro*(1-k)+scuro*k; c = c*(1-.55*poro[..., None])+np.array([.07, .06, .045])*specchi[..., None]*.6
    giunto = np.minimum(np.abs(yy+larg/2), np.abs(yy-larg/2)); g = np.exp(-(giunto/.55)**2); c = c*(1-.62*g[..., None]); h = -.09*poro-.02*tardivo+.012*fibra-.45*g
    scrivi(nome, 'colore', c, False); scrivi(nome, 'normale', normale(h.astype(np.float32), L), True); scrivi(nome, 'rugosita', .50+.10*tardivo+.22*poro-.05*specchi+.03*macro, True); return .6
def grinze(nome='grinze', n=1024):
    """Pendenze di un tessuto stropicciato: creste vive che si piegano e si incrociano, piani distesi fra l'una e l'altra. Rosso e verde = pendenza per 1 mm di altezza totale."""
    X, Y = np.meshgrid(np.arange(n), np.arange(n)); prendi = lambda a, dx, dy: a[(Y+dy.astype(int)) % n, (X+dx.astype(int)) % n]
    def creste(sx, sy, s, storce, acuta): w1, w2 = rumore(n, 60, 60, s+1)*storce, rumore(n, 60, 60, s+2)*storce; a = np.abs(prendi(rumore(n, sx, sy, s), w1, w2)); return np.exp(-a*acuta)*sm(-.6, 1.1, rumore(n, 85, 85, s+3))
    h = .50*creste(30, 105, 91, 26, 2.6)+.42*creste(105, 28, 95, 26, 2.6)+.26*creste(17, 46, 101, 18, 3.2)+.20*creste(44, 15, 106, 18, 3.2)+.22*rumore(n, 70, 70, 111)+.035*rumore(n, 10, 10, 112); h = passa_basso(h.astype(np.float32), 2.2, 2.2); h = (h-h.min())/np.ptp(h); p = LATO[nome]/n
    dx, dy = (np.roll(h, -1, 1)-np.roll(h, 1, 1))/(2*p), (np.roll(h, -1, 0)-np.roll(h, 1, 0))/(2*p); print('  pendenza massima', np.abs(dx).max(), np.abs(dy).max()); scrivi(nome, 'pendenza', np.stack([.5+dx*4.4, .5+dy*4.4, h], -1), True); scrivi(nome, 'altezza', h, True); return .5
def segni(nome='segni', n=2048):
    """Tracce dell'uso: rosso = impronte e aloni, verde = graffi sottili, blu = granelli di polvere e peluzzi."""
    r = np.random.default_rng(140); mm = n/LATO[nome]; A = np.arange(n, dtype=np.float32); X, Y = np.meshgrid(A, A); giro = lambda a: (a+n/2) % n-n/2; R = np.zeros((n, n), np.float32)
    storta = rumore(n, 2.2*mm, 2.2*mm, 141); chiazze = rumore(n, 1.6*mm, 1.6*mm, 142)
    for k in range(9):
        cx, cy, a = r.uniform(0, n), r.uniform(0, n), r.uniform(0, math.pi); dx, dy = giro(X-cx)/mm, giro(Y-cy)/mm; u, v = dx*np.cos(a)+dy*np.sin(a), -dx*np.sin(a)+dy*np.cos(a); q = np.hypot(u/6.6, v/9.4); m = sm(1.05, .55, q)
        g = np.hypot(u*1.15, (v+2.2)*.8)+.35*storta+.5*np.arctan2(v+2.2, u)/np.pi; R = np.maximum(R, m*(.30+.70*sm(-.15, .35, np.sin(2*np.pi*g/.52)))*sm(-1.3, .5, chiazze)*r.uniform(.5, 1))
    t = math.radians(28); R = np.clip(R+.22*sm(.5, 1.9, rumore(n, 9*mm, 1.1*mm, 143))+.16*sm(.6, 1.8, rumore(n, 6*mm, 6*mm, 144)), 0, 1); G = np.zeros((n, n), np.float32); B = np.zeros((n, n), np.float32)
    def tratto(M, x, y, a, lung, curva, forza, spesso):
        for i in range(int(lung)):
            a += curva; x += math.cos(a); y += math.sin(a); xi, yi = int(math.floor(x)), int(math.floor(y)); fx, fy = x-xi, y-yi; e = forza*min(1, min(i, lung-i)/(lung*.25))
            for ox, oy, w in ((0, 0, (1-fx)*(1-fy)), (1, 0, fx*(1-fy)), (0, 1, (1-fx)*fy), (1, 1, fx*fy)): j, l = (yi+oy) % n, (xi+ox) % n; M[j, l] = max(M[j, l], e*w*spesso)
    for k in range(260): tratto(G, r.uniform(0, n), r.uniform(0, n), r.uniform(0, 6.28), r.uniform(3, 26)*mm, r.normal(0, .0009), r.uniform(.15, 1)**2, 1.6)
    for k in range(26): tratto(B, r.uniform(0, n), r.uniform(0, n), r.uniform(0, 6.28), r.uniform(.6, 2.6)*mm, r.normal(0, .035), r.uniform(.4, .9), 1.5)
    for k in range(1500):
        x, y, s = r.uniform(0, n), r.uniform(0, n), r.uniform(.5, 1)**3*2.4+.5; xi, yi = int(x), int(y); L = int(s*3)+1; j, l = np.mgrid[-L:L+1, -L:L+1]; M = np.exp(-((l+xi-x)**2+(j+yi-y)**2)/(2*s*s))*r.uniform(.3, 1); np.maximum.at(B, ((j+yi) % n, (l+xi) % n), M)
    scrivi(nome, 'vari', np.stack([R, np.clip(G, 0, 1), np.clip(B, 0, 1)], -1), True); return .5
def intonaco(nome='intonaco', n=2048):
    a = rumore(n, 90, 90, 70); b = rumore(n, 14, 14, 71); c = rumore(n, 2.2, 2.2, 72); d = rumore(n, 60, 9, 73); h = .55*a+.16*b+.05*c+.12*d; scrivi(nome, 'colore', .80+.022*a+.012*b+.010*c, False); scrivi(nome, 'normale', normale((h*.55).astype(np.float32), LATO[nome]), True); scrivi(nome, 'rugosita', .90+.02*b, True); return .8
def maglia(nome='maglia', n=1024, kx=16, ky=22):
    """Felpa in maglia rasata: colonne di punti a V, pelo corto sollevato."""
    X, Y = griglia(n); u = X*kx+.05*rumore(n, 20, 60, 100); v = Y*ky+.07*rumore(n, 60, 20, 101); fx = np.abs(u-np.floor(u)-.5); gamba = np.sqrt(np.clip(1-((fx-.25)/.27)**2, 0, 1)); t = v+fx*1.5; passo = .5+.5*np.cos(2*np.pi*t)
    r = np.random.default_rng(102).standard_normal((ky, kx)); m = r[np.floor(t).astype(int) % ky, np.floor(u).astype(int) % kx]; pelo = rumore(n, 1.0, 3.2, 103); h = gamba*(.45+.55*passo)+.10*pelo; c = (.50+.50*sm(.05, .85, h))*(1+.05*m)*(1+.07*pelo)
    c = c/c.mean()*.62; b = c.mean(); c = c-.9*(passa_basso(c.astype(np.float32), 40, 30)-b); scrivi(nome, 'colore', c, False); scrivi(nome, 'normale', normale((h*.17).astype(np.float32), LATO[nome]), True); scrivi(nome, 'rugosita', .97-.07*sm(.3, 1, h), True); return float(np.clip(c, 0, 1).mean())
TUTTE = dict(segni=segni, maglia=maglia, nylon=lambda: tessuto('nylon', 96, 96, alt=.24, ondula=.12, mischia=.058, chiari=.12, seme=10), fodera=lambda: tessuto('fodera', 96, 96, alt=.18, ondula=.15, mischia=.058, chiari=.18, seme=20, rug=(.82, .96)),
    cinghia=lambda: tessuto('cinghia', 42, 18, alt=.42, ondula=.06, mischia=.06, chiari=.10, seme=30, rug=(.55, .82)), rete=rete, pelle=pelle, grana=grana, spazzolato=spazzolato, pagine=pagine, grinze=grinze, rovere=rovere, intonaco=intonaco)
if __name__ == '__main__':
    arg = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []; f = OUT/'trame.json'; q = json.loads(f.read_text()) if f.exists() else {}
    for k in arg or TUTTE: t = time.time(); q[k] = dict(lato=LATO[k], media=round(TUTTE[k](), 4)); print(k, q[k], f'{time.time()-t:.1f} s', flush=True)
    q = {**(json.loads(f.read_text()) if f.exists() else {}), **{k: q[k] for k in arg or TUTTE}}; f.write_text(json.dumps(q, indent=1))   # altri processi possono aver scritto nel frattempo

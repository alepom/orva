"""ORVA 20, 28 e 35, esportazione per l'app: modelli GLB, materiali, panorama della luce e curva colore, tutto dalla stessa scena di Blender.
blender -b --factory-startup --python esporta.py -- [--modello 20|28|35] --cosa zaino|oggetti|studio [--nomi a,b] [--luce mattino|tramonto|limbo] --carico nessuno --dove <cartella>
Lo zaino è vuoto; tasche, fibbie e ogni oggetto sono file a parte, che l'app dispone sul carico scelto."""
import sys; from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
import bpy, json, math, time
import numpy as np
import orva
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from mathutils.interpolate import poly_3d_calc
OUT = Path(orva.opz('dove', '')); 
def conta():
    dg = bpy.context.evaluated_depsgraph_get(); r = []
    for o in bpy.data.objects:
        if o.type != 'MESH': continue
        e = o.evaluated_get(dg); m = e.to_mesh(); m.calc_loop_triangles(); r.append((len(m.loop_triangles), o.name, len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0)); e.to_mesh_clear()
    return sorted(r, reverse=True)
QUOTE = dict(back_shell=.26, front_shell=.34, bottle=.35, sweat=.36, lining_lid=.45, lining_body=.7, zipBody=.6, zipLid=.6, diag_teeth=.6, piping_lid=.35, piping_body=.35, back_piping=.35, sleeve_tablet=.35, sleeve_notebook=.35, zip_tape_lid=.4, zip_tape_body=.4, ulivo=.45, door_front_shell=.5, door_lining_lid=.8)
VARIA = ('item_', 'cargo', 'compression', 'pocket_', 'top_', 'organizer', 'sleeve_')
def raddrizza():
    """Nel browser le ombre dipendono dal verso delle facce: ogni solido chiuso deve guardare all'esterno."""
    import bmesh; n = 0
    for o in bpy.data.objects:
        if o.type != 'MESH': continue
        b = bmesh.new(); b.from_mesh(o.data); q = o
        while q and not q.name.startswith('item_'): q = q.parent
        if q and not o.data.has_custom_normals:   # un oggetto è fatto di tanti pezzi: ognuno va controllato da sé
            visti, giri = set(), []
            for f in b.faces:
                if f in visti: continue
                pila, isola = [f], []; visti.add(f)
                while pila:
                    k = pila.pop(); isola.append(k)
                    for e in k.edges:
                        for z in e.link_faces:
                            if z not in visti: visti.add(z); pila.append(z)
                c = sum((k.calc_center_median() for k in isola), Vector())/len(isola); chiusa = not any(e.is_boundary for k in isola for e in k.edges)
                v = sum((k.calc_center_median()-c).dot(k.normal)*k.calc_area() for k in isola); a = sum(k.calc_area() for k in isola)
                if v < 0 and o.data.materials[isola[0].material_index].name.split('.')[0] != 'obj_fleece_in' and (chiusa or len(isola) > 40 and abs(v) > a*2e-4): giri += isola
            if giri: bmesh.ops.reverse_faces(b, faces=giri); b.to_mesh(o.data); n += 1; print('  GIRATE', o.name, len(giri))
            b.free(); continue
        if not any(e.is_boundary for e in b.edges) and b.calc_volume(signed=True) < 0: o.data.flip_normals(); n += 1
        b.free()
    print('RADDRIZZATI', n)
def giunte(o):
    """Le giunte della trama restano intatte: i loro vertici non partecipano alla riduzione."""
    m = o.data; n = len(m.loops); g = o.vertex_groups.new(name='mobile')
    if not m.uv_layers: g.add(list(range(len(m.vertices))), 1., 'REPLACE'); return
    u = np.empty(n*2, np.float32); m.uv_layers[0].data.foreach_get('uv', u); u = u.reshape(-1, 2); i = np.empty(n, np.int32); m.loops.foreach_get('vertex_index', i); N = len(m.vertices); a, b = np.full((N, 2), 1e9, np.float32), np.full((N, 2), -1e9, np.float32); np.minimum.at(a, i, u); np.maximum.at(b, i, u)
    ok = (b-a).max(1) < .5
    if o.name == 'front_shell':   # il solco della zip diagonale è a mezzo millimetro dal nastro: non si tocca
        z = bpy.data.objects['diag_tape']; k = KDTree(len(z.data.vertices)); [k.insert(z.matrix_world @ v.co, v.index) for v in z.data.vertices]; k.balance(); ok &= np.array([k.find(o.matrix_world @ v.co)[2] > .010 for v in m.vertices])
    if 'door' in orva.FORMA and o.name in ('front_shell', 'lining_lid', 'door_front_shell', 'door_lining_lid'):   # il taglio dello sportello deve combaciare
        v = orva.interno.lettura(o); c = orva.interno.contorno_porta(); ok &= ~((v[:, 2] > orva.ZC+40) & (np.hypot(v[:, None, 0]-c[None, ::2, 0], v[:, None, 1]-c[None, ::2, 1]).min(1) < 9))
    g.add([int(x) for x in np.flatnonzero(ok)], 1., 'REPLACE')
def riproietta(m, f):
    """Riporta sulla mesh ridotta le coordinate esatte della trama originale; restituisce lo scarto massimo fra le due superfici, in mm."""
    f.calc_loop_triangles(); T = [tuple(t.vertices) for t in f.loop_triangles]; V = [v.co.copy() for v in f.vertices]; q = BVHTree.FromPolygons(V, T); scarto = 0.
    uf = f.uv_layers[0].data if f.uv_layers else None; um = m.uv_layers[0].data if m.uv_layers else None; giri = {}
    for l in m.loops: giri.setdefault(l.vertex_index, []).append(l.index)
    for v in m.vertices:
        c, _, i, d = q.find_nearest(v.co); scarto = max(scarto, d*1000)
        if um is None or v.index not in giri: continue
        L = giri[v.index]; a = um[L[0]].uv.copy()
        if any((um[j].uv-a).length > .5 for j in L): continue
        t = T[i]; w = poly_3d_calc([V[k] for k in t], c); z = sum((uf[j].uv*k for j, k in zip(f.loop_triangles[i].loops, w)), Vector((0, 0)))
        if (z-a).length < 6:
            for j in L: um[j].uv = z
    # anche al contrario: un punto a metà delle facce ridotte non deve stare lontano dall'originale
    for p in m.polygons: scarto = max(scarto, q.find_nearest(p.center)[3]*1000)
    return scarto
def alleggerisci():
    """Meno triangoli, stesse normali: la mesh ridotta riceve quelle dell'originale."""
    for n, q in QUOTE.items():
        o = bpy.data.objects.get(n)
        if o is None or o.data.shape_keys: continue
        dg = bpy.context.evaluated_depsgraph_get(); f = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); fonte = bpy.data.objects.new('fonte', f); bpy.context.scene.collection.objects.link(fonte); fonte.matrix_world = o.matrix_world
        o.modifiers.clear(); d = o.modifiers.new('riduci', 'DECIMATE'); d.ratio = q; giunte(o); d.vertex_group = 'mobile'; t = o.modifiers.new('normali', 'DATA_TRANSFER'); t.object = fonte; t.use_loop_data = True; t.data_types_loops = {'CUSTOM_NORMAL'}; t.loop_mapping = 'POLYINTERP_NEAREST'
        dg = bpy.context.evaluated_depsgraph_get(); m = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); o.modifiers.clear(); o.data = m; x = riproietta(m, f); print(f'  {"SCARTO" if x > .6 else "ok"} {n} {x:.2f} mm'); bpy.data.objects.remove(fonte)
def cuoci():
    """L'esportatore scarta le forme di chi ha una suddivisione: si calcolano prima, sulla mesh già suddivisa."""
    s = bpy.context.scene
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys and any(m.type == 'SUBSURF' for m in o.modifiers)]:
        K = o.data.shape_keys; nomi = [k.name for k in K.key_blocks[1:]]; assert len(nomi) == 1, (o.name, nomi); a = K.animation_data; azione, slot = a.action, a.action_slot; L = lambda m: np.array([v.co for v in m.vertices])
        s.frame_set(0); m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get()); s.frame_set(orva.interno.FINE); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); x = L(e.to_mesh()); e.to_mesh_clear(); s.frame_set(0)
        o.modifiers.clear(); o.data = m; o.shape_key_add(name='Basis'); k = o.shape_key_add(name=nomi[0], from_mix=False); k.data.foreach_set('co', x.astype(np.float32).ravel()); m.shape_keys.animation_data_create(); m.shape_keys.animation_data.action = azione; m.shape_keys.animation_data.action_slot = slot; print(f'  COTTA {o.name}: {len(x)} vertici, spostamento massimo {np.linalg.norm(x-L(m), axis=1).max()*1000:.0f} mm')
def scegli(varia):
    """Seleziona lo zaino fisso oppure ciò che cambia, sempre con i gruppi che lo portano."""
    def suo(o):
        while o: 
            if o.name.startswith(VARIA): return True
            o = o.parent
        return False
    bpy.ops.object.select_all(action='DESELECT'); q = [o for o in bpy.data.objects if suo(o) == varia and (o.type == 'MESH' or not varia)]
    for o in q:
        while o and not o.select_get(): o.select_set(True); o = o.parent
    return sorted({m.name for o in q if o.type == 'MESH' for m in o.data.materials if m})
def glb(nome, anim, scelti=False):
    bpy.ops.export_scene.gltf(filepath=str(OUT/f'{nome}.glb'), export_format='GLB', use_selection=scelti, export_image_format='NONE', export_materials='EXPORT', export_apply=True, export_animations=anim, export_animation_mode='SCENE', export_force_sampling=True, export_optimize_animation_size=True, export_morph=True, export_morph_normal=True, export_yup=True, export_extras=False, export_lights=False, export_cameras=False, export_texcoords=True, export_normals=True)
def registro(nome, soli=None): (OUT/f'{nome}.json').write_text(json.dumps({k: v for k, v in orva.REGISTRO.items() if soli is None or k in soli}, indent=1)); (OUT/'trame.json').write_text(json.dumps({k: dict(v, rug=orva.RUG.get(k, 1)) for k, v in orva.TRAME.items()}))
cosa = orva.opz('cosa', 'zaino'); orva.svuota()
if cosa == 'zaino':     # zaino vuoto, più le parti che l'app muove da sé: tasche con le loro forme, fibbie e anelli
    orva.costruisci(orva.opz('tinta', 'salvia')); bpy.context.scene.frame_set(0)
    for o in bpy.data.objects:
        if o.name.startswith('compression') and o.type == 'EMPTY': o.animation_data_clear(); o.location = (0, 0, 0); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (1, 0, 0, 0)
    for n in [o.name for o in bpy.data.objects if '_web_' in o.name and o.name.startswith('compression')]: bpy.data.objects.remove(bpy.data.objects[n])
    cuoci(); raddrizza(); alleggerisci(); c = conta(); print('TRIANGOLI', sum(x[0] for x in c), 'oggetti', len(c)); t = time.time()
    for k, varia in (('zaino', False), ('parti', True)): soli = scegli(varia); glb(k, True, True); registro(k, soli)
    (OUT/'cuciture.json').write_text(json.dumps(orva.CUCITURE, separators=(',', ':'))); print('CUCITURE', {k: sum(len(x) for x in v)//3 for k, v in orva.CUCITURE.items()})
    print(f'GLB {time.time()-t:.1f} s', {p.name: p.stat().st_size for p in OUT.glob('*.glb')})
elif cosa == 'oggetti':   # ogni oggetto del catalogo per conto suo, centrato sull'origine
    orva.oggetti.prepara(vars(orva)); orva.materiali()
    for n in orva.opz('nomi', ','.join(orva.oggetti.TUTTI)).split(','): orva.oggetti.TUTTI[n](orva.gruppo('item_'+n))
    raddrizza(); alleggerisci(); c = conta(); usati = set()
    for n in orva.opz('nomi', ','.join(orva.oggetti.TUTTI)).split(','):
        bpy.ops.object.select_all(action='DESELECT'); g = bpy.data.objects['item_'+n]; g.select_set(True); q = [o for o in g.children_recursive if o.type == 'MESH']; [o.select_set(True) for o in q]; usati |= {m.name for o in q for m in o.data.materials if m}; glb('oggetto-'+n, False, True)
    registro('oggetti', usati); print('OGGETTI', {x[1]: x[0] for x in c}, 'assenti', [m for m in usati if m not in orva.REGISTRO])
else:
    LUCE = orva.opz('luce', 'mattino'); orva.oggetti.prepara(vars(orva)); orva.studio(LUCE); s = bpy.context.scene
    # panorama 1024 × 512 dal centro del tavolo: finestre, stanza e luce rimbalzata da legno e muro
    c = bpy.data.cameras.new('pano'); o = bpy.data.objects.new('pano', c); s.collection.objects.link(o); s.camera = o; o.location = (0, -.20, .24); o.rotation_euler = (math.pi/2, 0, -math.pi/2); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'
    for q in bpy.data.objects:
        if q.name.startswith('ulivo'): q.visible_camera = False
    if LUCE == 'limbo':   # i pannelli luminosi non si vedono in camera: nel panorama li sostituiscono piani con la stessa radianza
        bpy.context.view_layer.update()
        for q in [q for q in bpy.data.objects if q.type == 'LIGHT' and q.data.type == 'AREA']:
            k = q.data.size/2; m = bpy.data.meshes.new('pannello'); m.from_pydata([(-k, -k, 0), (k, -k, 0), (k, k, 0), (-k, k, 0)], [], [(0, 1, 2, 3)]); e = bpy.data.materials.new('pannello'); e.use_nodes = True; n = e.node_tree.nodes; n.clear(); em, us = n.new('ShaderNodeEmission'), n.new('ShaderNodeOutputMaterial'); em.inputs[0].default_value = (*q.data.color, 1); em.inputs[1].default_value = q.data.energy/(math.pi*q.data.size**2); e.node_tree.links.new(em.outputs[0], us.inputs[0]); m.materials.append(e); x = bpy.data.objects.new('pannello', m); s.collection.objects.link(x); x.matrix_world = q.matrix_world.copy(); x.visible_diffuse = x.visible_glossy = x.visible_shadow = False
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices: d.use = d.type == 'OPTIX'
    s.render.engine = 'CYCLES'; s.cycles.device = 'GPU'; s.cycles.samples = 512; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = 1024, 512; s.render.image_settings.file_format = 'HDR'; s.render.filepath = str(OUT/f'ambiente-{LUCE}.hdr')
    if '--senza-panorama' not in orva.arg: bpy.ops.render.render(write_still=True); print('PANORAMA', LUCE)
    if LUCE != 'mattino': sys.exit(0)
    # curva colore di Blender (AgX, contrasto medio alto) come cubo 33³ in coordinate logaritmiche
    N = 33; a = 2**(np.arange(N)/(N-1)*(4.026069+12.47393)-12.47393); a[0] = 0; im = bpy.data.images.new('lut', N*N, N, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Linear Rec.709'; v = np.ones((N, N*N, 4), np.float32); R, G, B = np.meshgrid(a, a, a, indexing='ij')
    for b in range(N): v[:, b*N:(b+1)*N, 0] = a[None, :]; v[:, b*N:(b+1)*N, 1] = a[:, None]; v[:, b*N:(b+1)*N, 2] = a[b]
    im.pixels.foreach_set(v.ravel()); s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.view_settings.exposure = 0; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGB'; s.render.image_settings.color_depth = '8'; im.save_render(str(OUT/'lut.png'), scene=s); print('LUT ok')
    bpy.data.objects.remove(o); [bpy.data.objects.remove(q) for q in list(bpy.data.objects) if q.type == 'LIGHT' and not print('LUCE', q.name, q.data.type, q.data.energy, tuple(round(x, 3) for x in q.matrix_world.to_quaternion() @ Vector((0, 0, -1))))]
    orva.limbo(); alleggerisci(); glb('studio', False); registro('studio'); c = conta(); [print('  T', *x) for x in c]

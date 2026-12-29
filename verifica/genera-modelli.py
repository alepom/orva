"""Scrive dati/orva20.json e dati/orva35.json, e aggiunge a dati/orva28.json i soli campi di forma. python3 verifica/genera-modelli.py"""
import json; from pathlib import Path
D = Path(__file__).resolve().parents[1]/'dati'; base = json.loads((D/'orva28.json').read_text(encoding='utf-8'))
APRE = 'main_zip+lid_180+straps_off'
def z(id, label, a, b, exit, open, frame='body', **k): return dict(id=id, label=label, min=a, max=b, exit=exit, open=open, frame=frame, **k)
def modello(id, litri, corpo, massa, zone, cinghie, cern, forma, zipf, simbolo, note):
    x, y, p = corpo; return dict(id=id, version='1.0', units='mm', axes=base['axes'], origin=base['origin'], nominalLitres=litri, body=dict(min=[-x/2, 0, 0], max=[x/2, y, p], excludes=base['body']['excludes']), estimatedEmptyMassG=massa, clearance=2, hinge=cern, frontZip=zipf, emblem=dict(center=[0, simbolo, p], width=18), compressionStrapsY=cinghie, shape=forma, zones=zone, notes=note)
m20 = modello('orva20', 20, (290, 450, 170), 880, [
    z('main', 'Vano principale', [-131, 18, 43], [131, 418, 150], '+Z', APRE, upperLimitAbsXPlusY=478),
    z('notebook', 'Custodia computer', [-129, 18, 17], [129, 381, 40], '+Y', APRE),
    z('organizer', 'Rete nel pannello', [-115, 30, 153], [115, 230, 165], '+Y', 'main_zip+lid_180+mesh_zip', 'lid'),
    z('back', 'Tasca lombare', [-95, 66, 2], [95, 178, 14], '+Y', 'rear_zip'),
    z('side_r', 'Tasca destra estesa', [145, 22, 13], [231, 300, 99], '+Y', 'elastic', external=True)],
    [210], dict(point=[0, -4, 108], axis=[1, 0, 0], openDegrees=180), dict(domeStartY=290, domeExponent=3.3, baseSeamY=44, overOpenDegrees=8, feet=5, padding=.55), dict(start=[-131, 236, 170], end=[131, 296, 170]), 366,
    ['Modello dimostrativo «Città»: il pannello frontale si ribalta verso il basso, con il perno sul fondo.', 'Una sola custodia, nessuna tasca alta, una sola tasca laterale. Pesi e prezzo di fantasia.'])
m35 = modello('orva35', 35, (340, 550, 210), 1480, [
    z('main', 'Vano principale', [-156, 169, 58], [156, 518, 190], '+Z', APRE, upperLimitAbsXPlusY=592, subtract=['top']),
    z('base', 'Scomparto basso', [-156, 18, 58], [156, 166, 190], '+Z', 'base_zip'),
    z('notebook', 'Custodia computer', [-129, 26, 17], [129, 389, 40], '+Y', APRE),
    z('tablet', 'Custodia tablet', [-101, 28, 43], [101, 320, 55], '+Y', APRE),
    z('organizer', 'Rete nel coperchio', [-125, 178, 193], [125, 344, 205], '+Y', 'main_zip+lid_180+mesh_zip', 'lid'),
    z('top', 'Tasca alta', [-88, 430, 134], [88, 508, 190], '+Y', 'top_zip', 'lid'),
    z('back', 'Tasca lombare', [-95, 76, 2], [95, 200, 14], '+Y', 'rear_zip'),
    z('side_l', 'Tasca sinistra estesa', [-256, 22, 13], [-170, 300, 99], '+Y', 'elastic', external=True),
    z('side_r', 'Tasca destra estesa', [170, 22, 13], [256, 300, 99], '+Y', 'elastic', external=True)],
    [245, 383], dict(point=[-170, 0, 128], axis=[0, 1, 0], openDegrees=-180), dict(domeStartY=368, domeExponent=2.85, baseSeamY=184, overOpenDegrees=6, feet=0, door=dict(min=[-138, 21], max=[138, 167], hinge=[0, 19, 207], openDegrees=97)), dict(start=[-156, 262, 210], end=[156, 374, 210]), 448,
    ['Modello dimostrativo «Viaggio»: coperchio a libro e scomparto basso con sportello e zip propria.', 'Il tramezzo imbottito separa lo scomparto dal vano principale. Pesi e prezzo di fantasia.'])
base['shape'] = dict(domeStartY=300, domeExponent=2.85, baseSeamY=44, overOpenDegrees=6, feet=0)
for m in (m20, base, m35): (D/f"{m['id']}.json").write_text(json.dumps(m, indent=2, ensure_ascii=False)+'\n', encoding='utf-8'); print(m['id'], len(m['zones']))

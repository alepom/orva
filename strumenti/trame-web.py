"""Porta le trame da texture/ (PNG) a public/trame/ (WebP). python3 strumenti/trame-web.py [nomi]"""
import sys; from pathlib import Path; from PIL import Image
A = Path(__file__).resolve().parents[1]; LATO = dict(nylon=2048, fodera=2048, rovere=2048, segni=1024, grana=512, grinze=1024, pagine=512, spazzolato=512); SOLO = dict(grinze='pendenza')
for f in sorted((A/'texture').glob('*.png')):
    nome, tipo = f.stem.split('_')
    if (sys.argv[1:] and nome not in sys.argv[1:]) or tipo != SOLO.get(nome, tipo): continue
    i = Image.open(f).convert('RGB'); l = min(i.width, LATO.get(nome, 1024)); i = i.resize((l, l), Image.LANCZOS) if l != i.width else i; o = A/f'public/trame/{f.stem}.webp'; i.save(o, quality=dict(normale=84, pendenza=92, vari=84).get(tipo, 78), method=6); print(o.name, l, o.stat().st_size//1024, 'KB')

# ORVA

**[Prova lo zaino](https://alepom.github.io/orva/)** · **[Try it in English](https://alepom.github.io/orva/en/)** (serve un browser recente con WebGL2)

![I tre zaini, chiusi e aperti, con gli stessi oggetti dentro](docs/tre-modelli.jpg)

**Video, 1 minuto e 49 con musica:**

[![Guarda il video](docs/video.jpg)](https://alepom.github.io/orva/orva.mp4)

[Watch the video in English](https://alepom.github.io/orva/orva-en.mp4)

Uno zaino in 3D da provare prima di sceglierlo. Metti dentro quello che porti di solito: l'app trova un posto a ogni oggetto, ti dice che cosa resta fuori e ti mostra come recuperarlo.

I modelli sono costruiti in Blender con script Python e si esplorano in tempo reale nel browser. L'unica libreria nella pagina è Three.js.

## Che cosa si può fare

- **Riempirlo:** tre esempi pronti (Fotografo, Fine settimana, Viaggio), quindici oggetti da aggiungere uno alla volta, e i tuoi, scrivendo le misure.
- **Aprirlo:** la zip scorre, il coperchio si ribalta, le cinghie si sganciano. A zaino aperto gli oggetti si trascinano.
- **Guardarci dentro:** raggi X, vista esplosa e «Entra nello zaino», una visita con la camera che passa dalla zip e si muove solo dove c'è spazio libero.
- **Sapere come recuperare un oggetto:** «Come lo recupero?» mostra che cosa va spostato, in che ordine, con un'animazione.
- **Confrontare tre modelli:** 20, 28 e 35 litri, con gli stessi oggetti. Ognuno ha forma, vani e aperture proprie.
- **Condividere:** il link riapre la stessa configurazione. Non contiene i nomi che dai ai tuoi oggetti.
- **Usarlo in italiano o in inglese:** il pulsante in alto cambia lingua senza ricaricare la scena.

| Vista esplosa | Sportello basso del 35 litri |
|---|---|
| ![Vista esplosa del 28 litri](docs/esploso.jpg) | ![Sportello del 35 litri aperto, con fotocamera e obiettivo](docs/sportello.jpg) |

ORVA è un progetto dimostrativo. Marchio, prodotto, pesi e prezzi sono di fantasia. Il carrello non vende nulla e resta nel browser di chi guarda.

## Avvio

```bash
npm install
npm run dev
```

`npm run build` crea la versione da pubblicare in `dist/`.

## Come è fatto

| Cartella | Contenuto |
|---|---|
| `generatore/` | Script Python per Blender: zaini, oggetti, trame dei tessuti, luci, animazione ed esportazione |
| `dati/` | Misure degli zaini, dei vani e degli oggetti, carichi di esempio |
| `strumenti/ottimizza.mjs` | Comprime i modelli esportati da Blender |
| `src/motore.ts` | Riempimento: cerca una disposizione valida e calcola che cosa ostacola che cosa. Solo numeri, nessuna scena |
| `src/passaggi.ts` | Spazio libero fra gli oggetti e percorsi della camera |
| `src/resa.ts`, `materiali.ts`, `luce.ts` | Luci, ombre e materiali. A scena ferma l'immagine si affina accumulando fotogrammi, con la luce che rimbalza fra le superfici e la messa a fuoco automatica |
| `src/dettagli.ts` | Dettagli delle superfici: stoffa che si arriccia lungo le cuciture, polvere, graffi e spigoli consumati |
| `src/visita.ts`, `racconto.ts`, `trascina.ts` | Visita interna, recupero animato, trascinamento |
| `src/confronto.ts`, `link.ts`, `cesta.ts` | Confronto fra modelli, link condivisibile, carrello |
| `src/lingua.ts` | Italiano e inglese. I testi fissi sono in `index.html`, gli altri nel codice, uno accanto all'altro |
| `verifica/` | Prove automatiche e script che generano i dati di esempio |

### Rigenerare i modelli

Serve Blender 5.3. Le trame si creano una volta sola:

```bash
blender -b --factory-startup --python generatore/trame.py
blender -b --factory-startup --python generatore/orva.py -- --modello 28 --viste r01 --uscita rendering
```

`generatore/esporta.py` produce i file per l'app; `strumenti/ottimizza.mjs` li comprime e `strumenti/trame-web.py` converte le trame.

### Prove

```bash
node verifica/motore.mjs 28      # anche 20 e 35
node verifica/passaggi.mjs 28
node verifica/negozio.mjs
node verifica/controlla.mjs
```

Servono Node 24 o successivi.

## Limiti

- Gli ingombri sono scatole con 2 mm di margine, non le forme esatte.
- Con carichi molto pieni la ricerca si ferma dopo un numero fisso di tentativi: può dire che un oggetto non ci sta anche se un incastro esiste. È raro: una lista su 450 nelle prove.
- I volumi residui sono una stima.

## Pubblicazione del sito

GitHub Pages: avvia a mano il flusso "Pubblica su GitHub Pages" dalla scheda *Actions*, oppure:

```bash
gh workflow run pages.yml
```

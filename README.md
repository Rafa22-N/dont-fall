# Don't Fall

Gioco web per mobile: impila oggetti dalla forma irregolare senza far crollare la torre.
Tocca lo schermo (o clicca, o premi la barra spaziatrice) per far cadere l'oggetto che oscilla in cima.

- HTML, CSS e JavaScript puri, senza framework e senza build
- Fisica con [Matter.js](https://brm.io/matter-js/) 0.19 (incluso in `vendor/`)
- Disegno fatto a mano su `<canvas>`, suoni generati con la Web Audio API
- Progressive Web App: installabile su iPhone e Android, funziona offline

## File

| File | Cosa contiene |
|---|---|
| `index.html` | Il canvas, l'HUD (punteggio, record, combo, NEXT, pausa), schermate e pannelli |
| `style.css` | Stile di tutta l'interfaccia, temi, versioni compatte per schermi bassi |
| `manifest.webmanifest` | Descrizione dell'app installabile (nome, icone, colori) |
| `sw.js` | Service worker: cache dei file per il funzionamento offline |
| `vercel.json` | Intestazioni per Vercel (il service worker non va messo in cache) |
| `js/config.js` | **Tutte le impostazioni**: fisica, forme, difficoltà, punteggio, Perfect Drop, effetti, qualità |
| `js/main.js` | Flusso della partita, telecamera, input, interfaccia, qualità adattiva, PWA |
| `js/physics.js` | Mondo fisico Matter.js, passo fisso, zona d'appoggio dei pezzi |
| `js/pieces.js` | Generatore ponderato degli oggetti e costruzione delle forme |
| `js/scoring.js` | Punteggio, Perfect Drop, combo e moltiplicatore |
| `js/render.js` | Disegno su canvas (scena, particelle, anteprima NEXT) |
| `js/particles.js` | Particelle decorative (impatti, scintille, coriandoli, sfondo) |
| `js/audio.js` | Suoni generati con la Web Audio API |
| `js/haptics.js` | Vibrazioni leggere (dove il browser le supporta) |
| `js/storage.js` | Salvataggio versionato in localStorage (schema v2, migrazione dalla v1) |
| `js/progress.js` | Fine partita: statistiche, record, classifica locale, sblocchi |
| `js/themes.js` | I 6 temi e le loro condizioni di sblocco |
| `js/achievements.js` | Gli obiettivi |
| `js/daily.js` | Sfida del giorno: seed dalla data UTC, countdown |
| `js/ui.js` | Schermate, pannelli, messaggi, condivisione del punteggio |
| `js/rng.js` | Numeri casuali con seed |
| `vendor/` | Matter.js e il font Fredoka (licenze in `vendor/LICENSES.md`) |
| `assets/` | Logo, sfondi e piattaforme dei temi, icone, medaglie, icone dell'app |
| `tests/` | Test automatici |
| `tools/serve.py` | Server di sviluppo che non usa copie vecchie dei file |
| `tools/build_sw.py` | Aggiorna versione ed elenco file del service worker |

Gli oggetti che cadono non sono immagini: sono disegnati dal codice (`js/render.js`).
Così possono avere dimensioni casuali e la forma disegnata coincide sempre con quella fisica.

## Modalità e progressi

- **Classica:** sequenza di oggetti casuale. Il record e la classifica locale (top 10) valgono solo qui.
- **Sfida del giorno:** il seed del generatore deriva dalla data UTC, quindi nello stesso giorno
  tutti ricevono la stessa sequenza di oggetti (forme, dimensioni, colori, inclinazioni).
  La fisica può comunque comportarsi in modo leggermente diverso su dispositivi diversi.
  Ha un record giornaliero separato e si può riprovare quante volte si vuole.
- **Temi:** Dreamy Night, Cotton Candy, Mint Garden, Sunset, Ocean, Galaxy. Si sbloccano giocando
  e cambiano solo l'aspetto, mai la fisica.
- **Obiettivi e statistiche:** nel pannello Obiettivi (schede Obiettivi / Statistiche / Classifica).

Tutto è salvato solo sul dispositivo (localStorage): niente account, niente server.

## Provarlo in locale

Serve un piccolo server web: il codice è diviso in moduli (`type="module"`) e i browser
non li caricano aprendo `index.html` con doppio clic. Dalla cartella del progetto:

```powershell
python tools/serve.py
```

Poi apri <http://localhost:8000>.

Usa questo server invece di `python -m http.server`: quello semplice lascia che il browser
tenga copie vecchie dei file JavaScript, e dopo una modifica potresti vedere la versione precedente.

### Sull'iPhone (stessa rete Wi‑Fi)

1. Trova l'IP del PC: in PowerShell lancia `ipconfig` e cerca "Indirizzo IPv4" (es. `192.168.1.23`).
2. Su Safari dell'iPhone apri `http://192.168.1.23:8000`.
3. Se non si apre, consenti Python nel firewall di Windows per le reti private.

Così puoi giocare, ma **non** provare l'installazione e l'offline: i service worker funzionano
solo su HTTPS (o su `localhost`). Per quelli usa la versione pubblicata su Vercel.

Consigli:
- **Niente suono?** Controlla che l'iPhone non sia in modalità silenziosa: Safari silenzia la Web Audio API.
- **Niente vibrazioni su iPhone:** Safari non permette ai siti di far vibrare il telefono. Funzionano su Android (Chrome).

## Test automatici

Con il server avviato apri <http://localhost:8000/tests/>. La pagina simula partite intere senza
disegno (molto più veloce del tempo reale) e controlla fisica, punteggio, combo, generatore,
salvataggio, temi, sfida del giorno, situazioni limite, prestazioni e file della PWA.

## App installabile (PWA) e offline

### Installarla

- **iPhone (Safari):** apri il sito → pulsante **Condividi** → **Aggiungi alla schermata Home**.
  Si apre a schermo intero, con la sua icona.
- **Android (Chrome):** apri il sito → menu ⋮ → **Installa app** (o il banner che compare).
- **PC (Chrome/Edge):** icona di installazione nella barra degli indirizzi.

### Come funziona l'offline

Alla prima visita il service worker (`sw.js`) salva tutti i file del gioco (circa 1,1 MB).
Dalle volte successive li prende dalla cache: il gioco si apre anche in modalità aereo.

In locale (`localhost`) il service worker è **spento apposta**, altrimenti mentre modifichi il codice
vedresti sempre la versione in cache. Per provarlo in locale apri <http://localhost:8000/?sw=1>,
poi ferma il server e ricarica la pagina (sempre con `?sw=1`): il gioco si apre lo stesso.
Riaprendo <http://localhost:8000> senza `?sw=1` il service worker e la sua cache vengono rimossi.

### Pubblicare un aggiornamento

Prima di ogni pubblicazione lancia:

```powershell
python tools/build_sw.py
```

Lo script calcola una nuova versione dal contenuto dei file e aggiorna l'elenco in `sw.js`.
Chi ha già il gioco installato vedrà comparire **"Nuova versione disponibile — Aggiorna"**:
l'aggiornamento parte solo quando il giocatore lo tocca, mai a metà partita.
Se ti dimentichi lo script, i giocatori continueranno a vedere la versione vecchia.

## Pubblicarlo su GitHub + Vercel

### 1. Metti il progetto su GitHub

1. Crea un account su <https://github.com> e un nuovo repository vuoto (es. `dont-fall`), senza README.
2. Nella cartella del progetto:

```powershell
git init
git add .
git commit -m "Prima versione di Don't Fall"
git branch -M main
git remote add origin https://github.com/TUO-UTENTE/dont-fall.git
git push -u origin main
```

(Sostituisci `TUO-UTENTE` con il tuo nome utente GitHub.)

### 2. Pubblica con Vercel

1. Vai su <https://vercel.com> e accedi con l'account GitHub.
2. **Add New… → Project**, scegli il repository `dont-fall` e premi **Import**.
3. Impostazioni: **Framework Preset** `Other`, **Build Command** vuoto, **Output Directory** vuoto.
4. Premi **Deploy**. Avrai un indirizzo tipo `https://dont-fall.vercel.app` (già in HTTPS: la PWA funziona).

Da quel momento ogni `git push` sul ramo `main` ripubblica il gioco.
Ricorda: `python tools/build_sw.py` prima del commit.

## Prestazioni

- **Passo fisso:** la fisica avanza sempre di 1/60 s (in 3 sotto-passi), anche se lo schermo va a 120 Hz.
- **Sleeping:** i pezzi fermi "dormono" e non costano calcoli; quando atterra un nuovo pezzo si
  svegliano i 10 più in alto, così il suo peso si fa sentire.
- **Solo ciò che si vede:** i pezzi fuori dallo schermo non vengono disegnati.
- **Qualità adattiva:** se i frame restano lenti per alcuni secondi, il gioco riduce risoluzione
  (devicePixelRatio) e particelle. Impostazioni in `QUALITY` dentro `js/config.js`.
- **In pausa** la scena non viene ridisegnata; in background il gioco va in pausa da solo.
- Gli oggetti caduti svaniscono e vengono tolti dal mondo fisico.

## Come funziona (in breve)

- **Unità di mondo:** la fisica lavora in un mondo largo almeno 400 unità, scalato per riempire lo schermo.
- **devicePixelRatio:** il canvas interno ha fino a 3× i pixel su iPhone, così l'immagine è nitida.
- **Forme concave (L, T):** corpi composti da due rettangoli che si toccano senza sovrapporsi.
- **Perfect Drop:** si guarda la zona d'appoggio reale (i punti di contatto sotto l'oggetto), non la distanza dal centro.
- **Telecamera:** segue la cima della torre con un movimento morbido.

## Limiti noti

- La classifica è solo locale (servirebbe un server per una classifica online).
- La sequenza della sfida del giorno è identica per tutti; la fisica può differire leggermente tra dispositivi.
- Niente vibrazioni su iPhone (limite di Safari).

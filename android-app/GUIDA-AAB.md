# Fallivo per Android: come pubblicarlo su Google Play

Progetto: `D:\Siti\Giochi\Don't Fall\android-app`
- Package: `com.rafael.fallivo`
- versionCode 1 · versionName 1.0
- targetSdk 36 · minSdk 26

## 1. Crea l'app in AdMob (prima di pubblicare)
**Fatto:** app Fallivo e unità "Tra le partite" già create e inserite nel codice. L'app mostra ancora annunci di prova finché `ADMOB_LIVE` è `false`.
1. Vai su https://apps.admob.com → **App → Aggiungi app** → Android → "L'app è elencata in uno store?" **No** (per ora) → nome **Fallivo**.
2. Copia l'**ID app** (tipo `ca-app-pub-1035569536264476~1234567890`).
3. **Unità pubblicitarie → Aggiungi → Interstitial**, nome "Tra le partite". Copia l'**ID unità** (tipo `ca-app-pub-…/1234567890`).
4. Dai i due ID a Claude, oppure:
   - ID app → in `android\app\src\main\AndroidManifest.xml`, voce `com.google.android.gms.ads.APPLICATION_ID`;
   - ID unità → in `js\native.js`, `ADMOB.inter`.
5. Lascia `ADMOB_LIVE = false` finché l'app non è su Google Play e collegata allo store in AdMob. Poi mettila a `true`, aggiorna l'app e aggiungi `app-ads.txt` al sito.

> Cliccare i tuoi annunci veri può far bloccare l'account AdMob: per le prove usa sempre gli annunci di prova.

## 2. Apri il progetto in Android Studio
1. **File → Open** e scegli la cartella `D:\Siti\Giochi\Don't Fall\android-app\android`. Apri proprio la sottocartella **android**.
2. Se chiede **Trust project**, rispondi **Trust**. Aspetta la fine della sincronizzazione Gradle.

## 3. Prova l'app sul telefono (consigliato)
1. Sul telefono Android attiva **Opzioni sviluppatore** (Impostazioni → Info telefono → tocca 7 volte "Numero build") e poi **Debug USB**. Collega il cavo.
2. In Android Studio scegli il telefono in alto e premi ▶ **Run**.
3. Controlla che:
   - il gioco parta in verticale, con suoni e vibrazione;
   - il tasto **Indietro** chiuda i pannelli, metta in pausa, torni al menu e dal menu esca;
   - dopo qualche partita (almeno 3, e almeno 2 minuti) appaia un annuncio "Test Ad" quando tocchi **Gioca ancora** o **Home**;
   - la classifica mondiale funzioni (serve internet).

C'è anche un'APK già pronta da installare: `android\app\build\outputs\apk\debug\app-debug.apk`.

## 4. Genera il file .aab firmato
1. **Build → Generate Signed App Bundle or APK…** → **Android App Bundle** → **Next**.
2. **Key store path → Create new…** (solo la prima volta):
   - percorso FUORI dal progetto, per esempio `D:\Chiavi\fallivo-upload.jks`;
   - una password robusta, **Alias** `fallivo`, **Validity** 25 anni, **First and Last Name** compilato.
3. **Next** → variante **release** → **Create**.
4. Il file è `android-app\android\app\release\app-release.aab`.

> ⚠️ **Conserva il file .jks e le password** (copia su chiavetta o cloud): servono per ogni aggiornamento.

## 5. Carica su Google Play Console
1. https://play.google.com/console → **Crea app** → nome Fallivo, **Gioco**, **Gratuito**.
2. Lascia attiva **Firma dell'app da parte di Google Play**.
3. **Test → Test chiuso** (o **Produzione**): crea una release e carica `app-release.aab`.
4. Sezioni obbligatorie:
   - scheda dello Store: icona 512×512 (`assets\icons-app\icon-512.png`), immagine in evidenza 1024×500, almeno 2 screenshot;
   - **Annunci**: rispondi **Sì, l'app contiene annunci**;
   - classificazione dei contenuti e pubblico di destinazione;
   - **Sicurezza dei dati**: nickname e punteggio (classifica), ID pubblicità e dati del dispositivo (AdMob);
   - **Privacy policy**: `https://fallivo.vercel.app/privacy.html`.

> Gli account sviluppatore personali recenti devono fare un **test chiuso con almeno 12 tester per 14 giorni** prima della produzione.

## Aggiornare l'app in futuro
1. Modifica il gioco come sempre (cartella principale).
2. In un terminale dentro `android-app` esegui `npm run sync` (copia il gioco in `www` e aggiorna il progetto Android).
3. In `android\app\build.gradle` aumenta `versionCode` di 1 (2, 3, 4…) e cambia `versionName` (es. "1.1").
4. Rigenera il .aab con lo **stesso** file .jks e caricalo.

## Cosa è stato configurato
- **Verticale**: `android:screenOrientation="portrait"`.
- **Permessi**: `INTERNET` e `VIBRATE`; AdMob aggiunge `ACCESS_NETWORK_STATE` e `AD_ID`. Gli altri vengono rimossi.
- **Offline**: tutto il gioco è dentro l'app; solo classifica e annunci richiedono internet.
- **Pubblicità**: un annuncio a schermo intero al massimo ogni 3 partite e ogni 2 minuti, solo tra una partita e l'altra. Consenso GDPR all'avvio dove richiesto, pulsante "Privacy della pubblicità" nelle Impostazioni.
- **Classifica anti-trucchi**: ogni partita chiede un biglietto al server all'inizio; il punteggio vale solo con quel biglietto e se è possibile nel tempo giocato.

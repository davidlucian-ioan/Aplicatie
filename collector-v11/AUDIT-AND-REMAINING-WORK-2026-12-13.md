# Collector — audit tehnic și restanțe de lansare
**Data:** 13 decembrie 2026  
**Branch auditat:** `feature/openai-provider-integration`  
**PR:** #55 — Draft, target `main`  
**Regulă:** auditul și remedierile din acest document nu autorizează merge, deploy, billing live, conversie automată a bazelor locale sau publicare în magazine.

## Rezumat executiv

Collector are deja o bază funcțională considerabilă: aplicație local-first, model Core cu jurnal de evenimente, Work/Think, captură audio temporară, memorie structurată, Recall, provider OpenAI server-side, cloud API, integrare de billing, export/restore și fundație de localizare. Nu este însă gata de lansare publică. Principalele blocaje rămase sunt integrarea serviciilor externe reale, validarea fizică Android/iOS, testarea tranzacțiilor sandbox, pachetele semnate, verificarea legală/privacy și reproductibilitatea completă a toolchain-ului nativ.

## Audit pe domenii

| Domeniu | Stare | Dovezi / limitări |
|---|---|---|
| Core local-first și jurnal | Implementat; automatizat | Core rămâne sursa canonică, cu proiecții reconstruibile și teste de integritate/replay. Nu implică sync între dispozitive. |
| Work / Think și task-uri | Implementat; validare finală necesară | Task Manager și reminder lifecycle au modele și teste dedicate. Notificările native trebuie validate fizic pe ambele platforme. |
| Audio → transcriere → interpretare → memorie | Parțial validat | Există checkpoint/recovery, provider de transcriere și memorie structurată. E2E live complet pe conturi reale și scenarii native de background/întrerupere rămâne de validat. Audio-ul nu trebuie prezentat ca arhivă implicită. |
| OpenAI / Recall | Implementare prezentă; live E2E extern restant | Cheia este server-side; contextul este minimizat; promptul primește locale și cere răspuns în limba preferată. Testul Recall live este explicit billable și dezactivat implicit; necesită backend, token, entitlement și buget real. |
| Multi-language | **Parțial implementat** | UI Romanian + English, selector persistent, `lang`, formatare localizată, speech locale și locale transmis către interpretare/Vision. Nu există traducere completă a tuturor mesajelor dinamice; transcrierea folosește detecția providerului. Nu afirma suport pentru alte limbi încă. |
| SQLite encryption | Implementare integrată; **activare blocată** | Snapshot paginat criptat, SecureStorage nativ, fișiere app-private, restore tranzacțional, verificare read-back, cleanup reluabil și protecție la întreruperi. Feature flags rămân OFF până la testare fizică pe Android și iOS, inclusiv DB v7 existentă, wrong/missing key, storage pressure și Core replay. |
| Ștergere date locale | Implementată; testare dispozitiv restantă | Fluxul de ștergere locală verifică eliminarea datelor și tratează separat contul cloud/abonamentul. Testarea notificărilor native și a eșecurilor parțiale pe device rămâne necesară. |
| Backup audio | Parțial | Export/import nativ v1 are teste automate; validarea pe dispozitive, fișiere mari, quota, restart și playback după restore rămâne deschisă. Fallback-ul browser nu oferă aceeași funcție. |
| Sync / cloud backup | Lipsă | Nu este implementat. Nu trebuie promis sau comercializat ca funcție disponibilă. |
| Supabase / Cloud API production | Cod prezent; configurare externă restantă | Necesită proiect staging/prod, Auth, migrări SQL, RLS/RPC, secrets, HTTPS, monitorizare, backup și test de ștergere cont. Nicio configurare reală nu este confirmată de CI. |
| RevenueCat / abonamente | Cod prezent; sandbox/restant | Necesită produse, entitlement, offering, chei, webhook și teste purchase/restore/renewal/cancel/refund/expiry/account recovery pe Android și iOS. CI nu dovedește tranzacții reale. |
| Android / iOS | Build-uri CI; release și device validation restante | CI produce Android debug APK și iOS Simulator app. Nu sunt AAB/IPA semnate și nu sunt acceptanță pe telefoane reale. |
| Dependency reproducibility | Restant | Instalarea toolchain-ului Capacitor folosește `npm install --no-save --no-package-lock`; dependențele tranzitive native nu sunt blocate într-un lockfile complet. |
| GDPR / Privacy / Terms | Draft | Documentele au placeholder-e și necesită completare, revizie juridică și publicare; trebuie aliniate cu fluxurile reale de date și subprocessori. |
| TTS / playback vocal | Restant | Nu este demonstrat un flux complet TTS validat. |
| Store release / observability | Restant | Bundle ID final, semnare, metadata/screenshots, URL-uri publice, crash/health monitoring, alertare cost și rollback sunt necesare. |

## Multi-language — rezultat detaliat

Limbi prezente: **Română (ro-RO)** și **Engleză (en-GB)**.

Sunt implementate:
- alegerea limbii din interfață și persistența preferinței;
- sincronizarea atributului documentului și a formatării date/numere;
- folosirea locale-ului pentru browser speech recognition;
- transmiterea locale-ului către interpretarea OpenAI și Vision;
- păstrarea datelor Core, ID-urilor și enum-urilor într-o formă neutră față de limbă.

Limitări:
- catalogul nu acoperă încă toate textele dinamice și mesajele de eroare;
- unele mesaje construite dinamic în `app.js` pot rămâne în română când UI este în engleză;
- transcrierea audio nu forțează limba selectată, ci se bazează pe detecția providerului;
- nu există încă teste exhaustive pe toate fluxurile și pe build-urile native.

Remediere aplicată în acest audit:
- extins catalogul englez pentru mesaje uzuale CRUD, relații, atribute, stoc și validare;
- adăugate teste unitare pentru aceste traduceri;
- documentată explicit limita: numai ro/en sunt livrate, fără a pretinde acoperire completă.

## Modificări aplicate în acest audit

1. Extins catalogul English pentru mesajele dinamice uzuale din fluxurile CRUD/Think.
2. Adăugate teste unitare pentru traducerile nou introduse.
3. Corectate afirmațiile depășite din launch checklist care spuneau că snapshot-ul SQLite protejat nu este integrat sau că backup-ul plaintext localStorage este încă mecanismul curent. Checklist-ul reflectă acum integrarea protejată din 13 decembrie; acceptanța fizică rămâne obligatorie.

## Ordinea recomandată a restanțelor

### P0 — înainte de beta publică
1. Închide acoperirea i18n: audit automat al textelor vizibile, traducerea tuturor mesajelor dinamice, teste E2E pe fiecare ecran în ro/en și pe build-ul Capacitor.
2. Obține un lockfile reproductibil pentru dependențele web și native; elimină instalarea tranzitivă fără lock.
3. Rulează testele fizice SQLite D01–D12 pe Android și iPhone; păstrează encryption OFF până la PASS.
4. Configurează staging Supabase + Cloud API + OpenAI și execută Recall/interpret/transcribe E2E cu bugete mici și date sintetice.
5. Testează full local erase, audio lifecycle și notificările native pe dispozitive reale.

### P1 — înainte de store review
1. Configurează RevenueCat și rulează matricea completă de sandbox purchase/restore/renewal/refund/expiry.
2. Pregătește AAB Android și Archive/IPA iOS semnate, TestFlight și Play internal testing.
3. Finalizează Privacy/Terms/GDPR, account deletion, Data Safety și App Privacy.
4. Adaugă TTS numai după definirea comportamentului și a costurilor; testează limba, întreruperile și playback.
5. Configurează crash monitoring, alerte de cost, backup server-side și procedură de rollback.

## CI — checkpoint anterior modificărilor acestui audit

Pe HEAD `2bf208e9d955367385955cb87f4acf9a22508a74`, toate cele trei workflow-uri au terminat cu succes:
- Quality Suite: run `49164335568`
- Cloud API: run `49164335553`
- Mobile Build: run `49164335551`

Aceste rezultate preced modificările i18n și checklist din acest document. CI trebuie reverificat pe noul HEAD înainte de a marca remedierile ca validate.

## Criteriu de închidere

Collector poate fi declarat pregătit pentru testarea finală cu utilizatorul numai după ce toate testele automate sunt verzi pe același SHA, build-urile native sunt produse, staging-ul este funcțional, iar checklist-ul fizic Android/iOS este executat. Pregătirea pentru publicare în magazine cere separat sandbox billing, documente legale finale, artefacte semnate și observability. PR #55 rămâne Draft până la aprobarea explicită.

## Verificare după remedierea localizării — 13 decembrie 2026

HEAD verificat: `2b1250b812ebadcf05191905df50c2c149a6ad0f`.

- Quality Suite run `49165530782`: PASS. Au trecut Core/AI, generated invariants, Replay benchmark și testele E2E Chromium, Firefox și WebKit.
- Cloud API run `49165530912`: PASS. Au trecut testele API autentificate și build-ul containerului.
- Mobile Build run `49165530827`: PASS. Au fost generate APK-ul Android debug și aplicația iOS Simulator; verificarea pluginurilor native și auditul bundle-ului au trecut.
- Catalogul de localizare are teste de regresie pentru traduceri dinamice CRUD/validare și mesaje de integritate/recovery. Acest lucru îmbunătățește acoperirea, dar nu demonstrează traducerea integrală a tuturor textelor UI.

### Defect confirmat rămas deschis

Toolchain-ul nativ nu este încă complet reproductibil. `collector-v11/package-lock.json` fixează Playwright și fast-check, dar nu conține pachetele Capacitor/native, Supabase, Secure Storage, RevenueCat și esbuild. Scriptul `mobile:install-toolchain` instalează versiuni directe pin-uite folosind `--no-save --no-package-lock`, deci dependențele tranzitive pot varia. Nu am eliminat flagul fără lockfile complet: asta ar crea o instalare aparent mai bună, dar fără garanția de reproducibilitate. Remedierea corectă este generarea și verificarea unui lockfile complet pentru toolchain, apoi trecerea CI la `npm ci` curat.

### Gates rămase

- Acceptanță pe dispozitive Android/iOS reale pentru SQLite v7, backup/recovery întrerupt, storage pressure, secure key lifecycle, audio/background și notificări.
- Build-uri semnate AAB/IPA și sandbox billing; CI curent produce doar APK debug și iOS Simulator.
- Backend Supabase real, secrete, monitorizare, limite de cost și verificări privacy/legal înainte de beta public.

PR #55 rămâne Draft. Nicio modificare nu a fost făcută pe `main`; nu s-a făcut merge, deploy, billing live sau activare a criptării SQLite.


## Revalidare CI — 14 decembrie 2026

Pe HEAD `67259a82b998d7ef3d5b4d37736140f8ed88d0a1`, după remedierea rate-limit-ului Maven Central:
- Quality Suite `49258142050`: **PASS**, inclusiv E2E Chromium, Firefox și WebKit.
- Cloud API `49258142090`: **PASS**.
- Mobile Build `49258142083`: **PASS**, Android debug APK și iOS Simulator app.
- Build-ul Android folosește `collector-v11/gradle-maven-mirror.init.gradle`: mirror GCS pentru Maven Central, cu repository-ul Maven Central original păstrat ca fallback. Acesta reduce expunerea la rate-limit, dar nu este o garanție de disponibilitate a mirror-ului.

**Restant confirmat:** `package-lock.json` încă nu include dependențele native complete; `mobile:install-toolchain` folosește în continuare `--no-save --no-package-lock`. Nu am eliminat aceste opțiuni fără un lockfile complet verificat. Următoarea remediere trebuie să genereze lockfile-ul cu npm într-un mediu controlat și să demonstreze `npm ci` într-un checkout curat.


## Audit continuat — 14 decembrie 2026

HEAD verificat înaintea acestei actualizări: `d1f4fae42561d91b000dc0a4d86b23f20b81c0a5`.

### CI pe același SHA

- Quality Suite `49287552995`: **PASS**, inclusiv Node/Core, invariants, Replay și E2E Chromium, Firefox și WebKit.
- Cloud API `49287552971`: **PASS**.
- Mobile Build `49287552946`: **PASS**, Android debug APK și iOS Simulator app.

### Audit reminder / task / timezone

- Conversia datei și orei locale în UTC folosește un IANA timezone explicit; orele inexistente la trecerea DST și orele ambigue la revenirea DST sunt trimise spre clarificare, nu ajustate silențios.
- Task-urile păstrează data, ora și fusul orar ca date distincte; reminderul nativ persistă instantul UTC.
- Programarea notificării folosește persistență + read-back înainte de efectul nativ; lifecycle-ul Core este jurnalizat numai după confirmarea programării. Outbox-ul păstrează evenimentele dacă Core nu este disponibil.
- Snooze este serializat și are rollback; programările cu rezultat nativ incert rămân reprezentate local și blochează duplicatele. Testele acoperă recuperarea pending și starea incertă.
- **Limitare rămasă:** validarea Doze/Focus/reboot/permisiuni și comportamentul exact al pluginului trebuie testate pe telefoane reale. Testele unitare nu dovedesc livrarea efectivă a notificărilor.

### Audio recorder — hardening

- Checkpoint-ul este confirmat prin read-back înainte de a porni capturarea.
- O sesiune pending existentă nu poate fi suprascrisă dacă `initialize()` nu a fost apelat.
- La cancel, fișierul audio parțial trebuie șters înainte de eliminarea checkpoint-ului. Dacă cleanup-ul eșuează, sesiunea rămâne recuperabilă și este raportată explicit.
- Testele de regresie pentru aceste situații sunt incluse în Quality Suite PASS de mai sus.

### Cost AI

Tarifele Standard pentru `gpt-6.1-terra` și `gpt-6-luna` au fost corectate la valorile verificate și protejate cu teste. Calculul folosește tariful complet pentru input, fără a aplica discountul pentru cached input; aceasta este o estimare conservatoare, nu o subestimare a costului.

### Blocaje care rămân

1. **P0 — reproductibilitate:** lockfile-ul nu include întregul toolchain Capacitor/native și dependențele tranzitive. `mobile:install-toolchain` folosește `--no-save --no-package-lock`; nu este corect să declarăm `npm ci` complet reproductibil până la generarea și validarea unui lockfile complet într-un mediu controlat.
2. **P0 — dispozitive fizice:** Android/iOS pentru recorder/background, notificări, migrare SQLite v7, backup/recovery, secure-key lifecycle și storage pressure. Criptarea SQLite rămâne dezactivată.
3. **P0 — integrare externă:** staging Supabase/Cloud API/OpenAI real, Recall/interpret/transcribe E2E cu date sintetice și limite mici de buget.
4. **P1 — billing și distribuție:** RevenueCat sandbox complet, AAB/IPA semnate, store metadata și account recovery.
5. **P1 — privacy/legal/operations:** documente finale, Data Safety/App Privacy, account deletion verificat pe backend real, crash monitoring, alerte de cost și rollback.
6. **Produs:** sync multi-device și cloud backup nu sunt implementate; TTS complet nu este validat; limbile disponibile rămân română și engleză, cu acoperire UI încă incompletă.

PR #55 rămâne Draft. `main` nu a fost modificat; nu s-a făcut merge, deploy, billing live sau activare a criptării SQLite.



## Re-audit checkpoint — 19 decembrie 2026

**HEAD verificat:** `0c9b8665f33be611edf8ad42c76d04c278cc506b`.

### Corecție: toolchain nativ reproductibil

Constatarea mai veche potrivit căreia lockfile-ul nu includea dependențele native tranzitive este depășită:
- `collector-v11/package.json` declară versiunile exacte pentru cele 12 dependențe native/toolchain directe.
- `collector-v11/package-lock.json` folosește lockfileVersion 3 și conține 177 de intrări de pachete, inclusiv graful tranzitiv și integrity hashes.
- Scriptul `mobile:install-toolchain` execută `npm ci --no-audit --no-fund`, urmat de `mobile:verify-toolchain`.
- Verificatorul compară versiunea instalată, `package.json`, intrarea root din lockfile, versiunea pachetului, URL HTTPS și SHA-512 integrity.
- Workflow-urile Android și iOS rulează `npm ci` și verificarea toolchain-ului înainte de build.

Prin urmare, **lockfile-ul complet nu mai este un blocker activ**. Actualizările de dependențe trebuie să păstreze manifestul, lockfile-ul și testul de verificare sincronizate.

### CI pe același HEAD

- Quality Suite run `50473974525`: **PASS**.
- Cloud API run `50473974399`: **PASS**.
- Mobile Build run `50473974387`: **în execuție la ultima verificare**.
  - iOS Simulator build și smoke test instalare/pornire: **PASS**.
  - Android debug APK build: **PASS**.
  - Android API 35 emulator install/launch smoke: **în execuție**; nu este încă un rezultat PASS.

### Restanțe confirmate

1. **Android smoke test:** așteaptă finalizarea testului de instalare/pornire pe emulator și inspectează logul dacă eșuează.
2. **Dispozitive fizice Android/iOS:** rulează scenariile D01–D12 din `PHYSICAL-DEVICE-ACCEPTANCE.md`; CI simulator/emulator nu înlocuiește testarea hardware reală.
3. **SQLite:** migrare DB v7, backup/recovery, întreruperi, wrong/missing key, storage pressure și Core replay pe telefoane reale. Toate flag-urile de criptare rămân OFF.
4. **Audio și notificări:** captură lungă, background/restart, playback, Bluetooth, permisiuni, Doze/Focus și reboot pe dispozitive reale.
5. **Servicii externe:** staging Supabase, Auth/RLS/RPC, Cloud API HTTPS, OpenAI Recall/interpret/transcribe E2E și limite de cost.
6. **Billing:** RevenueCat sandbox matrix pentru purchase, restore, renewal, cancellation, refund, expiration, grace period și account recovery.
7. **Distribuție și conformitate:** AAB/IPA semnate, Privacy/Terms/GDPR final, store declarations, suport și observability.
8. **Limitări de produs:** sync multi-device și cloud backup nu sunt implementate; TTS end-to-end și comportamentul complet al memoriei/reminderelor necesită validare suplimentară.

### Control de siguranță

PR #55 rămâne Draft/open. `main` nu a fost modificat. Nu s-a făcut merge, deploy, billing live sau activare a criptării SQLite. Niciun rezultat de test pe dispozitiv fizic nu este pretins.

# Collector — instalare și testare pe dispozitive reale

Acest ghid descrie instalarea buildului de test din PR #55. Buildurile sunt pentru testare internă; nu sunt versiuni de magazin.

## Android — instalare imediată din APK CI

Workflow-ul **Collector mobile build** produce artefactul `collector-android-debug` imediat după compilarea APK-ului, înaintea testului de emulator. Astfel, APK-ul rămâne disponibil chiar dacă emulatorul CI nu pornește.

1. Deschide PR #55: https://github.com/davidlucian-ioan/Aplicatie/pull/55
2. Intră în ultimul run **Collector mobile build** pentru commitul HEAD al branch-ului `feature/openai-provider-integration`.
3. Din secțiunea **Artifacts**, descarcă `collector-android-debug` și dezarhivează-l. Fișierul se numește `app-debug.apk`.
4. Pe telefon, activează instalarea din sursa folosită pentru a deschide APK-ul (de exemplu browserul sau Files), apoi instalează `app-debug.apk`.
5. Pornește Collector și folosește exclusiv date sintetice în testele de acceptanță.

Alternativ, cu Android Platform Tools instalat și USB debugging activ:
```bash
adb devices
adb install -r app-debug.apk
adb shell monkey -p ro.collector.mobile 1
```

Dacă instalarea raportează un conflict de semnătură cu o versiune instalată anterior, exportă datele de test și dezinstalează vechea versiune înainte de reinstalare. Nu dezinstala o versiune care conține date reale fără backup verificat.

### Verificare automată pe Android și iPhone

În buildurile debug generate de workflow, secțiunea **Audit** conține panoul **Acceptanță dispozitiv (build de test)**.

1. Instalează buildul de test și deschide Collector.
2. Intră în **Audit** și caută panoul de acceptanță.
3. Rulează **Rulează testele native**. Acordă permisiunile solicitate pentru notificări și microfon.
4. Așteaptă raportul și descarcă **Raport JSON**. Raportul include platforma, numele fiecărui test, PASS/FAIL și durata.
5. Atașează raportul la PR #55 împreună cu modelul dispozitivului, versiunea OS și commitul instalat.

Panoul verifică:
- SQLite-ul Collector curent printr-o cheie temporară (scriere, readback, ștergere verificată).
- Filesystem app-private (scriere/citire/ștergere), SecureStorage și permisiunile.
- Local Notifications: cere permisiunea, programează o notificare sintetică la 4 secunde, verifică livrarea în centrul nativ și elimină doar acea notificare; verifică apoi că nu a rămas pending sau delivered.
- O înregistrare AAC de aproximativ 2 secunde, salvată în AudioStore, citită înapoi și apoi ștearsă.
- Migrare, snapshot criptat, corupere sintetică și recovery tranzacțional într-o **bază SQLite temporară separată**, care este ștearsă la final.

Testul de notificări programează o notificare sintetică la aproximativ 4 secunde, așteaptă livrarea confirmată de API-ul nativ și o elimină individual după verificare. Testul verifică și evenimentul foreground când sistemul îl emite; nu curăță alte notificări ale utilizatorului. Testul audio folosește microfonul și șterge înregistrarea de test. Testul migrare/recovery nu atinge baza Collector existentă. Dacă un test eșuează, raportul păstrează detaliul erorii; nu repeta testul audio dacă există deja o sesiune întreruptă până când aceasta nu este recuperată.

Panoul automat nu înlocuiește scenariile extinse D01–D12 din `PHYSICAL-DEVICE-ACCEPTANCE.md` (force-stop, reboot, spațiu redus, lifecycle, v7 upgrade). Nu activa criptarea SQLite; flagurile rămân OFF. Salvează modelul telefonului, versiunea Android, commit SHA, spațiul liber și logurile sanitizate.

## iPhone — instalare locală cu Xcode și semnare de dezvoltare

Artefactul iOS din CI este o aplicație pentru **Simulator** și nu se poate instala pe un iPhone fizic. Instalarea pe dispozitiv cere macOS cu Xcode și semnare de dezvoltare validă. CI nu are certificatul/profilul Apple al dezvoltatorului și nu trebuie să genereze o semnătură folosind credențiale inexistente.

Pe un Mac:

1. Instalează Xcode și acceptă licența; conectează iPhone-ul prin cablu, deblochează-l și confirmă **Trust This Computer**. Activează Developer Mode dacă iOS îl solicită.
2. Clonează repository-ul și treci pe branch-ul `feature/openai-provider-integration`, la același commit folosit pentru APK.
3. Pregătește proiectul nativ:
   ```bash
   cd collector-v11
   npm ci
   npm run mobile:verify-toolchain
   COLLECTOR_DEVICE_ACCEPTANCE=true npm run mobile:build
   npx cap add ios
   node configure-native-projects.js ios
   npx cap sync ios
   open ios/App/App.xcodeproj
   ```
   Dacă directorul `ios` există deja, sari peste `npx cap add ios`, apoi rulează configurarea și sincronizarea.
4. În Xcode, selectează targetul **App** → **Signing & Capabilities**, activează **Automatically manage signing** și selectează echipa Apple Developer. Folosește un Bundle Identifier disponibil în echipa respectivă; dacă îl schimbi, păstrează-l consecvent pentru toate buildurile de test.
5. Selectează iPhone-ul conectat ca destinație și apasă **Run**. Xcode instalează și lansează buildul semnat pe telefon.
6. Notează commitul, versiunea iOS și echipa/profilul folosit. Rulează testele fizice din checklist.

Testarea cumpărăturilor sandbox și distribuția către alte dispozitive pot necesita membership Apple Developer activ, App Store Connect și provisioning adecvat. Nu încărca certificate, chei private sau profile de provisioning în repository.

## Limitări ale buildului curent

- Variabilele de configurare pentru Supabase, Cloud API și RevenueCat nu sunt setate în CI la momentul buildului verificat. Testarea locală/offline și a pluginurilor native poate continua; autentificarea cloud, interpretarea AI și achizițiile nu sunt validate până la configurarea unui mediu de staging.
- APK-ul debug este semnat cu cheia debug a buildului CI. Este potrivit pentru instalare internă, nu pentru Play Store.
- Buildul iOS Simulator nu este IPA și nu este destinat iPhone-ului fizic.
- Păstrează SQLite encryption dezactivată până la finalizarea acceptanței fizice D01–D12 pe Android și iOS.
- PR #55 rămâne Draft. Nu se face merge, deploy, billing live sau publicare în store în această etapă.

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

### Ce trebuie testat pe telefonul Android

Completează scenariile D01–D12 din `PHYSICAL-DEVICE-ACCEPTANCE.md`. Începe cu lansare, permisiuni, recorder/playback, notificări, SecureStorage și SQLite. Nu activa criptarea SQLite; flagurile rămân OFF. Salvează modelul telefonului, versiunea Android, commit SHA, spațiul liber și logurile sanitizate.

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
   npm run mobile:build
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

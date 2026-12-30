# Collector — Registrul activităților de prelucrare (ROPA) — DRAFT INTERN

**Acest registru este o evidență de lucru pentru operator. Nu este o declarație de conformitate și nu înlocuiește evaluarea juridică. Nu îl publica în Google Play.**

Data auditului tehnic: 30 decembrie 2026  
Aplicație: Collector  
Operator propus/identificat: David Lucian Ioan, persoană fizică  
Contact: lucianioandavid90@gmail.com  
DPO: nu a fost desemnat; necesitatea desemnării trebuie evaluată separat conform art. 37 GDPR.

## 1. Stare operațională observată

- Branch auditat: `feature/openai-provider-integration`.
- `collector-v11/collector-config.js` are `apiBaseUrl: ''` în configurația statică din repository.
- Proiectul Supabase `jmipgihhyqtzxtwgwxqe` se află în regiunea `eu-west-2` (West Europe / London, Regatul Unit) și a raportat starea `INACTIVE` la verificarea din 30.12.2026.
- Workflow-ul `.github/workflows/collector-cloud-api.yml` rulează teste și construiește un container; nu efectuează deploy de producție.
- Codul Cloud API există, dar hostingul HTTPS și secretele de producție nu au fost confirmate.
- Marketplace: migrațiile 006–008 nu sunt aplicate proiectului verificat; feature flag-ul este dezactivat implicit. Stripe nu trebuie tratat ca destinatar activ până la activare separată.
- Integrarea RevenueCat există în client; configurarea produselor, entitlement-urilor, webhook-ului și statutul magazinului nu sunt confirmate complet.
- Criptarea SQLite at-rest este dezactivată în configurația inspectată.

**Consecință:** descrie în versiunea publică numai fluxurile activate în build-ul efectiv distribuit. Orice build cu valori diferite de configurare trebuie auditat din nou înainte de publicare.

## 2. Activități și categorii de date

| Activitate | Persoane vizate | Categorii de date | Sursă / stocare | Destinatari |
|---|---|---|---|---|
| Evidență locală Collector | Utilizatorul și persoanele terțe despre care utilizatorul introduce date | Nume/etichete, identificatori locali, atribute, măsurători, relații, locații introduse, evenimente, note, cantități, tranzacții financiare introduse | Introduse de utilizator; SQLite pe mobil, Web Storage/IndexedDB în browser | În mod normal nu sunt transmise automat; pot fi incluse în contextul limitat al unei cereri AI la inițiativa utilizatorului |
| Fotografii și memorie vizuală | Utilizatorul și persoanele/obiectele prezente în imagini | Imagine, subtitlu, entityId, photoEntityId, timestamp și metadate asociate | IndexedDB / stocare locală a aplicației; max. 15 MB/fotografie în codul inspectat | Fotografiile selectate pentru analiză/comparație sunt trimise către Cloud API și OpenAI numai după confirmare |
| Înregistrare audio | Utilizatorul și persoane ale căror voci sunt captate | Fișier audio, format, durată, dimensiune, dată, titlu, ID-uri/checkpoint-uri | Pornire explicită; stocare locală, IndexedDB pe web sau spațiu privat al aplicației pe mobil | Audio-ul selectat la „Transcrie + AI” este transmis API-ului și OpenAI după confirmare; nu există procesare audio automată în fundal în fluxul verificat |
| Dictare vocală prin browser/OS | Utilizatorul | Flux vocal și text recunoscut, potrivit implementării browserului/OS | SpeechRecognition / webkitSpeechRecognition | Furnizorul și locul procesării depind de browser/OS; trebuie clarificate pentru platformele efectiv distribuite; nu promite procesare offline |
| Cont și autentificare cloud | Utilizatorul | UUID Supabase, email asociat, identitate anonimă, token/sesiune, date de autentificare | Supabase Auth; activare explicită din UI | Supabase; API-ul Collector ar primi tokenul pentru autorizare când este configurat |
| Interpretare AI text | Utilizatorul și terți menționați în text | Textul cererii, context limitat allowlisted (identificatori/nume/tipuri de entități și definiții selectate), răspuns, metadate/usage | Trimise la cererea utilizatorului prin Cloud API; `store:false` în Responses API | Cloud API/hosting și OpenAI |
| Transcriere AI | Utilizatorul și vocile înregistrate | Fișier audio selectat și transcript | Upload explicit; audio păstrat local în afara procesării | Cloud API/hosting și OpenAI |
| Analiză/comparație foto AI | Persoane/obiecte prezente în fotografii | Imaginea/imaginile selectate și contextul minim al entității | Upload explicit, după dialog de confirmare | Cloud API/hosting și OpenAI |
| Abonamente | Utilizatorul | Identificator de utilizator/achiziție, produs, plan, magazin, entitlement, status, date de expirare/reînnoire, evenimente de billing | SDK RevenueCat și Apple/Google store | RevenueCat, Apple App Store, Google Play; configurația exactă trebuie verificată |
| Marketplace | Cumpărător, vânzător, destinatari | Profil public vânzător, listare, preț, monedă, comandă, adresă, tracking, plăți | Cod și migrări locale, nu activate în proiectul verificat | Stripe, cumpărător/vânzător/curier, numai după activarea separată |
| Vizitatori pagini legale Pages | Vizitatorii site-ului legal | Adresă IP și jurnale tehnice de securitate ale platformei de hosting | Acces la site-ul GitHub Pages | GitHub, conform condițiilor sale |

## 3. Scopuri și temeiuri — decizie necesară a operatorului

Nu publica o bază legală generică pentru toate fluxurile. Propuneri de analizat juridic, nu decizii adoptate:

- Evidență locală: clarifică dacă prelucrarea este strict sub controlul utilizatorului și dacă operatorul Collector determină scopurile/mijloacele pentru conținutul local.
- Cont cloud, recuperare cont și funcții asociate: poate fi analizată executarea contractului (art. 6(1)(b)) pentru serviciul solicitat.
- Trimitere text/audio/fotografii către AI: analizează separat un consimțământ specific pentru transmiterea opțională sau necesitatea contractuală; confirmarea UI trebuie să fie informată și documentată.
- Billing/abonamente: executarea contractului și obligațiile legale de evidență, în funcție de rolul operatorului și de datele efectiv primite.
- Securitate, prevenirea abuzului și loguri: posibil interes legitim, cu test de necesitate și balanță documentată.
- Cereri de exercitare a drepturilor și păstrarea evidențelor: obligație legală, în măsura aplicabilă.

**Operatorul trebuie să completeze pentru fiecare rând:** temei art. 6, dacă există date speciale art. 9, test de interes legitim dacă se folosește art. 6(1)(f), modul de retragere a consimțământului și efectul refuzului.

## 4. Destinatari, contracte și transferuri

### Supabase
- Proiectul este configurat în `eu-west-2` (London, UK). Documentația Supabase precizează că baza de date principală, Auth, Storage și backup-urile sunt plasate în regiunea selectată, dar loguri, telemetrie, suport și date tratate de subprocessatori pot fi procesate în alte locații.
- UK nu este stat membru UE. Verifică mecanismul de transfer relevant și temeiurile de adecvare/salvgardare în momentul lansării.
- Descarcă/verifică DPA-ul aplicabil proiectului și lista actuală de subprocessatori; păstrează dovada acceptării în cont.
- Proiectul raportat INACTIVE nu a fost reactivat în acest audit.

### OpenAI API
- DPA OpenAI indică OpenAI Ireland Ltd pentru datele SEE, cu posibile transferuri ulterioare către afiliați/terți în afara SEE folosind SCC sau o decizie de adecvare, conform DPA.
- Codul setează `store:false` pentru Responses API.
- Politica API OpenAI declară că datele API nu sunt folosite la antrenarea/îmbunătățirea modelelor decât dacă clientul optează explicit; jurnalele de monitorizare a abuzului pot conține prompturi/răspunsuri și pot fi păstrate până la 30 zile în mod implicit (cu excepții).
- Confirmă în platformă entitatea contractuală, setările de partajare a datelor, eligibilitatea pentru Zero Data Retention/Modified Abuse Monitoring (nu presupune că sunt activate), DPA și proiectul efectiv folosit.

### RevenueCat și magazine
- Confirmă entitatea contractuală, DPA, subprocessatorii, regiunea și configurarea efectivă a proiectului.
- Verifică dacă produsul/entitlement-ul e live și ce date primesc Apple/Google/RevenueCat.
- Stripe este exclus din fluxul operațional curent până la activarea Marketplace.

### Hosting Cloud API
- Furnizorul/entitatea de hosting nu este încă confirmată în documentele verificate.
- Înainte de deploy: identifică host, regiunea, logurile, backup-urile, subprocessatorii, DPA, retenția și controlul accesului.
- Nu folosi endpointuri locale sau hosting nedeclarat pentru producție.

## 5. Retenție și ștergere — decizii de completat

| Categorie | Ce rezultă din implementare | Decizie/risc deschis |
|---|---|---|
| Jurnal local și date introduse | Rămân local până la ștergere prin aplicație/sistem; clear-local-data este disponibil | Confirmă backupurile OS, cache, exporturi și retenția după dezinstalare |
| Fotografii locale | Stocate local; clear-local-data golește PhotoMemory | Confirmă copii de siguranță ale sistemului/exporturi |
| Audio original | Păstrat local; poate fi șters după salvare Core verificată dacă utilizatorul nu activează „păstrează audio”; fail-safe păstrează audio | Confirmă dacă preferința și UX-ul sunt clare și validate pe build final |
| Transcript/checkpoint audio | Temporare; eliminate în fluxul confirmat, separat de audio original | Stabilește termen/ștergere pentru erori abandonate și checkpointuri vechi |
| Supabase Auth/DB | Ștergerea API vizează userul Supabase și cascade conform schemei | Proiectul e INACTIVE, API base URL gol; verificarea efectivă end-to-end nu a fost făcută |
| Billing events | Unele evenimente pot rămâne cu user_id NULL pentru audit/idempotency | Stabilește dacă/ce trebuie păstrat legal, scopul, accesul și termenul; idempotency singură nu justifică retenția pe termen nedefinit |
| Loguri/backupuri Supabase și hosting | Perioadele nu sunt stabilite în cod | Obține termenele din DPA/settings și configurează log retention / backup rotation |
| OpenAI abuse monitoring | Până la 30 zile implicit conform documentației API, cu excepții | Confirmă setările specifice organizației și păstrează dovada |
| RevenueCat/Google/Apple | Conform contractelor și obligațiilor magazinelor | Identifică duratele și rolurile proprii fiecărui furnizor |

Fluxul de ștergere trebuie să includă:
1. Verificarea rezonabilă a identității solicitantului.
2. Ștergerea/anonymizarea datelor contului din Supabase și serviciile controlate de operator.
3. Solicitarea ștergerii către subprocessatori, unde este cazul, conform DPA și mecanismelor furnizorului.
4. Informarea privind datele locale ce nu pot fi șterse remote și abonamentele din store.
5. Înregistrarea minimală a soluționării cererii și a excepțiilor legale de păstrare.

GDPR art. 12(3): răspuns, în principiu, în maximum o lună; prelungire de până la două luni în cazurile complexe/numeroase, cu informarea persoanei în prima lună. Nu confunda termenul de răspuns cu un termen tehnic de retenție a tuturor datelor.

## 6. Măsuri de securitate observate

- HTTPS este cerut pentru endpointul cloud mobil; Cloud API trebuie publicat numai pe HTTPS.
- Tokenul Supabase este verificat server-side.
- Cheile OpenAI și service-role sunt proiectate să rămână pe server; nu trebuie incluse în bundle.
- Contextul trimis la AI este allowlisted; jurnalul complet nu este trimis ca un întreg.
- Limitări pentru rate, dimensiuni și bugete AI sunt implementate în cod.
- CORS este controlat prin allowlist de origini.
- Responses API trimite `store:false`.
- SQLite at-rest encryption rămâne OFF; nu afirma criptare locală at-rest.
- Testele CI nu înlocuiesc acceptanța pe dispozitive fizice și verificarea configurării cloud reale.

## 7. Drepturile persoanelor și incidente

- Contact pentru cereri: lucianioandavid90@gmail.com.
- Termenul normal de răspuns este o lună, cu posibilitatea prelungirii legale cu încă două luni și notificare.
- Verifică identitatea numai în măsura necesară; nu cere parole sau tokenuri.
- Stabilește procesul pentru corectare, export, ștergere, opoziție, restricționare și retragerea consimțământului.
- Stabilește procedura de incident, evaluarea riscului și notificarea autorității/persoanelor în termenele GDPR, după caz.

## 8. Decizii și dovezi cerute operatorului

- [ ] Confirmă temeiul art. 6 pentru fiecare scop și eventualele date art. 9.
- [ ] Confirmă dacă DPO este obligatoriu; documentează motivul dacă nu este desemnat.
- [ ] Descarcă și arhivează DPA/termenii Supabase, OpenAI, RevenueCat și hosting.
- [ ] Confirmă entitățile contractante, subprocessatorii și locațiile de prelucrare.
- [ ] Decide perioadele pentru cont, billing, loguri, backup și checkpointuri.
- [ ] Reactivare Supabase și deploy Cloud API numai după clarificarea costului/secretelor/hostingului și aprobarea operatorului.
- [ ] Testează ștergerea contului end-to-end pe un cont de test: auth, DB, billing rows, fișiere și furnizori.
- [ ] Actualizează Google Play Data Safety pe build-ul exact distribuit.
- [ ] Confirmă publicul și limita 16+ și regulile pentru minorii sub 18 ani.
- [ ] Verifică legal/fiscal forma de operare înainte de orice abonament sau marketplace.

## 9. Surse de verificare folosite la audit

- GDPR (Regulamentul UE 2016/679), în special art. 5, 6, 12–13, 17, 30, 32, 33–34 și 37.
- Google Play User Data Policy — Privacy Policy și Account Deletion Requirements.
- Supabase Docs — Available Regions; GDPR compliance; Data Processing Addendum.
- OpenAI API — Data Controls; Data Processing Addendum.
- Repository: `collector-v11/PRIVACY-POLICY-DRAFT-RO.md`, `collector-v11/collector-config.js`, `collector-v11/capacitor.config.json`, `collector-v11/auth-client.js`, `collector-v11/app.js`, `cloud-api/README.md`, `.github/workflows/collector-cloud-api.yml`, migrațiile Marketplace 006–008.

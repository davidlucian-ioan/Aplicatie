# Collector Cloud API

Backend Node.js separat pentru aplicația mobilă. Proiectul Supabase Collector (`jmipgihhyqtzxtwgwxqe`, regiunea `eu-west-2`) este creat, iar migrările de billing/AI 001–005 sunt aplicate și verificate. Cloud API nu trebuie expus public înainte de configurarea secretelor server-side și a unui host HTTPS.

## Endpoint-uri

- `GET /health` — health check public, fără date personale.
- `GET /api/ai/status` — necesită token Supabase; returnează starea providerului, entitlement-ul Pro verificat server-side și disponibilitatea AI pentru utilizator.
- `POST /api/ai/interpret` — necesită sesiune Supabase validă, entitlement Pro activ și buget lunar disponibil; rezervă bugetul înainte de OpenAI și regularizează consumul după răspuns.
- `POST /api/ai/transcribe` — necesită sesiune Supabase validă, entitlement Pro și plafon de cost per înregistrare configurat; acceptă formatele audio permise, limitează fișierul la 25 MB, măsoară durata server-side și rezervă costul estimat înainte de apelul OpenAI.
- `POST /api/billing/revenuecat-webhook` — webhook RevenueCat autentificat cu secret; evenimentele sunt persistate idempotent.
- `DELETE /api/account` — șterge utilizatorul Supabase autentificat; cere cheia administrativă server-side. Când marketplace-ul este configurat, comenzile nerezolvate blochează ștergerea, iar adresele din comenzile încheiate sunt redactate criptografic înaintea ștergerii.
- `GET /api/marketplace/status` — anunță dacă feature flag-ul, Stripe, criptarea adreselor și allowlist-ul de piețe sunt configurate.
- `GET /api/marketplace/listings?country=RO&currency=RON` — returnează anunțurile active pentru o piață explicită.
- `POST /api/marketplace/seller/onboarding` — creează/reia onboarding-ul Stripe Connect Express pentru țara acceptată.
- `POST /api/marketplace/listings` — publică un anunț gratuit după onboarding-ul vânzătorului, cu tarife de livrare și caracteristici de vânzare validate server-side.
- `POST /api/marketplace/orders` — rezervă atomic cantitatea și creează checkout Stripe; comisionul de 2% se calculează pe produse, iar taxa de procesare efectivă se scade separat din plata vânzătorului.
- `POST /api/marketplace/stripe-webhook` — verifică semnătura Stripe și actualizează plata idempotent.
- `GET /api/marketplace/orders?role=buyer|seller` — listează comenzile utilizatorului; adresa de livrare este decriptată doar pentru vânzătorul comenzii.
- `POST /api/marketplace/orders/:id/shipped` — vânzătorul adaugă transportatorul și tracking-ul.
- `POST /api/marketplace/orders/:id/confirm-delivery` — cumpărătorul confirmă livrarea și declanșează transferul către vânzător.

## Marketplace — stare și limite

Migrarea `006_marketplace.sql` și codul Cloud API aferent sunt implementare locală, **neaplicate în proiectul Supabase și neactivate în producție**. Feature flag-ul este oprit implicit. Nu porni marketplace-ul până când Stripe Connect, țările/monedele, termenii vânzătorului, refund/dispute handling, suportul și regulile legale de reținere/plată sunt aprobate și testate.

Configurație necesară pentru activare:
- `MARKETPLACE_ENABLED=true` — feature flag explicit.
- `MARKETPLACE_COUNTRY_CURRENCIES=RO:RON,DE:EUR,...` — allowlist exactă de perechi țară/monedă. Un cumpărător poate plăti moneda listării, iar țara de livrare trebuie să fie allowlisted și acceptată de anunț.
- `MARKETPLACE_APP_BASE_URL=https://...` — destinații HTTPS generate de server pentru checkout și onboarding.
- `STRIPE_SECRET_KEY` și `STRIPE_WEBHOOK_SECRET` — secrete numai pe Cloud API. Webhook Stripe: `/api/marketplace/stripe-webhook`.
- `MARKETPLACE_ADDRESS_ENCRYPTION_KEY` — cheie base64 de 32 bytes pentru AES-256-GCM la adresele de livrare.

Aplică migrările `006_marketplace.sql`, `007_marketplace_account_deletion.sql` și `008_marketplace_shipping_and_characteristics.sql` înainte de activarea marketplace-ului. Migrarea 007 este necesară pentru ștergerea sigură a conturilor; 008 adaugă tarife de transport pe destinație și snapshot-ul caracteristicilor de vânzare.
- schema Supabase migrarea 006, bucket Storage pentru fotografiile de anunț și politica de ștergere/retention pentru datele de comandă.

Prețurile sunt ținute ca integer în unități minore ale monedei. Comisionul platformei este fix 200 bps (2%) din subtotalul produselor; transportul nu este comisionat. Taxa Stripe efectivă se citește din balance transaction și se scade separat din suma vânzătorului. Dacă suma netă devine negativă, comanda intră în manual review.

Transferul către vânzător este întârziat până la confirmarea livrării de către cumpărător. Acest cod **nu oferă escrow și nu garantează o anumită perioadă de deținere a fondurilor**; eligibilitatea Stripe, limitele de transfer și cadrul legal trebuie confirmate pentru fiecare țară înainte de activare. MVP-ul tehnic încă nu include retururi/rambursări automate, gestionarea disputelor, rezolvarea reclamațiilor, imagini pentru anunțuri sau verificare fizică a tracking-ului.

## Variabile de mediu

Obligatorii pentru AI și billing:
- `SUPABASE_URL` — URL-ul proiectului Supabase.
- `SUPABASE_ANON_KEY` — cheia publică anon; folosită la validarea tokenului.
- `SUPABASE_SERVICE_ROLE_KEY` — secret administrativ server-side, folosit pentru metering, entitlements, webhook și ștergerea contului. Nu se introduce în aplicație.
- `OPENAI_API_KEY` — secret OpenAI server-side.
- `COLLECTOR_AUDIO_MAX_BYTES` — limită configurabilă de upload audio în bytes (minim 1 KiB, implicit 25 MiB; nu poate depăși plafonul hard de 25 MiB). Recomandă o limită mai mică pentru reducerea expunerii la costuri. Durata este măsurată server-side cu ffprobe înainte de rezervarea bugetului.
- `OPENAI_TRANSCRIPTION_MAX_REQUEST_USD` — plafonul maxim contabilizat per fișier audio. Este obligatoriu pentru activarea transcrierii cloud; durata este măsurată server-side, costul este calculat per minut, iar cererile care depășesc plafonul sunt respinse înainte de apelul providerului. Nu există default automat.
- `REVENUECAT_WEBHOOK_AUTHORIZATION` — valoarea exactă a headerului Authorization configurat în webhook-ul RevenueCat.
- `REVENUECAT_SMALL_PRODUCT_IDS`, `REVENUECAT_MEDIUM_PRODUCT_IDS`, `REVENUECAT_LARGE_PRODUCT_IDS` — liste separate prin virgulă cu product ID-urile exacte din RevenueCat pentru fiecare tier. Fiecare product ID trebuie să aparțină unei singure liste. `REVENUECAT_PRO_PRODUCT_IDS` rămâne doar pentru compatibilitate cu produse Pro legacy; nu îl folosi pentru noile planuri.
- `REVENUECAT_PRO_ENTITLEMENT_ID` — identificatorul entitlement-ului din RevenueCat; implicit `pro`.
- `AI_MONTHLY_BUDGET_USD_SMALL`, `AI_MONTHLY_BUDGET_USD_MEDIUM`, `AI_MONTHLY_BUDGET_USD_LARGE` — plafoane interne de cost AI în USD pentru fiecare tier. Sunt obligatorii pentru activarea AI pe tierul respectiv; dacă lipsesc sau sunt invalide, rezervarea este refuzată fail-closed. Valorile nu sunt prețurile comerciale și trebuie dimensionate pe baza consumului măsurat. `AI_MONTHLY_BUDGET_USD` (implicit tehnic 1 USD) rămâne doar pentru produse Pro legacy.
- `AI_GLOBAL_MONTHLY_BUDGET_RON` — plafon global pentru consumul AI al întregii aplicații; implicit 200 RON/lună (din plafonul operațional total de 500 RON, restul fiind rezervat infrastructurii și costurilor fixe).
- `AI_BUDGET_USD_TO_RON` — cursul de conversie buget USD→RON folosit pentru rezervarea atomică; implicit 4,5. Actualizează-l înainte de fiecare lună dacă rata de schimb s-a modificat.
- `OPENAI_TRANSCRIPTION_PRICING_JSON` — catalog JSON opțional pentru tarife per minut ale modelelor de transcriere personalizate; modelele necunoscute sunt blocate fail-closed.
- `OPENAI_MODEL_PRICING_JSON` — catalog JSON opțional pentru modele fără tarif built-in verificat, de forma `{"gpt-custom":{"inputUsdPerMillion":0.4,"outputUsdPerMillion":1.6}}`. Modelele necunoscute sunt blocate fail-closed; nu există tarif generic de rezervă. Tarifele Standard built-in (USD/1M tokeni) verificate la 06.12.2026: `gpt-6.2-sol` 2/10, `gpt-6.2-astra` 8/40, `gpt-6.1-sol` 2/10, `gpt-6-astra` 10/50, `gpt-6.1-terra` 0.5/2.5, `gpt-6-luna` 0.05/0.25. Verifică sursa oficială înainte de actualizări.

### Buget global și estimare

- Aplică în ordine `001_billing_and_ai_usage.sql`, apoi `002_global_ai_budget_and_pricing.sql`. Migrarea 002 preia și istoricul existent (consum și rezervări active) în ledger-ul global, apoi aplică plafonul atomic în aceeași tranzacție ca rezervarea per-utilizator.
- Toate operațiunile AI (interpretare, transcriere, analiză foto și comparație foto) rezervă plafonul global și plafonul individual înainte de apelul providerului. La atingerea plafonului global, API răspunde cu `429 global_monthly_budget_exceeded`; funcțiile locale Core rămân disponibile.
- Interpretarea și Vision se regularizează după tokenii raportați de OpenAI, folosind tariful Standard asociat modelului efectiv (catalog configurat sau catalog built-in verificat). Dacă usage lipsește/incomplet, se aplică estimarea conservatoare și răspunsul marchează `usageSource=conservative_fallback`.
- Transcrierea nu returnează token usage, deci Cloud API măsoară durata fișierului pe server cu `ffprobe` (audio temporar într-un director cu permisiuni restrictive, șters după analiză) și calculează costul la minut conform modelului. Tarife built-in verificate: `gpt-transcribe` $0.0045/min, `gpt-4o-transcribe` $0.006/min, `gpt-4o-mini-transcribe` $0.003/min. `OPENAI_TRANSCRIPTION_MAX_REQUEST_USD` este un plafon real per fișier: dacă durata calculată depășește costul maxim, cererea este respinsă înainte de rezervare și de apelul OpenAI. Dacă `ffprobe` nu poate confirma durata, endpoint-ul refuză cererea (fail-closed). Tarife: https://developers.openai.com/api/docs/pricing.
- Coloana `operation` și tabelul `collector_ai_global_budgets` permit auditarea consumului total și pe categorii, fără a muta date personale în analytics.

Alte variabile:
- `PORT` — implicit 8080.
- `OPENAI_MODEL` — implicit `gpt-6.2-sol`.
- `OPENAI_TRANSCRIPTION_MODEL` — implicit `gpt-transcribe`.
- `COLLECTOR_TRANSCRIPTION_MAX_CONCURRENCY` — numărul maxim de transcrieri concurente per proces Cloud API; implicit 4, plafon tehnic 8.
- `COLLECTOR_ALLOWED_ORIGINS` — listă separată prin virgulă, de ex. `capacitor://localhost,https://localhost,https://app.example.com`.
- `COLLECTOR_RATE_LIMIT_MAX_USERS` — capacitatea maximă a cache-ului rate-limit per utilizator; implicit 10.000. Intrările expirate sunt curățate, iar la atingerea plafonului este eliminată cea mai veche intrare.

## Configurare Supabase — stare curentă și cerințe rămase

Proiectul Collector `jmipgihhyqtzxtwgwxqe` este activ în `eu-west-2`. Migrările 001–003 și corecțiile 004–005 sunt deja aplicate. Tabelele de billing/AI au RLS activ, iar accesul direct al rolurilor `anon` și `authenticated` este revocat; operațiile privilegiate sunt rezervate serverului. Nu reaplica migrările deja aplicate.

Pentru deploy, verifică în Dashboard că sunt activate Anonymous sign-ins și Manual Linking; Email/Password este activat implicit. Păstrează confirmarea emailului activă. Aplicația asociază mai întâi emailul, apoi setează parola numai după confirmare. Configurează Site URL și redirect URLs pentru fluxul real de confirmare/deep-link al aplicației.
2. Migrarea 001 creează tabelele de entitlement, buget individual, usage și billing events; migrarea 002 adaugă plafonul global și rezervarea atomică; migrarea 003 adaugă `plan_tier` și RPC-urile tier-aware; migrarea 004 adaugă indexul de lookup al evenimentelor per utilizator; migrarea 005 acordă `service_role` doar SELECT-ul direct necesar pentru entitlements și bugetele individuale.
3. `collector_reserve_ai_usage_v3` selectează limita Small/Medium/Large din tier-ul salvat în baza de date, în aceeași tranzacție cu rezervarea. Un tier fără buget configurat este refuzat cu `plan_budget_not_configured`.
4. Webhook-ul RevenueCat mapează doar product ID-uri din allowlist-urile explicite Small/Medium/Large și persistă tier-ul. Un product ID configurat în mai multe tier-uri este respins.
5. RLS este activat; accesul clientului anon/authenticated la tabele este revocat. API-ul folosește service-role key exclusiv server-side.
6. Configurează anonymous sign-in în Supabase doar dacă produsul încă folosește conturi anonime. Pentru lansare trebuie implementată și testată asocierea contului la o identitate recuperabilă.

## Configurare RevenueCat

1. Creează produsele trial și planurile lunare Small, Medium și Large în App Store Connect și Google Play Console; identificatorii exacți se păstrează în configurația serverului, nu se deduc din titluri.
2. Configurează entitlement-ul RevenueCat comun `pro` pentru toate cele trei planuri plătite. Trial-ul acordă același entitlement pe durata trialului store-managed.
3. Completează allowlist-urile `REVENUECAT_SMALL_PRODUCT_IDS`, `REVENUECAT_MEDIUM_PRODUCT_IDS` și `REVENUECAT_LARGE_PRODUCT_IDS`; nu reutiliza același product ID între tier-uri.
4. Configurează plafoanele interne `AI_MONTHLY_BUDGET_USD_SMALL`, `AI_MONTHLY_BUDGET_USD_MEDIUM`, `AI_MONTHLY_BUDGET_USD_LARGE` numai după modelarea costului și aprobarea limitelor. Fără o valoare pozitivă, AI rămâne dezactivat pentru tierul respectiv.
5. Setează App User ID din SDK la UUID-ul utilizatorului Supabase autentificat; aplicația blochează achiziția până când utilizatorul asociază contul anonim cu email/parolă. Webhook-ul caută UUID-ul și în aliases/original_app_user_id, nu doar în app_user_id.
6. Configurează webhook-ul RevenueCat către `/api/billing/revenuecat-webhook` și aceeași valoare secretă pentru Authorization ca `REVENUECAT_WEBHOOK_AUTHORIZATION`.
7. În Project Settings → General setează Restore Behavior la Keep with original App User ID. Aplicația cere cont recuperabil înainte de cumpărare, iar backend-ul nu transferă entitlement între conturi; utilizatorul trebuie să restaureze după autentificarea în același cont Collector. Ștergerea contului nu anulează abonamentul din magazin.
8. Testează trial, achiziție pentru fiecare tier, upgrade/downgrade, reînnoire, anulare, expirare, refund, billing issue/grace period și restore în sandbox.

Backend-ul tratează achiziția/reînnoirea, schimbarea produsului, reactivarea, anularea până la expirare, billing issue/grace period, pauza programată (păstrează Pro până la expirarea perioadei curente), refund-ul RevenueCat cu motivul `CUSTOMER_SUPPORT` (revocare imediată) și expirarea. Evenimentele duplicate sunt idempotente. Transferul între conturi este intenționat dezactivat prin Restore Behavior Keep with original App User ID; aliasurile normale sunt rezolvate din webhook. Nu schimba această setare fără implementarea și testarea unui handler TRANSFER.

## Protecție costuri

- AI este refuzat dacă lipsește entitlement-ul Pro activ sau dacă plafonul de cost pentru tier nu este configurat.
- Bugetul lunar este rezervat atomic înainte de apelul OpenAI; cererile concurente nu pot depăși plafonul printr-un simplu race. O reducere de buget configurată de server se aplică imediat și perioadei curente; o creștere se aplică la următoarea perioadă, pentru a evita majorarea retroactivă a cotei în mijlocul lunii. Rezerva include și 20.000 bytes de overhead conservator pentru instrucțiunile fixe și schema JSON trimise la fiecare apel, pe lângă text/context și plafonul de output.
- După răspuns, tokenii raportați de OpenAI și costul estimat sunt salvați. Dacă providerul nu returnează usage, se taxează conservator rezerva calculată.
- La buget epuizat, API răspunde cu `429 monthly_budget_exceeded`; Work/Think și datele locale nu sunt afectate.
- Rate limit-ul de 20 cereri/minut este suplimentar și în memorie; nu înlocuiește bugetul lunar persistent.
- Transcrierea măsoară durata reală cu `ffprobe`, rezervă costul calculat per minut înainte de apel și contabilizează această sumă după succes. `OPENAI_TRANSCRIPTION_MAX_REQUEST_USD` limitează costul/durata maximă a unui fișier. Cererile eșuate eliberează rezervarea; dacă settlement-ul eșuează după un răspuns billable, rezervarea rămâne blocată conservator.
- Nu se trimit fișiere audio sau jurnalul complet la OpenAI. Contextul trece prin allowlist-ul `safeContext`.

## Limitări încă deschise

Status-ul AI expune bugetul lunar, suma consumată, suma rezervată și suma rămasă, plus tier-ul server-side. Pentru Small/Medium/Large, plafoanele trebuie configurate separat și nu există valori comerciale implicite. Defaultul tehnic de 1 USD/utilizator/lună se aplică numai produselor Pro legacy; nu reprezintă o limită aprobată pentru noile planuri. Rezervările cunoscute ca eșuate la provider sunt eliberate imediat; rezervările rămase nefinalizate peste 10 minute sunt contabilizate conservator la valoarea maximă rezervată, deoarece workerul poate fi căzut după un răspuns billable și înainte de settlement.

- Proiectul Supabase și schema de billing/AI sunt conectate și aplicate. Cloud API este implementat și trece testele/container build în CI, dar **nu există un host de producție verificat/configurat**. Build-ul mobil lasă `COLLECTOR_API_BASE_URL` gol în lipsa unei valori explicite; setează numai URL-ul HTTPS al unui deploy verificat.
- Aplicația mobilă include bridge-ul RevenueCat Capacitor 14.1.2, afișarea ofertelor curente, purchase, restore și asocierea/recuperarea contului prin email/parolă. Codul nu este încă validat cu produse și chei reale în sandbox; funcțiile de achiziție rămân dezactivate până la configurarea variabilelor publice din build și a produselor în magazine/RevenueCat.
- Trebuie validate transferul între conturi, recuperarea achizițiilor după reinstalare, confirmarea emailului și comportamentul webhook-urilor reale. Android launchMode este configurat pentru fluxul de achiziție, iar iOS In-App Purchase capability este activată de scriptul nativ.
- Sync multi-device, workspace membership, backup cloud și conflict handling nu sunt implementate.
- Bugetul de 1 USD/lună este default tehnic inițial, nu plan comercial final; recalibrează-l pe baza usage-ului real și a prețului modelului activ. Tarifele input/output se configurează separat pentru a evita calcularea greșită a costului.
- Pentru activarea completă a API-ului setează variabilele publice build `COLLECTOR_API_BASE_URL`, `COLLECTOR_REVENUECAT_APPLE_API_KEY` și `COLLECTOR_REVENUECAT_GOOGLE_API_KEY`; configurează în host secretele server `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`, `REVENUECAT_WEBHOOK_AUTHORIZATION`, allowlist-urile de product IDs și plafoanele de buget.
- AI status și endpoint-urile trebuie testate cu proiect Supabase, chei, webhook și achiziții sandbox reale înainte de activarea publică.

## Acceptance Recall cu provider real (billable, opt-in)

Cloud API și testele CI folosesc provider mock; acestea nu dovedesc că Supabase, entitlement-ul, cheia OpenAI și Responses API funcționează într-un deployment real. Repository-ul nu conține secrete administrative. Proiectul Supabase Collector este conectat și schema este aplicată; Cloud API nu este încă deployat pe un host verificat; niciun apel OpenAI live sau tranzacție reală RevenueCat nu a fost executată în acceptance tests.

După configurarea unui Cloud API real, a migrării Supabase, a unui utilizator cu Collector Pro activ și a unui buget AI suficient, smoke testul poate fi pornit manual:

```bash
COLLECTOR_RUN_BILLABLE_RECALL_TEST=true \
COLLECTOR_API_BASE_URL=https://<api-host> \
COLLECTOR_ACCESS_TOKEN=<supabase-access-token> \
COLLECTOR_LIVE_RECALL_MIN_REMAINING_USD=0.10 \
npm run acceptance:recall:live
```

- Testul face mai întâi `GET /api/ai/status`; nu trimite cererea AI dacă providerul, billing-ul, entitlement-ul Pro sau pragul minim de buget nu sunt confirmate.
- După preflight trimite **un singur apel Recall read-only**, cu un task sintetic de test și un source ID unic; nu creează sau modifică date în Core.
- Endpoint-ul AI rezervă bugetul înainte de apelul OpenAI. Cererea poate produce cost; serverul decide suma efectiv rezervată conform tarifelor și plafonului configurate.
- Nu folosi tokenul unui utilizator real fără autorizare și nu pune tokenul sau cheia OpenAI în Git, loguri ori în aplicația client.
- HTTP este permis doar pentru localhost; un host remote trebuie să folosească HTTPS.
- Rezultatul trece numai dacă răspunsul este de tip `answer`, conține text și citează exact task evidence ID-ul furnizat. Nu acceptă surse inventate.
- `npm test` testează preflight-ul și traseul cu fetch mock; nu execută niciodată un apel live sau billable.

## Local

```bash
npm test
npm start
```

Container build din rădăcina repository-ului:

```bash
docker build -f cloud-api/Dockerfile -t collector-cloud-api .
```


## AI Vision photo analysis

- Endpoint: `POST /api/ai/vision` (authenticated, Pro entitlement and monthly budget reservation required).
- Request JSON: `{ imageDataUrl, entity: { name, type } }`; accepts JPEG/PNG/WebP/GIF data URLs, max 8 MB binary / 12 MB JSON request.
- Server calls OpenAI Responses API with `store:false` and strict structured output. The image is not stored by Collector Cloud.
- Client review is required before the analysis is committed as a local Core `photo.ai_analyzed` event. The event retains the linked entity/photo IDs, summary, structured observations, keywords, uncertainty, model provenance, and analysis timestamp; original photo remains in local attachment storage.
- `OPENAI_VISION_MODEL` optionally selects the model (falls back to `OPENAI_MODEL`). `OPENAI_VISION_MAX_REQUEST_USD` defaults to 0.05 USD and is capped at 1 USD; it reserves per-request monthly AI budget. Usage is settled from provider-reported tokens (or conservative estimates if absent).
- Status response exposes `visionConfigured`, `visionAvailable`, and `visionMaxRequestUsd`. Vision is available only to active Pro subscribers.


## Vision photo comparison

- Endpoint: `POST /api/ai/vision/compare`, authenticated and Pro-entitlement/budget-gated.
- Request: `{beforeDataUrl, afterDataUrl, entity:{name,type}}`; each image JPEG/PNG/WebP/GIF and max 8 MB; request JSON max 12 MB.
- The provider receives both ordered images in one Responses API request with `store:false` and strict structured output describing changes, stable observations, and uncertainty.
- Default request reservation cap: `OPENAI_VISION_COMPARE_MAX_REQUEST_USD=0.08` (maximum allowed 1 USD). Usage is settled with actual provider token usage. The two-image JSON request is capped at 24 MB to accommodate Base64 overhead.
- UI asks the user to select two photos, displays a review, and only commits on confirmation as Core `photo.ai_compared`, linking both source photo IDs and timestamps to the entity.

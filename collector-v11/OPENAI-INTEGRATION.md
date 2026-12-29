# Collector — OpenAI API provider v1

## Decizie

OpenAI este providerul cloud pentru interpretarea limbajului natural. Integrarea folosește Responses API și Structured Outputs. Providerul nu primește acces la Core, localStorage sau operații de scriere.

## Flux

1. UI trimite textul și un context limitat (entități și definiții de atribute) către serverul configurat.
2. Serverul apelează OpenAI Responses API cu o schemă strictă.
3. Providerul întoarce răspuns, clarificare sau propunere structurată.
4. Providerul validează interpretarea cu contractele Collector, apoi browserul folosește comanda `collector.command.v1`.
5. BrowserCorePort execută preview și validează toate operațiile.
6. Utilizatorul confirmă explicit.
7. Core execută atomic și persistă în localStorage.

OpenAI nu poate apela instrumente și nu execută comenzi. Cererile de interpretare nu includ jurnalul brut; trimit textul utilizatorului și contextul allowlistat necesar interpretării. Fluxul explicit „Transcrie + AI” trimite înregistrarea audio la endpoint-ul cloud de transcriere, iar fluxurile Vision trimit fotografia sau fotografiile selectate pentru analiză. Fișierele audio și foto originale rămân în stocarea locală; utilizatorul trebuie să trateze conținutul cererilor ca date transmise către OpenAI.

## Configurare locală

- Instalează Node.js 22 sau mai nou.
- Copiază `.env.example` în `.env` în folderul `collector-v11`.
- Deschide `.env` și completează `OPENAI_API_KEY=cheia-ta`.
- Opțional: modifică `OPENAI_MODEL` (implicit `gpt-6.2-sol`).
- Salvează fișierul și pornește `Porneste-Collector.bat`.

Fișierul `.env` este ignorat de Git și nu este publicat. Nu trimite cheia API în conversații și nu o introduce în codul HTML/JavaScript.

## Protecții

- Serverul ascultă implicit numai pe 127.0.0.1.
- Endpoint-urile API nu acceptă cereri cross-origin externe.
- Serverul static refuză toate fișierele ascunse (inclusiv `.env` și `.git`), modulele private ale providerului, fișierele server/test și documentația internă.
- Răspunsurile statice includ Content Security Policy same-origin, `X-Frame-Options: DENY`, `Permissions-Policy` și `Referrer-Policy`.
- Limită de 128 KB per corp HTTP și 20 cereri/minut per client.
- Contextul trimis este limitat la 150 entități și 100 definiții de atribute.
- Testul de integrare pornește serverul local și verifică endpoint-urile, protecția Origin, blocarea fișierelor private și comportamentul fără cheie.
- `store:false` pentru cererile Responses API.
- Transcrierea folosește endpoint-ul OpenAI Audio Transcriptions pentru cereri inițiate explicit; nu există procesare audio automată în fundal.
- Analiza și comparația foto trimit imaginile selectate la Responses API cu `store:false`.
- Preview-ul Core rămâne obligatoriu; executarea nu se face din răspunsul modelului.
- Operațiile nepermise sunt respinse de BrowserCorePort.
- Modul offline și funcțiile locale rămân disponibile dacă providerul nu este configurat.

## Limitări actuale

- Textul, audio-ul trimis explicit pentru transcriere și imaginile selectate pentru Vision părăsesc dispozitivul către serviciile OpenAI. Audio-ul nu este trimis automat în fundal.
- Realtime API nu este integrat.
- Nu există încă autentificare multiutilizator; serverul este destinat utilizării locale pe dispozitiv.
- Modelul și disponibilitatea lui depind de proiectul API al utilizatorului.

# Politica de confidențialitate Collector — DRAFT INTERN

**Acest document NU este gata de publicare.** Trebuie completat și verificat de operator și de un jurist înainte de a fi pus în store sau pe un site public. Nu înlocuiește consultanța juridică.

Data draftului, revizuit tehnic: 29 decembrie 2026
Versiunea aplicației: Collector 0.11.1-ai-foundation.2

## 1. Operatorul datelor

Operator: **David Lucian Ioan**  
Formă juridică: **persoană fizică (fără PFA/SRL)**  
CUI / număr registru: **Nu se aplică în prezent**  
Adresă: **Str. Aviator Ghe. Bănciulescu 17, 550092, Sibiu, România**  
Contact confidențialitate: **lucianioandavid90@gmail.com**  
Responsabil cu protecția datelor (DPO): **Nu a fost desemnat. Pentru solicitări privind confidențialitatea, contactați operatorul la adresa de mai sus.**

Nu publica această politică până când aceste informații nu sunt completate și rolul de operator/împuterniciți nu este verificat.

## 2. Ce date poate prelucra aplicația

### Date păstrate local pe dispozitiv
În funcție de utilizarea aplicației, Collector poate păstra: entități și denumiri definite de utilizator, atribute și măsurători, relații și locații, evenimente și note, cantități/stocuri, înregistrări financiare introduse de utilizator, alarme/reminders și înregistrări audio inițiate explicit.

În build-ul mobil, jurnalul și proiecțiile sunt păstrate în SQLite, iar fișierele audio în spațiul privat al aplicației. În browser sunt folosite Web Storage și IndexedDB. **În configurația de cod inspectată la data draftului, criptarea SQLite at-rest este dezactivată.** Nu declara datele locale ca fiind criptate înainte ca această funcție să fie implementată și validată.

Audio recorder salvează înregistrările local. La acțiunea explicită „Transcrie + AI”, după confirmarea din aplicație, înregistrarea selectată este trimisă către Cloud API și procesată de OpenAI pentru transcriere. Dictarea live prin SpeechRecognition este o funcție separată a browserului/OS; furnizorul și locul procesării pot depinde de platformă și trebuie descrise conform testelor și documentației platformei.

### Date pentru cont și servicii cloud (numai după activarea explicită a serviciilor cloud)
La pornire, aplicația nu creează cont cloud. După apăsarea „Activează serviciile cloud”, poate crea o sesiune anonimă. Codul poate prelucra identificatorul contului Supabase, adresa de email asociată, datele de autentificare/sesiune și tokenuri de acces. Serverul verifică tokenul și folosește UUID-ul contului pentru autorizare, entitlement și buget AI.

Când utilizatorul solicită interpretare AI, aplicația trimite textul introdus și un context limitat prin allowlist (identificatori, nume și tipuri de entități, plus definiții de atribute selectate). **Nu se transmite jurnalul complet și nu se încarcă fișierele audio în acest endpoint. Acesta este distinct de fluxul „Transcrie + AI”, care trimite audio-ul selectat după confirmarea utilizatorului.** Furnizorul OpenAI procesează cererea prin API-ul server-side. Codul trimite parametrul store=false; acest parametru nu înlocuiește revizuirea termenilor, politicilor de retenție, setărilor și acordurilor aplicabile furnizorului.

### Date de abonament
RevenueCat și Apple App Store / Google Play pot prelucra identificatori tehnici, produsul/planul, platforma de achiziție, starea entitlement-ului, date de expirare/reînnoire și identificatori de eveniment. Plățile sunt gestionate de store; Collector nu primește direct datele complete ale cardului în implementarea inspectată.

### Date marketplace, numai dacă funcția este activată
Pentru cumpărarea sau vânzarea de obiecte fizice, serviciul poate prelucra identificatorul contului, numele public de vânzător, țara, anunțul și legătura sa cu o colecție/locație, cantitatea, prețul și moneda, tariful de transport pentru destinație, caracteristicile de vânzare selectate de vânzător, comanda și starea ei, adresa de livrare introdusă de cumpărător, datele de tracking introduse de vânzător și identificatori tehnici ai tranzacției. Caracteristicile sunt limitate la câmpurile standard ale domeniului și numai cele completate sunt publicate. Datele de plată complete sunt procesate de Stripe; aplicația nu trebuie să colecteze sau să stocheze numărul complet al cardului.

Adresa este criptată de aplicația server-side înainte de salvarea în baza marketplace și este disponibilă vânzătorului pentru expediere. Înainte de activarea funcției trebuie confirmate implementarea și migrarea care redactează adresa după închiderea tranzacțiilor; comenzile nerezolvate pot împiedica ștergerea contului. Evidența comenzii și a sumelor poate rămâne după ștergerea contului pentru scopuri de plată și contabilitate, potrivit perioadelor stabilite de operator și consilierii săi.

## 3. De ce folosim datele

Scopurile implementate/proiectate în cod sunt:
- funcționarea aplicației și păstrarea evidențelor introduse de utilizator;
- autentificarea și păstrarea unei identități recuperabile pentru servicii cloud;
- interpretarea la cerere a textului prin AI și validarea propunerilor prin Core;
- verificarea abonamentului, restaurarea achizițiilor și măsurarea consumului AI;
- dacă marketplace-ul este activat: procesarea comenzilor, expedierea, calculul comisionului, plata vânzătorului, prevenirea fraudei și evidența tranzacțiilor;
- securitatea API-ului, prevenirea abuzului și funcționarea serviciului.

Temeiurile juridice GDPR pentru fiecare scop trebuie stabilite și documentate de operator înainte de publicare; nu sunt stabilite definitiv prin acest draft.

## 4. Furnizori și destinatari

Furnizorii prevăzuți de arhitectura actuală sunt:
- Supabase — autentificare și baze de date pentru servicii cloud;
- OpenAI — procesarea textului/contextului pentru interpretare, audio-ului selectat pentru transcriere și fotografiilor selectate pentru analiză/comparație;
- RevenueCat — administrarea abonamentelor/entitlement-urilor;
- Stripe — checkout, verificarea plăților, onboarding-ul vânzătorilor și transferul sumelor către aceștia, dacă marketplace-ul este activat;
- cumpărătorul și vânzătorul implicați într-o comandă — primesc datele necesare executării acesteia; cumpărătorul furnizează adresa, iar vânzătorul o folosește pentru expediere. Vânzătorul poate transmite adresa curierului ales de el;
- Apple / Google — distribuție și procesarea plăților prin magazine;
- furnizorul de hosting al Cloud API și furnizorii de infrastructură/monitorizare configurați ulterior.

**Înainte de publicare:** completează denumirile entităților contractante, locațiile/regiunile de hosting, subcontractanții, mecanismele de transfer internațional, acordurile de prelucrare (DPA), retenția și setările de confidențialitate pentru fiecare furnizor. Nu presupune că lista de mai sus certifică un proiect sau un contract live.

## 5. Păstrare și securitate

Datele locale rămân pe dispozitiv până când utilizatorul le șterge prin mecanismele aplicației/sistemului sau dezinstalează aplicația, în limitele platformei. Politica finală trebuie să descrie exact exportul, ștergerea locală, backup-ul dispozitivului și retenția cache-urilor.

Datele cloud sunt păstrate în proiectul Supabase și în sistemele furnizorilor conform configurării și politicilor lor. Perioadele exacte de retenție, backup, loguri și ștergere nu sunt încă stabilite complet; operatorul trebuie să le configureze și să le publice înainte de lansare.

Măsurile tehnice din cod includ HTTPS ca cerință pentru endpoint-ul cloud mobil, validarea tokenului, chei OpenAI și service-role exclusiv server-side, context AI allowlisted, limite de dimensiune/rate, răspunsuri no-store, entitlement și buget AI verificate server-side. Criptarea SQLite at-rest este dezactivată în configurația curentă și trebuie tratată ca risc deschis.

## 6. Drepturile persoanei vizate

În funcție de situație și de legea aplicabilă, persoana poate avea drepturi de acces, rectificare, ștergere, restricționare, opoziție, portabilitate și plângere la autoritatea de supraveghere. Cererile trebuie adresate la lucianioandavid90@gmail.com. Completează procedura, termenele și identificarea responsabilului înainte de publicare.

## 7. Ștergerea contului și a abonamentului

Endpoint-ul de ștergere din cod șterge utilizatorul Supabase autentificat. Conform schemei SQL, unele date legate prin FK cu ON DELETE CASCADE pot fi șterse, în timp ce evenimentele de billing pot păstra înregistrarea cu user_id setat la NULL pentru audit/idempotency. Dacă marketplace-ul este activat, comenzile nerezolvate blochează ștergerea; după închiderea lor, adresele sunt redactate, iar evidențele financiare ale comenzilor pot rămâne. Acest flux depinde de aplicarea și verificarea migrării marketplace pentru ștergerea conturilor.

Ștergerea contului cloud **nu șterge automat jurnalul și fișierele locale de pe dispozitiv** și **nu anulează abonamentul din Apple App Store sau Google Play**. Utilizatorul trebuie să gestioneze separat abonamentul în store. Interfața și mesajele finale trebuie să reflecte aceste diferențe fără ambiguitate.

## 8. Copii minori, modificări și contact

**Vârsta minimă propusă pentru utilizarea Collector este de 16 ani împliniți.** Aceasta este o regulă de acces propusă de operator, nu o afirmație că orice utilizator de 16 ani poate încheia singur orice contract. În România, pragul de 16 ani privește consimțământul propriu al copilului pentru prelucrarea datelor în legătură cu servicii ale societății informaționale oferite direct copilului, atunci când temeiul prelucrării este consimțământul. Pentru alte temeiuri juridice și pentru contracte/achiziții, se aplică analiza și regulile distincte relevante.

Înainte de lansare, operatorul trebuie să valideze juridic limita de vârstă pentru fiecare funcție, să stabilească regulile pentru utilizatorii sub 18 ani (în special abonamente și marketplace, dacă vor fi activate) și să implementeze măsuri proporționale pentru aplicarea limitei. Versiunea finală va include data intrării în vigoare, istoricul modificărilor și un mecanism de notificare a modificărilor materiale.

**Blocante pentru publicare:** completarea identității operatorului și contactului; inventarul complet de date și temeiuri; regiuni și DPA; retenție/loguri/backup; validarea criptării și ștergerii; App Privacy/Data Safety; confirmarea fluxului Stripe și a termenelor de păstrare marketplace; review juridic.

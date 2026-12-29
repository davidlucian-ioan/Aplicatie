# Termeni și condiții Collector — DRAFT INTERN

**Acest document NU este gata de publicare.** Completează operatorul, prețurile, mecanismele de suport și jurisdicția și solicită revizuire juridică înainte de publicare.

Data draftului, revizuit tehnic: 29 decembrie 2026
Operator: **[DENUMIREA LEGALĂ COMPLETĂ]**  
CUI / adresă / contact: **[DE COMPLETAT]**

## 1. Despre serviciu

Collector este o aplicație de evidență local-first. Utilizatorul poate organiza entități, atribute, relații, locații, observații, stocuri, cantități, date financiare, alarme și înregistrări audio. Work este orientat spre captură rapidă; Think este orientat spre analiză și administrare.

Funcțiile locale pot continua fără servicii cloud. Sincronizarea multi-device și backup-ul cloud nu sunt disponibile în implementarea curentă și nu trebuie promise în oferta comercială până la implementare și validare.

## 2. Cont și responsabilitatea utilizatorului

Utilizatorul este responsabil pentru exactitatea și legalitatea datelor introduse, protejarea dispozitivului și a credențialelor și păstrarea copiilor de siguranță. Migrarea, actualizarea sistemului de operare, pierderea dispozitivului sau dezinstalarea pot afecta datele locale; descrierea finală trebuie să precizeze ce opțiuni de export/backup sunt suportate pe fiecare platformă.

Nu introduce date personale ale altor persoane decât dacă ai temei și dreptul necesar pentru aceasta.

## 3. AI și confirmarea operațiilor

Funcția AI poate interpreta text și poate propune operații. AI nu este sursa adevărului pentru datele aplicației: Core validează propunerile, iar utilizatorul trebuie să verifice preview-ul și să confirme explicit înainte de înregistrarea unui eveniment. Rezultatele AI pot fi inexacte și nu trebuie tratate ca recomandări profesionale sau ca substitut pentru verificarea utilizatorului.

Textul introdus și contextul minim allowlisted pot fi transmise către Cloud API și OpenAI când utilizatorul solicită interpretarea AI. Înregistrarea audio selectată este trimisă pentru transcriere numai după confirmarea explicită din aplicație. Fotografiile selectate pentru analiză sau comparație Vision sunt trimise către Cloud API și OpenAI după acțiunea utilizatorului. Aplicația nu creează un cont cloud la pornire; crearea sesiunii anonime are loc după activarea serviciilor cloud.

## 4. Abonamente și facturare

Dacă Collector Pro este activat, achiziția, reînnoirea, anularea și rambursarea sunt gestionate prin Apple App Store sau Google Play, iar verificarea entitlement-ului prin integrarea configurată cu RevenueCat. Prețul, moneda, perioada, perioada de probă (dacă există), reînnoirea automată și condițiile de anulare trebuie afișate în magazin înainte de confirmarea achiziției.

Restaurarea achizițiilor este disponibilă prin fluxul store/RevenueCat. Ștergerea contului Collector nu anulează un abonament activ; utilizatorul trebuie să îl anuleze separat în setările magazinului.

Prețurile și cotele din documentul intern de monetizare sunt estimări, nu tarife contractuale aprobate. Nu publica acest document până când oferta și limitele reale sunt stabilite.

## 5. Marketplace pentru obiecte fizice (numai dacă este activat)

Utilizatorii pot cumpăra și vinde obiecte fizice din colecții prin anunțurile și piețele acceptate de aplicație. Pentru unele domenii, formularul oferă câmpuri de caracteristici (de exemplu specie, parametri ai apei pentru viețuitoare acvatice, substrat și fertilizare pentru plante). Valorile potrivite găsite în colecția locală sunt precompletate; numai câmpurile completate de vânzător sunt publicate și păstrate ca snapshot în anunț și comandă. Înainte de activarea funcției, operatorul trebuie să precizeze dacă acționează doar ca furnizor tehnic al platformei sau are și alte roluri, procedura pentru reclamații și rambursări, regulile de moderare și verificarea vânzătorilor. Vânzătorul răspunde de exactitatea descrierii, dreptul de a vinde, ambalare și expediere; cumpărătorul furnizează date corecte de livrare și confirmă primirea. Aceste responsabilități și excepțiile legale trebuie revizuite de jurist.

Publicarea unui anunț nu are taxă din partea Collector. Comisionul platformei este de 2% din subtotalul obiectelor; taxa efectivă a procesatorului de plăți se deduce separat din suma vânzătorului. Vânzătorul stabilește costul transportului pentru țara locală, Uniunea Europeană, Statele Unite, China și alte destinații configurate; tariful aplicabil destinației, moneda anunțului și totalul se afișează înainte de plată. Fiecare tarif se aplică o singură dată pe comandă, nu pentru fiecare obiect din cantitate. Suma vânzătorului se calculează în funcție de încasarea brută, comision și taxa procesatorului, conform evidenței comenzii.

Plata se procesează prin Stripe, iar vânzătorul expediază coletul și introduce tracking-ul. Transferul către vânzător este inițiat după confirmarea primirii de către cumpărător. Codul curent nu oferă încă un flux complet în aplicație pentru reclamații, retururi, rambursări sau eliberarea automată a plății când cumpărătorul nu răspunde. **Nu activa tranzacții reale până când operatorul nu definește și testează aceste proceduri și termenele, inclusiv modul de intervenție manuală.**

Înainte de lansare, operatorul și contabilul trebuie să stabilească tratamentul taxelor, documentelor de vânzare, raportării veniturilor și obligațiilor aplicabile în fiecare țară. Disponibilitatea vânzării depinde de țările și monedele configurate și de acceptarea onboarding-ului de plată.

## 6. Disponibilitate și limitări

Serviciile cloud/AI pot fi indisponibile, limitate de quota sau întrerupte de furnizori. Dacă AI/cloud nu este disponibil, funcțiile locale trebuie să rămână utilizabile conform planului. Înregistrarea în background, dictarea offline și notificările pot depinde de restricțiile sistemului de operare și de permisiunile dispozitivului; nu promite funcționare neîntreruptă până la validare pe dispozitive reale.

## 7. Utilizare acceptabilă și proprietatea datelor

Utilizatorul păstrează drepturile asupra conținutului pe care îl introduce, în condițiile legii. Nu folosi serviciul pentru activități ilegale, abuz, încălcarea drepturilor altor persoane sau pentru a ocoli limitele de securitate/cost. Operatorul trebuie să definească licența limitată necesară furnizării aplicației și să clarifice regimul elementelor software/conținutului propriu înainte de publicare.

## 8. Încetare, ștergere și reclamații

Utilizatorul poate solicita ștergerea contului din fluxul oferit de aplicație în versiunile care au funcția cloud activată. Ștergerea contului cloud nu șterge automat datele locale și nu anulează achizițiile din store. Procedura de export/ștergere locală trebuie descrisă separat și testată.

Contact suport/reclamații: [EMAIL ȘI URL SUPORT]  
Adresă operator: [DE COMPLETAT]  
Lege aplicabilă și jurisdicție: [DE STABILIT DE JURIST]

## 9. Modificări și dispoziții finale

Operatorul va publica versiunea și data intrării în vigoare și va informa utilizatorii despre modificările materiale conform legii. Clauzele privind garanții, răspundere, forță majoră, reclamații, consumatori și soluționarea litigiilor trebuie completate în urma revizuirii juridice.

**Blocante pentru publicare:** date operator, prețuri/abonament, funcții efectiv disponibile, procedura local delete/export, suport, lege/jurisdicție și review juridic. Înainte de activarea marketplace-ului sunt necesare procedurile de retur/rambursare/reclamație, termenul de confirmare a livrării și tratamentul fiscal și contabil pentru piețele acceptate.

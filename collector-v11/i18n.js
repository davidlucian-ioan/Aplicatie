(function(root){
 'use strict';
 const KEY='collector_ui_language_v1';
 const SUPPORTED=['ro','en'];
 const MESSAGES={
  ro:{language:'Limbă',languageRo:'Română',languageEn:'English',work:'Work',think:'Think',entities:'Entități',relations:'Relații & locații',inventory:'Populații & solduri',finance:'Financiar',attributes:'Atribute',events:'Evenimente',history:'Istoric','Audit & date':'Audit & date','Sari la conținut':'Sari la conținut','Navigare principală':'Navigare principală','Secțiuni Collector':'Secțiuni Collector','Închide meniul':'Închide meniul','Deschide meniul':'Deschide meniul','Începe înregistrarea audio':'Începe înregistrarea audio','🎙 Înregistrează':'🎙 Înregistrează','+ Acțiune':'+ Acțiune','Privire de ansamblu':'Privire de ansamblu','Starea colecției și activitatea recentă, dintr-o singură privire.':'Starea colecției și activitatea recentă, dintr-o singură privire.','Acțiuni rapide':'Acțiuni rapide','+ Entitate':'+ Entitate','+ Locație':'+ Locație','+ Mișcare de stoc':'+ Mișcare de stoc','+ Relație':'+ Relație','+ Tranzacție financiară':'+ Tranzacție financiară','Task-uri active':'Task-uri active','Caută task-uri…':'Caută task-uri…','Task-urile salvate prin Work apar aici.':'Task-urile salvate prin Work apar aici.','Ultimele evenimente':'Ultimele evenimente','Funcționează local/offline.':'Funcționează local/offline.','Caută în audit…':'Caută în audit…','Audit și integritate':'Audit și integritate','Verificări, replay și starea jurnalului.':'Verificări, replay și starea jurnalului.','Audit și integritatea datelor':'Audit și integritatea datelor','Export jurnal JSON':'Export jurnal JSON','Import jurnal JSON':'Import jurnal JSON','Verifică replay':'Verifică replay','Limitări explicite':'Limitări explicite','Date locale pe acest dispozitiv':'Date locale pe acest dispozitiv','Șterge toate datele locale':'Șterge toate datele locale','Abonament Collector':'Abonament Collector','Înregistrare rapidă, alarme și introducere vocală.':'Înregistrare rapidă, alarme și introducere vocală.','Analize, grafice, configurare și administrarea datelor.':'Analize, grafice, configurare și administrarea datelor.','Entități universale, atribute temporale și cronologie.':'Entități universale, atribute temporale și cronologie.','Relații de prim rang, localizare temporală și ierarhie.':'Relații de prim rang, localizare temporală și ierarhie.','Cantități anonime și solduri derivate din evenimente.':'Cantități anonime și solduri derivate din evenimente.','Tranzacții pe evenimente și indicatori derivați.':'Tranzacții pe evenimente și indicatori derivați.','Definiții configurabile cu tip, rol, natură, proprietar și reguli.':'Definiții configurabile cu tip, rol, natură, proprietar și reguli.','Jurnalul de evenimente append-only.':'Jurnalul de evenimente append-only.','Cronologie completă și filtrabilă.':'Cronologie completă și filtrabilă.','Replay, export, import și limitele implementării.':'Replay, export, import și limitele implementării.'},
  en:{language:'Language',languageRo:'Română',languageEn:'English','Entități':'Entities','Relații & locații':'Relationships & locations','Populații & solduri':'Inventory & balances','Financiar':'Finance','Atribute':'Attributes','Evenimente':'Events','Istoric':'History','Relații și locații':'Relationships & locations','Audit și date':'Audit & data','Sari la conținut':'Skip to content',work:'Work',think:'Think',entities:'Entities',relations:'Relations & locations',inventory:'Inventory & balances',finance:'Finance',attributes:'Attributes',events:'Events',history:'History','Audit & date':'Audit & data','Sari la conținut':'Skip to content','Navigare principală':'Main navigation','Secțiuni Collector':'Collector sections','Închide meniul':'Close menu','Deschide meniul':'Open menu','Începe înregistrarea audio':'Start audio recording','🎙 Înregistrează':'🎙 Record','+ Acțiune':'+ Action','Privire de ansamblu':'Overview','Starea colecției și activitatea recentă, dintr-o singură privire.':'Collection status and recent activity at a glance.','Acțiuni rapide':'Quick actions','+ Entitate':'+ Entity','+ Locație':'+ Location','+ Mișcare de stoc':'+ Stock movement','+ Relație':'+ Relationship','+ Tranzacție financiară':'+ Financial transaction','Task-uri active':'Active tasks','Caută task-uri…':'Search tasks…','Task-urile salvate prin Work apar aici.':'Tasks saved through Work appear here.','Ultimele evenimente':'Latest events','Funcționează local/offline.':'Works locally/offline.','Caută în audit…':'Search audit…','Audit și integritate':'Audit & integrity','Verificări, replay și starea jurnalului.':'Checks, replay and journal status.','Audit și integritatea datelor':'Data audit & integrity','Export jurnal JSON':'Export JSON journal','Import jurnal JSON':'Import JSON journal','Verifică replay':'Verify replay','Limitări explicite':'Known limitations','Date locale pe acest dispozitiv':'Local data on this device','Șterge toate datele locale':'Delete all local data','Abonament Collector':'Collector subscription','Înregistrare rapidă, alarme și introducere vocală.':'Quick capture, reminders and voice input.','Analize, grafice, configurare și administrarea datelor.':'Analytics, charts, settings and data management.','Entități universale, atribute temporale și cronologie.':'Universal entities, temporal attributes and timeline.','Relații de prim rang, localizare temporală și ierarhie.':'First-class relationships, temporal location and hierarchy.','Cantități anonime și solduri derivate din evenimente.':'Anonymous quantities and event-derived balances.','Tranzacții pe evenimente și indicatori derivați.':'Event-based transactions and derived metrics.','Definiții configurabile cu tip, rol, natură, proprietar și reguli.':'Configurable definitions with type, role, nature, owner and rules.','Jurnalul de evenimente append-only.':'Append-only event journal.','Cronologie completă și filtrabilă.':'Complete, filterable timeline.','Replay, export, import și limitele implementării.':'Replay, export, import and implementation limits.', 'Collector — MVP v11 corectat':'Collector — MVP v11', 'MVP v11 · local-first':'MVP v11 · local-first', 'Relații active':'Active relationships', 'Exemplare active':'Active specimens', 'Deschise':'Open', 'În lucru':'In progress', 'Finalizate':'Completed', 'Anulate':'Cancelled', 'Toate prioritățile':'All priorities', 'Urgentă':'Urgent', 'Ridicată':'High', 'Normală':'Normal', 'Scăzută':'Low', 'Termen':'Due date', 'Prioritate':'Priority', 'Nou adăugat':'Recently added', 'Caută entități':'Search entities', 'Registrul principal al elementelor urmărite.':'Main register of tracked items.', 'Relații și locații':'Relationships & locations', 'Structura și legăturile dintre elemente.':'Structure and links between items.', 'Relații active':'Active relationships', 'Ierarhia locațiilor':'Location hierarchy', 'Urmărește cantitățile și mișcările de stoc.':'Track quantities and stock movements.', '+ Populație / grup':'+ Population / group', 'Cantitatea anonimă este reprezentată ca populație/grup; indivizii identificați nu sunt creați automat. Soldurile se calculează din evenimente și nu pot deveni negative.':'Anonymous quantities are represented as a population/group; identified individuals are not created automatically. Balances are calculated from events and cannot become negative.', 'Solduri curente':'Current balances', '+ Tranzacție':'+ Transaction', 'Indicatori derivați din evenimente':'Event-derived metrics', 'Tranzacții':'Transactions', 'Definiții, reguli de validare și istoric.':'Definitions, validation rules and history.', '+ Definiție atribut':'+ Attribute definition', 'Tipul, rolul, natura, validarea, proprietarul și istoricul sunt setări separate. Sugestiile sunt deterministe, nu AI; schema nu se modifică fără confirmare.':'Type, role, nature, validation, owner and history are separate settings. Suggestions are deterministic, not AI; the schema is not changed without confirmation.', 'Observații și activitatea înregistrată.':'Observations and recorded activity.', '+ Eveniment / observație':'+ Event / observation', 'Filtrează jurnalul după element și tip de eveniment.':'Filter the journal by item and event type.', 'Element':'Item', 'Toate elementele':'All items', 'Toate tipurile':'All types', 'Reportofon':'Recorder', 'Audio-ul este păstrat local cât timp este procesat. După salvarea și recitirea independentă a memoriei structurate, este eliminat automat; poți activa păstrarea audio original din setarea de mai jos.':'Audio is kept locally while it is being processed. After structured memory is saved and independently read back, it is deleted automatically; you can enable original audio retention below.', '● Înregistrează':'● Record', 'Pauză':'Pause', 'Reia':'Resume', 'Oprește și salvează':'Stop and save', 'Recuperează înregistrarea întreruptă':'Recover interrupted recording', 'Pregătit. Microfonul pornește numai după apăsarea butonului de înregistrare.':'Ready. The microphone starts only after you press Record.', 'Înregistrări locale':'Local recordings', 'Păstrează audio-ul original după salvarea verificată a memoriei':'Keep original audio after verified memory save', 'Implicit, audio-ul temporar este eliminat numai după commit Core și recitire independentă. Transcriptul temporar este eliminat după salvare.':'By default, temporary audio is deleted only after a Core commit and independent read-back. The temporary transcript is deleted after saving.', 'Se încarcă înregistrările…':'Loading recordings…', 'Recovery procesări audio':'Audio processing recovery', 'Starea checkpoint-urilor de procesare. Nu se reia automat nicio operație și nu se șterge audio din acest panou.':'Processing checkpoint status. No operation is retried automatically and no audio is deleted from this panel.', 'Reîmprospătează starea':'Refresh status', 'Se verifică checkpoint-urile…':'Checking checkpoints…', 'Transcriere și interpretare':'Transcription and interpretation', 'Înregistrarea audio originală rămâne locală. Dacă alegi „Interpretează cu AI”, textul și contextul limitat (numele entităților și definițiile atributelor) sunt trimise către serverul Collector și providerul AI pentru interpretare; jurnalul complet și fișierele audio nu sunt trimise. Interpretarea este doar o propunere, iar salvarea cere confirmarea ta.':'The original audio recording stays on this device. If you choose “Interpret with AI”, the text and limited context (entity names and attribute definitions) are sent to the Collector server and AI provider for interpretation; the full journal and audio files are not sent. Interpretation is only a proposal and saving requires your confirmation.', 'Comandă vocală sau text':'Voice or text command', 'Draftul este salvat local automat; nu este încă un eveniment.':'The draft is saved locally automatically; it is not an event yet.', 'Șterge draft':'Clear draft', 'Observație':'Observation', 'Atribut':'Attribute', 'Vânzare':'Sale', '🎙 Transcriere live':'🎙 Live transcription', '🎙 Dictează comandă':'🎙 Dictate command', 'Interpretează local':'Interpret locally', 'Interpretează cu AI':'Interpret with AI', 'Provider AI: verificare…':'AI provider: checking…', 'Mod local disponibil. Interpretează local sau folosește OpenAI pentru limbaj natural. Core validează fiecare propunere; salvarea cere confirmarea ta.':'Local mode available. Interpret locally or use OpenAI for natural language. Core validates every proposal; saving requires your confirmation.', 'Recall · Memoria Collector':'Recall · Collector memory', 'Reconstituie contextul din entități, facts, relații și evenimente salvate. Nu caută în audio.':'Reconstruct context from saved entities, facts, relationships and events. It does not search audio.', 'Caută în memorie':'Search memory', 'Căutarea este locală și limitată la datele structurate de pe acest dispozitiv.':'Search is local and limited to structured data on this device.', 'Alarme și mementouri':'Reminders', 'Programează un reminder care te anunță chiar dacă Collector nu este deschis. Notificările sunt păstrate pe telefon.':'Schedule a reminder that notifies you even when Collector is closed. Notifications are stored on your phone.', 'Ce trebuie să-ți amintești?':'What do you need to remember?', 'Data și ora':'Date and time', 'Programează alarma':'Schedule reminder', 'Verific disponibilitatea notificărilor…':'Checking notification availability…', 'Se încarcă alarmele…':'Loading reminders…', 'Export backup audio':'Export audio backup', 'Import backup audio':'Import audio backup', 'Backupul JSON include jurnalul și datele Collector, dar':'The JSON backup includes the journal and Collector data, but', 'nu include fișierele audio':'does not include audio files', 'Înregistrările audio rămân în stocarea locală a dispozitivului și nu sunt transferate prin export/import.':'Audio recordings remain in the device’s local storage and are not transferred through export/import.', 'AI cloud folosește un serviciu securizat pe server și necesită activarea contului cloud și configurarea serviciilor pe server. Cheia OpenAI nu este stocată pe telefon. Sincronizarea între dispozitive nu este încă disponibilă. Funcțiile locale rămân disponibile și fără internet.':'Cloud AI uses a secure server-side service and requires cloud account activation and server configuration. The OpenAI key is not stored on the phone. Cross-device sync is not yet available. Local features remain available offline.', 'Șterge definitiv jurnalul de evenimente, drafturile Work, înregistrările audio și fragmentele recuperabile, indexurile audio și alarmele locale. Exportă mai întâi un backup dacă ai nevoie de el.':'Permanently delete the event journal, Work drafts, audio recordings and recoverable fragments, audio indexes and local reminders. Export a backup first if you need one.', 'Acțiunea afectează numai acest dispozitiv. Contul cloud, sesiunea de autentificare și abonamentul din Google Play / App Store rămân active; acestea se gestionează separat.':'This action affects only this device. The cloud account, authentication session and Google Play / App Store subscription remain active and are managed separately.', 'Verific disponibilitatea abonamentului…':'Checking subscription availability…', 'Restaurează achizițiile':'Restore purchases', 'Reverifică abonamentul':'Refresh subscription', 'Achizițiile sunt procesate de App Store sau Google Play. Collector verifică drepturile și consumul AI pe server.':'Purchases are processed by the App Store or Google Play. Collector verifies entitlements and AI usage on the server.', 'Recuperare cont cloud':'Cloud account recovery', 'Asociază un email și o parolă pentru a putea recupera același cont Collector și abonamentul pe alt telefon. Datele locale nu sunt încă sincronizate automat.':'Link an email and password to recover the same Collector account and subscription on another phone. Local data is not automatically synced yet.', 'Email':'Email', 'Parolă (minimum 8 caractere)':'Password (at least 8 characters)', 'Asociază emailul contului curent':'Link email to current account', 'Email existent':'Existing email', 'Parolă':'Password', 'Autentifică-te în contul existent':'Sign in to existing account', 'Cont cloud':'Cloud account', 'După configurarea serviciilor cloud, Collector poate crea o sesiune anonimă pentru funcțiile online. Ștergerea contului elimină sesiunea cloud; datele locale de pe acest telefon rămân pe dispozitiv.':'After cloud services are configured, Collector can create an anonymous session for online features. Deleting the account removes the cloud session; local data on this phone remains on the device.', 'Șterge contul cloud':'Delete cloud account', 'Activează serviciile cloud':'Enable cloud services'}
 };

 // Core CRUD, validation and recovery messages emitted by dynamically rendered Work/Think views.
 Object.assign(MESSAGES.en,{
  'Completează numele.':'Enter a name.',
  'Nume locație':'Location name',
  'Părinte (opțional)':'Parent (optional)',
  'Fără părinte':'No parent',
  'Completează numele locației.':'Enter the location name.',
  'Locație creată în ierarhia spațiilor':'Location created in the space hierarchy',
  'Locație creată':'Location created',
  'Legătură generică. Nu implică proprietate, localizare sau ierarhie.':'Generic relationship. It does not imply ownership, location or hierarchy.',
  'Localizare curentă a unei entități într-o locație. O entitate poate avea o singură locație activă; mutările păstrează istoricul.':'Current location of an entity. An entity can have only one active location; moves preserve history.',
  'Sursa este părintele logic al destinației. Direcția este sursă → copil; nu se creează automat relația inversă.':'The source is the logical parent of the destination. Direction is source → child; the inverse relationship is not created automatically.',
  'Sursa conține destinația. Pentru locații, folosește aceasta pentru seră → raft sau cameră → dulap; locațiile nu se mută.':'The source contains the destination. For locations, use this for greenhouse → shelf or room → cabinet; locations are not moved.',
  'Sursa deține destinația. Nu presupune automat drepturi exclusive sau relația inversă.':'The source owns the destination. Exclusive rights or the inverse relationship are not implied.',
  'Definește un nume explicit pentru relația specifică domeniului.':'Define an explicit name for this domain-specific relationship.',
  'Selectează locația':'Select a location',
  'Creează cel puțin două entități sau locații.':'Create at least two entities or locations.',
  'Sursă':'Source',
  'Tip relație':'Relationship type',
  'Localizat în':'Located in',
  'Părinte pentru':'Parent of',
  'Conține':'Contains',
  'Deține':'Owns',
  'Destinație':'Destination',
  'Alege sursa și destinația.':'Choose the source and destination.',
  'O locație nu se mută. Pentru ierarhia locațiilor folosește „Conține”, cu locația părinte ca sursă și locația copil ca destinație.':'A location is not moved. For location hierarchy, use “Contains”, with the parent location as the source and the child location as the destination.',
  '„Localizat în” trebuie să aibă o locație ca destinație.':'“Located in” must have a location as its destination.',
  'Măsurare':'Measurement',
  'Definiție atribut':'Attribute definition',
  'Număr':'Number',
  'Adevărat/fals':'True/false',
  'Dată':'Date',
  'Structură JSON':'JSON structure',
  'Natură':'Nature',
  'Limită recomandată minimă (opțional)':'Recommended minimum (optional)',
  'Limită recomandată maximă (opțional)':'Recommended maximum (optional)',
  'Valoare inițială':'Initial value',
  'Sugestie: măsurare numerică dinamică, cu istoric. Verifică înainte de salvare.':'Suggestion: dynamic numeric measurement with history. Review before saving.',
  'Sugestie: posibil identificator stabil. Confirmă unicitatea și semnificația.':'Suggestion: possible stable identifier. Confirm uniqueness and meaning.',
  'Sugestie generică; definește explicit semnificația temporală și rolul.':'Generic suggestion; explicitly define its temporal meaning and role.',
  'Valoare curentă / nouă':'Current / new value',
  'Sigură':'Certain',
  'Incertă':'Uncertain',
  'Cantitate inițială':'Initial quantity',
  'Locație inițială':'Initial location',
  'Fără locație':'No location',
  'Completează numele și o cantitate pozitivă.':'Enter a name and a positive quantity.',
  'Creează mai întâi o populație/grup.':'Create a population/group first.',
  'Populație / grup':'Population / group',
  'Acțiune':'Action',
  'Adaugă cantitate':'Add quantity',
  'Mută între locații':'Move between locations',
  'Locație sursă':'Source location',
  'Destinație (pentru mutare)':'Destination (for move)',
  'Selectează destinația':'Select the destination',
  'Cantitatea trebuie să fie pozitivă.':'Quantity must be positive.',
  'Alege destinația mutării.':'Choose the move destination.',
  'Cost / achiziție':'Cost / purchase',
  'Vânzare / venit':'Sale / revenue',
  'Taxă':'Fee',
  'Altă tranzacție':'Other transaction',
  'Sumă':'Amount',
  'Monedă':'Currency',
  'Entitate asociată (opțional)':'Related entity (optional)',
  'Cantitate asociată (opțional)':'Related quantity (optional)',
  'Suma trebuie să fie pozitivă sau zero.':'Amount must be zero or positive.',
  'Element asociat (opțional)':'Related item (optional)',
  'Ce s-a întâmplat? Include detalii observate.':'What happened? Include observed details.',
  'Adaugă detalii despre eveniment.':'Add event details.',
  'Închizi această relație? Evenimentul original rămâne în istoric.':'Close this relationship? The original event remains in history.',
  'Creează mai întâi o locație.':'Create a location first.',
  'Noua locație':'New location',
  'Alege locația.':'Choose a location.',
  'Nicio relație activă pentru această entitate.':'No active relationships for this entity.',
  'Selectează un fișier imagine.':'Select an image file.',
  'Fotografia depășește limita de 15 MB.':'The photo exceeds the 15 MB limit.',
  'Entitatea selectată nu mai există.':'The selected entity no longer exists.',
  'Entitatea nu mai există.':'The entity no longer exists.',
  'Ai nevoie de cel puțin două fotografii asociate acestei entități.':'You need at least two photos associated with this entity.',
  'Selectează două fotografii diferite.':'Select two different photos.',
  'Nu au fost detectate schimbări relevante.':'No relevant changes were detected.',
  'Compară fotografii în timp':'Compare photos over time',
  'Analizează cu AI Vision':'Analyze with AI Vision',
  'Analizează fotografia…':'Analyzing photo…',
  'Comparația a eșuat: ':'Comparison failed: ',
  'Analiza fotografiei a eșuat: ':'Photo analysis failed: ',
  'Integritatea datelor nu a putut fi confirmată.':'Data integrity could not be verified.',
  'Stocarea locală nu a putut inițializa baza de date.':'Local storage could not initialize the database.',
  'Versiunea schemei este invalidă sau mai nouă decât versiunea suportată. Datele originale au fost păstrate.':'The schema version is invalid or newer than the supported version. Original data was preserved.',
  'Fără nume':'Unnamed',
  'Jurnalul vechi conține un eveniment fără ID valid.':'The legacy journal contains an event without a valid ID.',
  'O definiție de atribut veche este invalidă și nu poate fi migrată automat.':'A legacy attribute definition is invalid and cannot be migrated automatically.',
  'O proiecție veche de entitate este invalidă și nu poate fi migrată automat.':'A legacy entity projection is invalid and cannot be migrated automatically.',
  'O entitate veche nu poate fi reconstruită din jurnal.':'A legacy entity cannot be reconstructed from the journal.',
  'Tipul unei entități vechi diferă de jurnal și nu poate fi migrat automat.':'A legacy entity type differs from the journal and cannot be migrated automatically.',
  'Jurnalul vechi conține evenimente care nu pot fi reconstruite.':'The legacy journal contains events that cannot be reconstructed.',
  'Migrarea nu a putut fi salvată în localStorage.':'The migration could not be saved to local storage.',
  'Modelul canonic Task pentru reminders nu este încărcat.':'The canonical Task model for reminders is not loaded.',
  'Core Port nu a fost încărcat.':'Core Port was not loaded.',
  'Citirea de verificare este blocată de starea de integritate.':'Verification read-back is blocked by the integrity state.',
  'Nu există o stare persistentă care să poată fi recitită.':'There is no persisted state available for read-back.',
  'Collector este în mod numai citire: ultima salvare necesită reverificare.':'Collector is read-only: the last save must be verified again.',
  'Datele locale sunt în curs de ștergere.':'Local data is being erased.',
  'Exportă datele originale sau importă un backup valid înainte de a continua.':'Export the original data or import a valid backup before continuing.',
  'Această intenție a fost deja procesată; nu am aplicat-o a doua oară.':'This intent was already processed; it was not applied a second time.',
  'Nu am putut salva datele pe dispozitiv. Exportă datele și eliberează spațiu.':'Could not save data on the device. Export your data and free up storage.',
  'Închide meniul':'Close menu',
  'Fără valori numerice.':'No numeric values.',
  'Fotografia nu mai este disponibilă local.':'The photo is no longer available locally.'

 });

 // Reminder lifecycle, native notification errors and dynamically rendered history.
 Object.assign(MESSAGES.en,{
  'Istoric recent':'Recent history',
  'Gata':'Done',
  'Amânat':'Snoozed',
  'Anulează':'Cancel',
  'Finalizat':'Completed',
  'Anulat':'Cancelled',
  'Nu ai alarme programate.':'You have no scheduled reminders.',
  'Istoric Core în așteptare':'Core history pending',
  'schimbare/schimbări de reminder nu au fost încă înregistrate în memoria permanentă. Datele locale sunt păstrate.':'reminder change(s) have not yet been recorded in permanent memory. Local data has been preserved.',
  'Reîncearcă sincronizarea':'Retry synchronization',
  'Starea notificării este incertă. Verifică notificările acestui telefon înainte de a crea un duplicat.':'The notification state is uncertain. Check this phone\'s notifications before creating a duplicate.',
  'Sursă Work:':'Work source:',
  'Reprogramat până la ':'Rescheduled for ',
  'Nu pot încărca alarmele: ':'Could not load reminders: ',
  'Alarmele native vor fi disponibile după instalarea aplicației Collector pe Android sau iPhone.':'Native reminders will be available after installing Collector on Android or iPhone.',
  'Nu există încă alarme pe acest dispozitiv.':'There are no reminders on this device yet.',
  'Alarma este activă; istoricul așteaptă sincronizarea cu memoria Core.':'The reminder is active; its history is waiting to sync with Core memory.',
  'Alarma a fost programată și înregistrată în memoria Core.':'The reminder was scheduled and recorded in Core memory.',
  'Nu am putut programa alarma: ':'Could not schedule the reminder: ',
  'Reminder marcat ca finalizat.':'Reminder marked as completed.',
  'Nu am putut finaliza reminderul: ':'Could not complete the reminder: ',
  'Alarma a fost amânată.':'The reminder was snoozed.',
  'Nu am putut amâna alarma: ':'Could not snooze the reminder: ',
  'Alarma a fost anulată.':'The reminder was cancelled.',
  'Nu am putut anula alarma: ':'Could not cancel the reminder: ',
  'Sincronizare incompletă: ':'Synchronization incomplete: ',
  'eveniment(e) încă în așteptare.':'event(s) still pending.',
  'Istoricul reminderelor este sincronizat cu memoria Core.':'Reminder history is synchronized with Core memory.',
  'Sincronizarea Core a eșuat: ':'Core synchronization failed: ',
  'Recovery-ul unei programări întrerupte a eșuat: ':'Recovery of an interrupted schedule failed: ',
  'Recovery reminders: ':'Reminder recovery: ',
  ' reprogramat(e), ':' rescheduled, ',
  ' anulat(e), ':' cancelled, ',
  ' cu stare incertă.':' with an uncertain state.',
  ' eveniment(e) așteaptă sincronizarea cu jurnalul Core.':' event(s) are waiting to sync with the Core journal.',
  'Permisiunea pentru notificări nu a fost acordată.':'Notification permission was not granted.',
  'Lista alarmelor este invalidă. Datele nu au fost suprascrise.':'The reminder list is invalid. Data was not overwritten.',
  'Lista alarmelor este coruptă. Datele nu au fost suprascrise.':'The reminder list is corrupted. Data was not overwritten.',
  'Lista alarmelor conține o stare necunoscută. Datele nu au fost suprascrise.':'The reminder list contains an unknown status. Data was not overwritten.',
  'Lista alarmelor conține o stare de programare necunoscută. Datele nu au fost suprascrise.':'The reminder list contains an unknown scheduling state. Data was not overwritten.',
  'Lista alarmelor conține identificatori duplicați. Datele nu au fost suprascrise.':'The reminder list contains duplicate identifiers. Data was not overwritten.',
  'Lista alarmelor conține chei idempotente duplicate. Datele nu au fost suprascrise.':'The reminder list contains duplicate idempotency keys. Data was not overwritten.',
  'Coada de sincronizare Core a unui reminder este invalidă. Datele nu au fost suprascrise.':'A reminder Core synchronization queue is invalid. Data was not overwritten.',
  'Coada de sincronizare Core conține evenimente duplicate. Datele nu au fost suprascrise.':'The Core synchronization queue contains duplicate events. Data was not overwritten.',
  'Stocarea alarmelor nu a confirmat scrierea.':'Reminder storage did not acknowledge the write.',
  'Verificarea independentă (readback) a stocării alarmelor a eșuat.':'Independent read-back verification of reminder storage failed.',
  'Lista alarmelor este invalidă. Datele nu au fost șterse.':'The reminder list is invalid. Data was not deleted.',
  'Serviciul de notificări nu este disponibil; alarmele nu au fost șterse ca să nu rămână notificări active.':'The notification service is unavailable; reminders were not deleted to avoid leaving active notifications behind.',
  'Stocarea nu a confirmat ștergerea istoricului reminderelor.':'Storage did not confirm deletion of reminder history.',
  'Alege o dată și o oră din viitor.':'Choose a future date and time.',
  'Descrierea alarmei trebuie să aibă între 1 și 160 de caractere.':'The reminder description must be between 1 and 160 characters.',
  'Durata amânării nu este acceptată.':'This snooze duration is not supported.',
  'Alarma nu mai există.':'This reminder no longer exists.',
  'Starea acestei notificări este incertă. Verifică sau anulează reminderul existent înainte de a crea altul.':'The notification state is uncertain. Check or cancel the existing reminder before creating another.',
  'Starea notificării este incertă. Verifică sau anulează reminderul existent înainte de a crea altul.':'The notification state is uncertain. Check or cancel the existing reminder before creating another.',
  'Notificările native vor fi disponibile după instalarea aplicației Collector pe Android sau iPhone.':'Native notifications will be available after installing Collector on Android or iPhone.'
 });


 // Reminder service validation and recovery failures surfaced to the user.
 Object.assign(MESSAGES.en,{
  'Stocarea pentru alarme nu este disponibilă.':'Reminder storage is unavailable.',
  'Notificările native nu sunt disponibile pe acest dispozitiv.':'Native notifications are unavailable on this device.',
  'Core nu a confirmat înregistrarea evenimentului reminder.':'Core did not confirm the reminder event.',
  'Reminderul a dispărut înainte de confirmarea sincronizării Core.':'The reminder disappeared before Core synchronization was confirmed.',
  'Reminderul în recuperare nu mai există în stocarea locală.':'The reminder being recovered no longer exists in local storage.',
  'Programarea acestei notificări are o stare incertă. Verifică sau anulează reminderul existent înainte de a crea altul.':'This notification has an uncertain scheduling state. Check or cancel the existing reminder before creating another.',
  'Nu am putut genera un identificator unic pentru alarmă.':'Could not generate a unique reminder identifier.',
  'Alarma originală nu a mai putut fi marcată ca amânată.':'The original reminder could not be marked as snoozed.',
  'Starea reminderului nu este permisă.':'This reminder state is not allowed.',
  'Există evenimente reminder nesincronizate cu jurnalul Core. Reîncearcă sincronizarea înainte de a șterge istoricul.':'Some reminder events have not synced to the Core journal. Retry synchronization before deleting history.',
  'Notificările au fost anulate și jurnalizate, dar stocarea nu poate elimina istoricul local.':'Notifications were cancelled and journaled, but storage cannot remove local history.',
  'Notificările au fost anulate și jurnalizate, dar stocarea nu a confirmat ștergerea istoricului.':'Notifications were cancelled and journaled, but storage did not confirm history deletion.',
  'Notificările au fost anulate și jurnalizate, dar lista locală este încă prezentă.':'Notifications were cancelled and journaled, but the local list is still present.',
  'Există evenimente reminder nesincronizate cu jurnalul Core. Deschide Collector pe un dispozitiv cu notificările native și sincronizează înainte de ștergere.':'Some reminder events have not synced to the Core journal. Open Collector on a device with native notifications and sync before deleting.',
  'Serviciul de notificări native nu este disponibil.':'The native notification service is unavailable.'
 });

 function normalize(value){return String(value||'').replace(/\s+/g,' ').trim()}
 function getLanguage(){try{const saved=root.localStorage?.getItem(KEY);if(SUPPORTED.includes(saved))return saved}catch(_){}const browser=String(root.navigator?.language||'ro').toLowerCase();return browser.startsWith('en')?'en':'ro'}
 let current=getLanguage(),observer=null;
 function t(key,params){const value=MESSAGES[current]?.[key]??MESSAGES.ro[key]??key;if(!params)return value;return value.replace(/\{(\w+)\}/g,(_,name)=>String(params[name]??''))}
 function translateText(value){const key=normalize(value);if(current==='ro'){for(const [source,english] of Object.entries(MESSAGES.en)){if(english===key)return MESSAGES.ro[source]??source}}return t(key)}
 function translateNode(node){if(node.nodeType!==3)return;const original=normalize(node.nodeValue);if(!original)return;const translated=translateText(original);if(translated!==original)node.nodeValue=node.nodeValue.replace(original,translated)}
 function translateElement(el){if(!el||el.nodeType!==1)return;for(const attr of ['placeholder','title','aria-label']){const value=el.getAttribute(attr);if(value){const next=translateText(value);if(next!==normalize(value)||MESSAGES.en[value])el.setAttribute(attr,next)}}for(const child of el.childNodes){if(child.nodeType===3)translateNode(child);else if(child.nodeType===1)translateElement(child)}}
 function apply(){if(!root.document)return;root.document.documentElement.lang=current==='ro'?'ro-RO':'en';root.document.documentElement.dir='ltr';if(root.document.body)translateElement(root.document.body);const select=root.document.getElementById('collectorLanguage');if(select&&select.value!==current)select.value=current;root.document.title=current==='en'?'Collector — Personal memory':'Collector — Memorie personală';root.dispatchEvent(new CustomEvent('collector:languagechange',{detail:{language:current,locale:locale()}}))}
 function locale(){return current==='ro'?'ro-RO':'en-GB'}
 function speechLanguage(){return locale()}
 function setLanguage(language){if(!SUPPORTED.includes(language))throw new RangeError('Unsupported Collector language: '+language);current=language;try{root.localStorage?.setItem(KEY,language)}catch(_){}apply();return current}
 function formatDate(value,options){return new Intl.DateTimeFormat(locale(),options||{dateStyle:'medium'}).format(value instanceof Date?value:new Date(value))}
 function formatNumber(value,options){return new Intl.NumberFormat(locale(),options).format(value)}
 function installSelector(){if(!root.document||root.document.getElementById('collectorLanguage'))return;const actions=root.document.querySelector('.header-actions');if(!actions)return;const wrap=root.document.createElement('label');wrap.className='collector-language-control';wrap.setAttribute('aria-label',t('language'));const select=root.document.createElement('select');select.id='collectorLanguage';select.setAttribute('aria-label',t('language'));select.innerHTML='<option value="ro">Română</option><option value="en">English</option>';select.value=current;select.addEventListener('change',()=>setLanguage(select.value));wrap.append(select);actions.insertBefore(wrap,actions.firstChild)}
 function init(){if(!root.document)return;installSelector();apply();if(typeof MutationObserver==='function'){observer=new MutationObserver(records=>{for(const record of records){if(record.type==='characterData')translateNode(record.target);else for(const node of record.addedNodes||[]){if(node.nodeType===3)translateNode(node);else if(node.nodeType===1)translateElement(node)}}});observer.observe(root.document.body,{subtree:true,childList:true,characterData:true})}}
 const api={supportedLanguages:SUPPORTED,getLanguage,locale,speechLanguage,t,setLanguage,formatDate,formatNumber,apply,init};
 root.CollectorI18n=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 if(root.document){if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',init,{once:true});else init()}
})(typeof window!=='undefined'?window:globalThis);

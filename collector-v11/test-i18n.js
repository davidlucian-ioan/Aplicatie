'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const I18n=require('./i18n');
const {safeContext}=require('./ai/context-sanitizer');

test('localization exposes Romanian, English and the first translated UI locales',()=>{
 assert.deepEqual(I18n.supportedLanguages,['ro','en','es','fr','de','it','pt']);
 I18n.setLanguage('ro');
 assert.equal(I18n.t('Entități'),'Entități');
 I18n.setLanguage('en');
 assert.equal(I18n.t('Entități'),'Entities');
 assert.equal(I18n.t('unknown.key'),'unknown.key');
 I18n.setLanguage('ro');
});
test('first additional UI locales translate navigation and overview controls',()=>{
 const expected={es:'Resumen',fr:'Vue d’ensemble',de:'Übersicht',it:'Panoramica',pt:'Visão geral'};
 for(const [language,label] of Object.entries(expected)){
  I18n.setLanguage(language);
  assert.equal(I18n.t('Privire de ansamblu'),label,language);
  assert.notEqual(I18n.t('language'),'Limbă',language);
  assert.notEqual(I18n.t('Șterge toate datele locale'),'Șterge toate datele locale',language);
  assert.notEqual(I18n.t('Completează numele.'),'Completează numele.',language);
  assert.notEqual(I18n.t('Cantitatea trebuie să fie pozitivă.'),'Cantitatea trebuie să fie pozitivă.',language);
  assert.notEqual(I18n.t('Nu ai alarme programate.'),'Nu ai alarme programate.',language);
  assert.notEqual(I18n.t('Permisiunea pentru notificări nu a fost acordată.'),'Permisiunea pentru notificări nu a fost acordată.',language);
  assert.notEqual(I18n.t('Scrie o întrebare pentru a căuta în memorie.'),'Scrie o întrebare pentru a căuta în memorie.',language);
 }
 I18n.setLanguage('ro');
});
test('translation coverage reports every catalog entry and remaining fallback keys',()=>{
 for(const language of ['es','fr','de','it','pt']){
  const report=I18n.translationCoverage(language);
  assert.equal(report.total>800,true);
  assert.equal(report.translated+report.missing.length,report.total);
  assert.ok(report.translated>90,language);
 }
});
test('unsupported device UI locales safely use English while voice locale remains separate',()=>{
 for(const locale of ['ja-JP','ar-SA','zh-Hans-CN'])assert.equal(I18n.uiLanguageForLocale(locale),'en',locale);
 for(const locale of ['es-MX','fr-CA','de-AT','it-CH','pt-BR'])assert.equal(I18n.uiLanguageForLocale(locale),locale.slice(0,2),locale);
 assert.equal(I18n.uiLanguageForLocale('ro-RO'),'ro');
 assert.equal(I18n.uiLanguageForLocale('ro_MD'),'ro');
});
test('language preference uses valid BCP-47 locale and deterministic formatting APIs',()=>{
 I18n.setLanguage('en');
 assert.equal(I18n.locale(),'en-GB');
 I18n.setSpeechLanguage('en-GB');
 assert.equal(I18n.speechLanguage(),'en-GB');
 assert.equal(I18n.formatNumber(1234.5),'1,234.5');
 I18n.setLanguage('ro');
 assert.equal(I18n.locale(),'ro-RO');
 I18n.setSpeechLanguage('ro-RO');
 assert.equal(I18n.speechLanguage(),'ro-RO');
 assert.throws(()=>I18n.setLanguage('xx'),/Unsupported Collector language/);
 I18n.setSpeechLanguage(null);
});
test('speech locale is independent from UI translations and accepts user locales worldwide',()=>{
 I18n.setLanguage('en');
 assert.equal(I18n.setSpeechLanguage('fr-FR'),'fr-FR');
 assert.equal(I18n.speechLanguage(),'fr-FR');
 assert.ok(I18n.speechLanguageOptions().includes('fr-FR'));
 assert.equal(I18n.setSpeechLanguage(null),I18n.speechLanguage());
 assert.throws(()=>I18n.setSpeechLanguage('<script>'),/Invalid speech language locale/);
 I18n.setLanguage('ro');
});
test('server context preserves any valid BCP-47 speech locale and defaults safely',()=>{
 assert.equal(safeContext({locale:'de-DE'}).locale,'de-DE');
 assert.equal(safeContext({locale:'zh-Hant-TW'}).locale,'zh-Hant-TW');
 assert.equal(safeContext({locale:'en-GB'}).locale,'en-GB');
 assert.equal(safeContext({locale:'<script>'}).locale,'ro-RO');
 assert.equal(safeContext({}).locale,'ro-RO');
});
test('English catalog covers core dynamically rendered CRUD and validation messages',()=>{
 I18n.setLanguage('en');
 for(const [source,expected] of [
  ['Completează numele.','Enter a name.'],
  ['Localizat în','Located in'],
  ['Cantitatea trebuie să fie pozitivă.','Quantity must be positive.'],
  ['Creează mai întâi o locație.','Create a location first.'],
  ['Închizi această relație? Evenimentul original rămâne în istoric.','Close this relationship? The original event remains in history.'],
  ['Nicio relație activă pentru această entitate.','No active relationships for this entity.'],
  ['Integritatea datelor nu a putut fi confirmată.','Data integrity could not be verified.'],
  ['Collector este în mod numai citire: ultima salvare necesită reverificare.','Collector is read-only: the last save must be verified again.'],
  ['Nu am putut salva datele pe dispozitiv. Exportă datele și eliberează spațiu.','Could not save data on the device. Export your data and free up storage.']
 ]) assert.equal(I18n.t(source),expected,source);

 for(const [source,expected] of [
  ['Stocarea pentru alarme nu este disponibilă.','Reminder storage is unavailable.'],
  ['Core nu a confirmat înregistrarea evenimentului reminder.','Core did not confirm the reminder event.'],
  ['Programarea acestei notificări are o stare incertă. Verifică sau anulează reminderul existent înainte de a crea altul.','This notification has an uncertain scheduling state. Check or cancel the existing reminder before creating another.'],
  ['Există evenimente reminder nesincronizate cu jurnalul Core. Reîncearcă sincronizarea înainte de a șterge istoricul.','Some reminder events have not synced to the Core journal. Retry synchronization before deleting history.']
 ]) assert.equal(I18n.t(source),expected,source);
 I18n.setLanguage('ro');
});
test('English catalog covers marketplace shipping and checkout totals',()=>{
 I18n.setLanguage('en');
 for(const [source,expected] of [
  ['Preț per obiect','Price per item'],
  ['Țara vânzătorului','Seller country'],
  ['Uniunea Europeană','European Union'],
  ['Statele Unite','United States'],
  ['Alte țări configurate','Other enabled countries'],
  ['Tarif transport pentru destinații','Shipping rates by destination'],
  ['Alege zonele unde expediezi și tariful per comandă. Tarifele sunt în moneda anunțului.','Choose where you ship and the per-order rate. Rates use the listing currency.'],
  ['Cost transport per comandă','Shipping cost per order'],
  ['Se aplică o singură dată la comandă și la toate țările bifate.','Charged once per order and applies to all selected countries.'],
  ['Introdu 0 dacă transportul este gratuit.','Enter 0 if shipping is free.'],
  ['Transport (o singură dată)','Shipping (once per order)'],
  ['Transport per comandă','Shipping per order'],
  ['Total de plată','Total due'],
  ['Transportul este costul stabilit de vânzător și se aplică o singură dată per comandă.','Shipping is set by the seller and charged once per order.'],
  ['Continuă la plată','Continue to payment'],
  ['Verifică suma comenzii','Check the order total'],
  ['Introdu o cantitate validă.','Enter a valid quantity.'],
  ['CO₂ adăugat','Added CO₂']
 ]) assert.equal(I18n.t(source),expected,source);
 I18n.setLanguage('ro');
});
test('all Collector HTML entry points load localization before application logic',()=>{
 const fs=require('node:fs');
 for(const path of ['index.html','index-server.html','Deschide-prin-dublu-click.html']){
  const html=fs.readFileSync(path,'utf8');
  assert.ok(html.indexOf('i18n.js')>=0,path);
  assert.ok(html.indexOf('i18n.js')<html.indexOf('app.js'),path);
 }
});

test('reminder UI strings are translated and date formatting follows the selected locale',()=>{
 const {formatReminderDate}=require('./reminders');
 I18n.setLanguage('en');
 for(const [source,expected] of [
  ['Istoric recent','Recent history'],['Gata','Done'],['Anulează','Cancel'],
  ['Finalizat','Completed'],['Anulat','Cancelled'],['Amânat','Snoozed'],['Nu ai alarme programate.','You have no scheduled reminders.'],
  ['Alarma a fost programată și înregistrată în memoria Core.','The reminder was scheduled and recorded in Core memory.'],
  ['Nu am putut programa alarma: ','Could not schedule the reminder: '],
  ['Starea notificării este incertă. Verifică notificările acestui telefon înainte de a crea un duplicat.',"The notification state is uncertain. Check this phone's notifications before creating a duplicate."],
  ['Sursă Work:','Work source:'],
  ['Permisiunea pentru notificări nu a fost acordată.','Notification permission was not granted.']
 ]) assert.equal(I18n.t(source),expected,source);
 const date='2026-12-17T10:05:00.000Z';
 assert.match(formatReminderDate(date),/17\/12\/2026|17\.12\.2026/);
 I18n.setLanguage('ro');
 assert.match(formatReminderDate(date),/17\.12\.2026/);
});

test('entity, photo memory, relationship, task and Recall interface strings are localized',()=>{
 I18n.setLanguage('en');
 for(const source of [
  'Fotografii & memorie vizuală','Fotografiile sunt păstrate local și legate de entitate în graful Collector.',
  'Adaugă fotografie','Compară fotografii în timp','Compară cu AI','Analizează cu AI Vision',
  'Nu există fotografii asociate.','Nicio relație activă pentru această entitate.','Atribute curente',
  'Înregistrează valoare','Nu există atribute.','Cronologie','Fără evenimente.','Evoluție numerică',
  'Nu există entități care corespund căutării.','Nicio entitate încă.','Personalizat','Localizat în',
  'Task-uri / reminders','Finalizat','Amânat','În lucru','Deschis','Fără termen',
  'Programare neconfirmată','Notificare programată','Prioritate','Blocat de','Sursă','Reprogramat',
  'Nu există task-uri finalizate.','Nu există task-uri anulate.',
  'Formulează răspuns cu AI din dovezile găsite','Surse verificate:','Deschide sursa'
 ]) assert.notEqual(I18n.t(source),source,source);
 I18n.setLanguage('ro');
});

test('Work voice dictation and audio capture messages have English translations',()=>{
 I18n.setLanguage('en');
 for(const source of [
  '🎙 Dictează comandă','Începe dictarea','🎙 Transcriere live','Începe transcrierea live',
  'Sesiunea vocală nu este disponibilă în acest browser. Poți introduce observația în câmpul text.',
  'Sesiune vocală activă. Poți dicta mai multe fraze; oprește sesiunea când ai terminat. Nu se salvează nimic fără confirmarea Core.',
  'Sesiunea vocală s-a încheiat fără text recunoscut. Nu s-au modificat datele.',
  'Dictarea vocală nu este disponibilă în acest browser. Poți scrie comanda sau folosi dictarea sistemului de operare.',
  'Ascult o comandă. Nu se salvează nimic fără confirmarea Core.',
  'Am recepționat dictarea. Pregătesc verificarea și preview-ul.',
  'Dictarea s-a încheiat. Verifică preview-ul înainte de salvare.',
  'Nu am putut porni microfonul: ','Dictarea nu a reușit: ',
  'Înregistrare audio activă. ','Ecranul este menținut activ. ',
  'Fragmentele sunt salvate periodic local pentru recuperare; apasă pauză sau oprește când ai terminat.',
  'Nu am putut porni înregistrarea nativă: ','Înregistrare nativă pusă pe pauză. Apasă reia sau oprește.',
  'Înregistrare nativă reluată. ','Oprire și salvare înregistrare nativă…',
  'Înregistrare nativă salvată pe telefon. ','Nu am putut salva înregistrarea nativă. Checkpointul a fost păstrat pentru recuperare: ',
  'Redă','Transcrie + AI','Reia AI din transcript','Verifică transcriptul',
  'Nu există înregistrări audio locale.','Audio trimis pentru transcriere. Înregistrarea originală rămâne locală.',
  'Transcriere reușită și salvată local. AI interpretează acum; verifică propunerea și confirmă explicit înainte de salvare.',
  'Sesiune vocală: ','Sesiunea vocală s-a întrerupt: ','Transcrierea este gata. OpenAI o interpretează și pregătește preview; nicio operație nu se salvează fără confirmare.',
  'Nu am putut porni sesiunea vocală: ',' Poți încerca din nou sau poți introduce textul.'
 ]) assert.notEqual(I18n.t(source),source,source);
 I18n.setLanguage('ro');
});

test('voice session and interrupted audio recovery messages are localized',()=>{
 I18n.setLanguage('en');
 for(const source of [
  'Oprește transcrierea live','Sesiune vocală: ','Sesiunea vocală s-a întrerupt: ',
  ' Textul capturat până acum este păstrat pentru verificare.',
  'Transcrierea este gata. OpenAI o interpretează și pregătește preview; nicio operație nu se salvează fără confirmare.',
  'Nu am putut porni sesiunea vocală: ','Dictarea nu a reușit: ',' Poți încerca din nou sau poți introduce textul.',
  'Încerc recuperarea înregistrării întrerupte…','Înregistrarea întreruptă a fost recuperată și salvată. ',
  'Înregistrarea întreruptă a fost recuperată din ',' fragmente. Verifică redarea.',
  'Recuperarea nu a reușit; datele parțiale au fost păstrate pentru o nouă încercare: ',
  'Eroare la înregistrarea audio: ','eroare necunoscută',
  'Nu s-a finalizat fișierul complet, dar există fragmente recuperabile. Apasă „Recuperează”.',
  'Evenimentul Core a fost reverificat, iar absența înregistrării audio a fost confirmată independent.',
  'Înregistrarea a intrat deja în procesare (','). Sursa este păstrată pentru recovery; ștergerea este blocată până la commit-ul verificat.',
  'Această înregistrare nu are niciun checkpoint de procesare. O ștergi definitiv fără transcriere sau salvare în Core?',
  'Înregistrarea neprocesată a fost ștearsă și absența ei a fost confirmată independent.',
  'Nu am putut confirma ștergerea. Înregistrarea este păstrată sau necesită recovery: ',
  'Stocarea transcriptelor nu este disponibilă. Audio-ul original a fost păstrat.',
  'Am reutilizat transcriptul salvat pentru această înregistrare; nu am retranscris audio-ul. AI va interpreta acum.',
  'Procesarea nu a putut fi finalizată: ',' Audio-ul original este păstrat.'
 ]) assert.notEqual(I18n.t(source),source,source);

 I18n.setLanguage('ro');
});

test('OpenAI interpretation preview, clarification and audio recovery UI are localized',()=>{
 I18n.setLanguage('en');
 for(const source of [
  'Există deja o interpretare sau o salvare în curs. Confirmă ori anulează propunerea curentă înainte de a începe alta.',
  'Scrie sau dictează mai întâi ce dorești să înregistrezi.',
  'AI procesează…',
  'Trimit textul către OpenAI pentru interpretare. Nicio modificare nu este salvată în această etapă.',
  'Checkpoint-ul de recovery nu a putut fi salvat. Interpretarea a fost oprită, iar înregistrarea audio este păstrată: ',
  'Stocarea transcriptului audio nu este disponibilă. Audio-ul original a fost păstrat.',
  'Modulul OpenAI nu este încărcat. Pornește Collector prin serverul local.',
  'Am găsit identități ambigue sau posibile duplicate și nu le voi uni automat: ',
  '. Confirmă entitatea corectă.',
  'Nu am un răspuns disponibil.','Este necesară o clarificare.','Am nevoie de o clarificare.',
  'Nu pot procesa această solicitare.','OpenAI nu a returnat o comandă validă pentru Collector.',
  'Audio-ul nu a produs entități, atribute, relații sau alte date structurate. Înregistrarea originală a fost păstrată; nicio notă brută nu a fost salvată.',
  'Această intenție a fost deja înregistrată.','Core a respins preview-ul: ',
  'Propunerea este validată, dar checkpoint-ul de recovery nu a putut fi scris. Audio-ul original rămâne păstrat: ',
  'Corecție propusă: ','Valoare anterioară: ','Valoare nouă: ','Eveniment-sursă: ',
  'Corecția va păstra evenimentul Core și proveniența.','Propunere AI · ',
  'Am interpretat cererea și am pregătit operația: ','Încredere interpretare: ',
  'Impact estimat — entități: ','relații: ','stoc: ','financiar: ',
  'OpenAI doar propune. Core a validat preview-ul. Datele nu au fost modificate. Verifică propunerea și confirmă explicit pentru salvare.',
  'Confirmă și salvează','Anulează',
  'Propunere anulată. Nu s-au modificat date; înregistrarea originală este păstrată.',
  'Interpretarea AI nu a putut fi finalizată: ','Nu pot citi înregistrările locale: ',
  'Checkpoint-urile de procesare audio nu sunt inițializate.',
  'Recovery a detectat și reindexat ',' checkpoint-uri orfane după o întrerupere.',
  'Nu există procesări AI audio întrerupte. Înregistrările păstrate rămân disponibile în Work.',
  ' procesări audio necesită verificare. Recuperarea este manuală; nimic nu este retranscris sau șters automat.',
  'Verifică finalizarea ștergerii','Reia transcriere + AI','Sursa audio nu este disponibilă local.',
  'Nu am găsit controlul pentru înregistrarea audio recuperată.','Reîncearcă recovery',
  'Reîncearcă verificarea','Nu pot citi checkpoint-urile de recovery: ',
  'Setarea de retenție audio nu a putut fi citită. Pentru siguranță, înregistrările vor fi păstrate.',
  'Setarea nu a fost confirmată de stocare.','Recitirea setării de retenție nu corespunde.',
  'Audio original va fi păstrat după salvarea memoriei.',
  'Audio original va fi eliminat după commit-ul Core verificat.',
  'Nu am putut confirma setarea. Audio-ul va fi păstrat pentru siguranță: '
 ]) assert.notEqual(I18n.t(source),source,source);
 I18n.setLanguage('ro');
});

test('Recall evidence and AI synthesis interface are localized',()=>{
 I18n.setLanguage('en');
 for(const source of [
  'Scrie o întrebare pentru a căuta în memorie.',
  ' dovezi găsite în memoria structurată. Răspunsul este bazat exclusiv pe aceste înregistrări.',
  'Nu am găsit dovezi structurate pentru această întrebare. Nu voi completa prin presupuneri.',
  'Nu există suficiente date salvate pentru a reconstrui acest context.',
  'Task-uri / reminders','Entități și context relațional','Istoric atribute / valori anterioare',
  'Verificări temporale / posibile contradicții','Relații / proveniență','Evenimente / context temporal',
  'Formulează răspuns cu AI din dovezile găsite',
  'AI primește numai dovezile recuperate mai sus, nu jurnalul complet și nu înregistrările audio. Sursele afișate sunt validate față de rezultatul local.',
  'Sinteza AI nu este disponibilă în această versiune.','AI verifică dovezile…',
  'Formulez răspunsul numai din informațiile găsite în memoria structurată.',
  'AI nu a returnat un răspuns legat de dovezi verificabile. Consultă înregistrările de mai sus.',
  'Răspuns Collector','Surse verificate:','Răspuns generat din ',' surse structurale validate.',
  'Regenerează răspunsul','Nu am putut formula un răspuns verificabil: ',
  'Recall a eșuat: ','Nu am putut interoga memoria structurată.'
 ]) assert.notEqual(I18n.t(source),source,source);
 I18n.setLanguage('ro');
});

test('Recall task, temporal diagnostics and provenance labels are localized',()=>{
 I18n.setLanguage('en');
 for(const source of [
  'Modulul de recall nu este disponibil.','Facts / atribute',
  'Finalizat','Anulat','Amânat','În lucru','Deschis','Fără termen',
  ' · Programare neconfirmată',' · Notificare programată',' · Prioritate ',
  ' · Blocat de ',' · Sursă ',' · Reprogramat ','dată necunoscută',
  'certainty necunoscută',' · corectat',
  'Schimbare în timp (date de valabilitate distincte)',
  'Posibil conflict — perioadele nu sunt clare sau se pot suprapune',
  'Valoare curentă: ',
  'Nu se modifică automat. Intrări corectate excluse: ',' · activă',
  'Dată necunoscută','Deschide sursa'
 ]) assert.notEqual(I18n.t(source),source,source);
 I18n.setLanguage('ro');
});

test('AI memory and reminder enhancement controls are localized',()=>{
 I18n.setLanguage('en');
 for(const source of [
  'Sumar inteligent','Memorie candidată · nu este salvată încă','Salvează în memorie',
  'Task-uri și reminders sugerate','Dată neclară','Acțiune',
  'Necesită clarificare înainte de creare.','Necesită clarificare înainte de programare.',
  'Creează task…','Programează…','Nu există conținut de memorie valid.',
  'Core a respins salvarea memoriei: ','Salvarea memoriei nu a fost confirmată: ',
  'Memorie salvată ✓','Memoria a fost salvată în jurnalul Collector.',
  'Reîncearcă salvarea','Memoria nu a fost salvată: ',
  'Validatorul reminder AI nu este încărcat.','Nu necesită reminder','Clarifică',
  'Modelul Core pentru task-uri nu este încărcat.','Core a respins task-ul: ',
  'Core nu a confirmat task-ul: ','Task deja creat','Task creat ✓',
  'Acțiunea AI nu este validă pentru un reminder.',
  'Serviciul de notificări native nu este disponibil pe acest dispozitiv.',
  'Deja programat','Programat ✓',' · am folosit ora implicită 09:00, locală',
  ' Notificarea este activă, dar istoricul Core este în așteptare; îl poți resincroniza din lista de alarme.',
  ' Evenimentul reminderului este înregistrat în memoria Core.',
  'Reîncearcă','Reminderul nu a fost programat: '
 ]) assert.notEqual(I18n.t(source),source,source);
 I18n.setLanguage('ro');
});

test('AI proposal spoken readback controls are localized in Romanian and English',()=>{
 I18n.setLanguage('en');
 for(const source of [
  'Ascultă rezumatul','Oprește redarea',
  'Redarea vocală nu este disponibilă pe acest dispozitiv.',
  'Oprește înregistrarea înainte de a asculta propunerea.',
  'Se pregătește redarea vocală…','Se redă rezumatul propunerii.',
  'Redarea vocală s-a încheiat.','Redarea vocală a eșuat.'
 ])assert.notEqual(I18n.t(source),source,source);
 I18n.setLanguage('ro');
 assert.equal(I18n.t('Ascultă rezumatul'),'Ascultă rezumatul');
});

test('all top-level page headings and descriptions have English translations',()=>{
 I18n.setLanguage('en');
 for(const [source,expected] of [
  ['Privire de ansamblu','Overview'],
  ['Registrul principal al elementelor urmărite.','Main register of tracked items.'],
  ['Structura și legăturile dintre elemente.','Structure and links between items.'],
  ['Populații și solduri','Inventory & balances'],
  ['Urmărește cantitățile și mișcările de stoc.','Track quantities and stock movements.'],
  ['Tranzacții și indicatori derivați din jurnal.','Transactions and indicators derived from the journal.'],
  ['Definiții, reguli de validare și istoric.','Definitions, validation rules and history.'],
  ['Observații și activitatea înregistrată.','Observations and recorded activity.'],
  ['Filtrează jurnalul după element și tip de eveniment.','Filter the journal by item and event type.'],
  ['Verificări, replay și starea jurnalului.','Checks, replay and journal status.']
 ])assert.equal(I18n.t(source),expected,source);
 I18n.setLanguage('ro');
});

test('English search placeholders and Work command example are localized',()=>{
 I18n.setLanguage('en');
 for(const [source,expected] of [
  ['Caută după nume, tip sau locație…','Search by name, type or location…'],
  ['Caută relație…','Search relationships…'],
  ['Caută locație…','Search locations…'],
  ['Caută populație sau locație…','Search population or location…'],
  ['Caută tranzacție, descriere sau entitate…','Search transaction, description or entity…'],
  ['Caută atribut sau proprietate…','Search attribute or property…'],
  ['Caută în evenimente…','Search events…'],
  ['Ex. Înregistrează observație: B3 are pH 6.4 Ex. Am vândut 2 Fancy din B3','e.g. Record an observation: B3 has pH 6.4. e.g. I sold 2 Fancy from B3'],
  ['Ex. Înregistrează observație: B3 are pH 6.4\\nEx. Am vândut 2 Fancy din B3','e.g. Record an observation: B3 has pH 6.4\ne.g. I sold 2 Fancy from B3']
 ])assert.equal(I18n.t(source),expected,source);
 I18n.setLanguage('ro');
});

test('every literal runtime UI translation key exists in the English catalog',()=>{
 const fs=require('node:fs');
 const paths=['app.js','reminders.js'];
 const missing=[];
 for(const file of paths){
  const source=fs.readFileSync(require('node:path').join(__dirname,file),'utf8');
  const literals=[...source.matchAll(/(?:\btr|\bI18n\.t)\(\s*'((?:\\.|[^'\\])*)'\s*\)/g)]
   .map(match=>match[1].replace(/\\'/g,"'").replace(/\\n/g,'\n').replace(/\\\\/g,'\\'));
  for(const key of new Set(literals)){
   if(!I18n.hasTranslation(key,'en'))missing.push(file+': '+key);
  }
 }
 assert.deepEqual(missing,[], 'Missing English translations for runtime UI literals:\n'+missing.map(key=>' - '+key).join('\n'));
});

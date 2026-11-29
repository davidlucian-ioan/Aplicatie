'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');

test('Work renders semantic summaries, memory candidates and reminder previews from structured AI',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const html=await fs.readFile(path.join(__dirname,'index.html'),'utf8');
 const provider=await fs.readFile(path.join(__dirname,'ai','provider-openai.js'),'utf8');
 assert.match(provider,/semantic_summary/);
 assert.match(provider,/memory_facts/);
 assert.match(provider,/reminder_suggestions/);
 assert.match(app,/ai\.semanticSummary/);
 assert.match(app,/ai\.memoryFacts/);
 assert.match(app,/ai\.reminderSuggestions/);
 assert.match(app,/data-ai-reminder-index/);
 assert.match(html,/ai\/reminder-intent\.js/);
});

test('AI reminder scheduling validates intent and date, requires confirmation, and is idempotent',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const reminders=await fs.readFile(path.join(__dirname,'reminders.js'),'utf8');
 assert.match(app,/CollectorReminderIntent/);
 assert.match(app,/validateReminderSuggestion/);
 assert.match(app,/if\(!confirm\(/);
 assert.ok(app.includes("idempotencyKey:'collector-ai-reminder:'+turnId+':'+index"));
 assert.match(app,/CollectorReminders\?\.schedule/);
 assert.match(reminders,/async function schedule\(input\)/);
 assert.match(reminders,/row\.idempotencyKey===key/);
 assert.match(reminders,/sourceContext/);
});

test('reminder source context and completion status are visible in the local activity list',async()=>{
 const reminders=await fs.readFile(path.join(__dirname,'reminders.js'),'utf8');
 assert.match(reminders,/Sursă Work/);
 assert.match(reminders,/data-reminder-complete/);
 assert.match(reminders,/completedAt/);
 assert.match(reminders,/status:'scheduled'/);
});

test('Recall AI synthesis receives only retrieved evidence and displays validated source citations',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const provider=await fs.readFile(path.join(__dirname,'ai','provider-openai.js'),'utf8');
 const sanitizer=await fs.readFile(path.join(__dirname,'ai','context-sanitizer.js'),'utf8');
 assert.match(app,/CollectorOpenAIProvider\.interpret\(q,\{recallEvidence:result\.evidence\}\)/);
 assert.match(app,/ai\?\.intent!=='answer'/);
 assert.match(app,/sourceMap\.has\(id\)/);
 assert.match(app,/data-recall-open-event/);
 assert.match(provider,/answer_sources/);
 assert.match(provider,/allowedRecallSources\.has\(value\)/);
 assert.match(sanitizer,/function safeRecallEvidence/);
});


test('native reminder lifecycle persists a canonical Task entity through the verified Core Port',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const helper=await fs.readFile(path.join(__dirname,'ai','reminder-task.js'),'utf8');
 const reminders=await fs.readFile(path.join(__dirname,'reminders.js'),'utf8');
 assert.match(app,/function recordReminderLifecycleInCore/);
 assert.match(app,/CollectorReminderTask\.buildCommand\(entry,db\)/);
 assert.match(app,/port\.preview\(command\)/);
 assert.match(app,/port\.execute\(command,\{confirmed:true\}\)/);
 assert.match(app,/CollectorReminders\?\.initialize\(\{onCoreEvent:recordReminderLifecycleInCore\}\)/);
 assert.match(app,/snoozed/);
 assert.match(helper,/operation:'entity\.create'/);
 assert.match(helper,/set\('taskKind','reminder'\)/);
 assert.match(helper,/set\('status',initialTerminal\?lifecycle:'open'\)/);
 assert.match(helper,/successorReminderId/);
 assert.doesNotMatch(app.slice(app.indexOf('async function recordReminderLifecycleInCore'),app.indexOf('function ensureAICorePort')),/operation:'event\.note'/);
 assert.match(reminders,/coreOutbox/);
 assert.match(reminders,/async function syncCoreOutboxInternal/);
 assert.match(reminders,/async function recoverPendingSchedulesInternal/);
 assert.match(reminders,/scheduleState:'pending'/);
 assert.match(reminders,/scheduleState:'uncertain'/);
 assert.match(reminders,/data-reminder-core-sync/);
 assert.match(reminders,/pendingCoreCount\(rows\)>0/);
});

test('canonical reminder tasks store structured lifecycle metadata without transcript context',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const helper=await fs.readFile(path.join(__dirname,'ai','reminder-task.js'),'utf8');
 const handler=app.slice(app.indexOf('async function recordReminderLifecycleInCore'),app.indexOf('function ensureAICorePort'));
 assert.match(handler,/CollectorReminderTask\.buildCommand/);
 assert.doesNotMatch(handler,/sourceContext|transcript|rawTranscript/);
 assert.match(helper,/operation:'entity\.create'/);
 assert.match(helper,/set\('taskKind','reminder'\)/);
 assert.match(helper,/set\('dueAt',dueAt\)/);
 assert.match(helper,/set\('sourceId',sourceId\)/);
 assert.doesNotMatch(helper,/sourceContext|transcript|rawTranscript/);
});

test('explicit task suggestions become replayable Core user tasks without notification side effects',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const helper=await fs.readFile(path.join(__dirname,'ai','task-command.js'),'utf8');
 const intent=await fs.readFile(path.join(__dirname,'ai','reminder-intent.js'),'utf8');
 const branch=app.slice(app.indexOf("if(checked.action==='create_task')"),app.indexOf("if(checked.action!=='schedule'"));
 assert.match(intent,/intent==='task'/);
 assert.match(intent,/action:'create_task'/);
 assert.match(branch,/taskApi\.createTaskCommand/);
 assert.match(branch,/port\.preview\(command\)/);
 assert.doesNotMatch(branch,/CollectorReminders/);
 assert.match(helper,/set\('taskKind','user'\)/);
 assert.match(helper,/operation:'entity\.create'/);
 assert.match(helper,/relation\.create/);
});


test('task completion offers a recurrence successor and persists it through Core only after confirmation',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 assert.match(app,/nextStatus==='completed'&&\['daily','weekly','monthly'\]\.includes\(task\.attributes\?\.recurrence\)/);
 assert.match(app,/api\.nextRecurrenceDate/);
 assert.match(app,/api\.createRecurringSuccessorCommand/);
 assert.match(app,/collector-task-recurrence:/);
 assert.match(app,/successorPreview\.status/);
 assert.match(app,/confirm\('Task-ul se repetă/);
 assert.match(app,/port\.execute\(successor,\{confirmed:true\}\)/);
});


test('entity photo capture is stored locally and represented as a photo entity connected in the Core graph',async()=>{
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const html=await fs.readFile(path.join(__dirname,'index.html'),'utf8');
 const serverHtml=await fs.readFile(path.join(__dirname,'index-server.html'),'utf8');
 const store=await fs.readFile(path.join(__dirname,'photo-memory.js'),'utf8');
 const css=await fs.readFile(path.join(__dirname,'style.css'),'utf8');
 assert.match(html,/photo-memory\.js/);
 assert.match(serverHtml,/photo-memory\.js/);
 assert.ok(serverHtml.indexOf('photo-memory.js')<serverHtml.indexOf('app.js'),'Photo memory must initialize before app.js');
 assert.match(app,/data-photo-capture-for/);
 assert.match(app,/capture="environment"/);
 assert.match(app,/CollectorPhotoMemory\.add/);
 assert.match(app,/entity\.create.*type:'photo'/);
 assert.match(app,/type:'depicts'/);
 assert.match(app,/commit\('photo\.attached'/);
 assert.match(app,/renderEntityPhotoGallery/);
 assert.match(store,/indexedDB\.open/);
 assert.match(store,/createIndex\('entityId'/);
 assert.match(store,/async function clearAll/);
 assert.match(store,/async function exportBackup/);
 assert.match(store,/async function prepareBackup/);
 assert.match(store,/async function importBackup/);
 assert.match(app,/CollectorPhotoMemory\.exportBackup/);
 assert.match(app,/photoAttachmentsIncluded:true/);
 assert.match(app,/photoStore\?\.prepareBackup/);
 assert.match(app,/photoStore\?\.importBackup/);
 assert.match(app,/CollectorPhotoMemory\.clearAll/);
 assert.match(app,/fotografii/);
 assert.match(css,/entity-photo-gallery/);
});

test('Photo Vision integration is Pro-gated, review-first, and commits structured observations',()=>{
 const app=require('node:fs').readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'index.html'),'utf8');
 const serverHtml=require('node:fs').readFileSync(require('node:path').join(__dirname,'index-server.html'),'utf8');
 const client=require('node:fs').readFileSync(require('node:path').join(__dirname,'ai/provider-openai-browser.js'),'utf8');
 assert.match(app,/data-photo-analyze/);assert.match(app,/analyzeEntityPhoto/);assert.match(app,/savePhotoVision/);
 assert.ok(app.includes('photo.ai_analyzed'));assert.match(app,/certainty:'uncertain'/);assert.match(app,/collectorVisionAvailable/);
 assert.ok(client.includes('/api/ai/vision'));assert.match(client,/analyzePhoto/);assert.ok(client.includes('8*1024*1024'));
 assert.ok(html.includes('provider-openai-browser.js?v=1.3'));assert.ok(serverHtml.includes('provider-openai-browser.js?v=1.3'));
});

test('Photo comparison UI requires two images, review, and explicit memory commit',()=>{
 const app=require('node:fs').readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
 const client=require('node:fs').readFileSync(require('node:path').join(__dirname,'ai/provider-openai-browser.js'),'utf8');
 const provider=require('node:fs').readFileSync(require('node:path').join(__dirname,'ai/provider-openai-vision.js'),'utf8');
 assert.ok(app.includes('photo-compare-button'));assert.ok(app.includes('startPhotoComparison'));assert.ok(app.includes('runPhotoComparison'));assert.ok(app.includes('photo.ai_compared'));assert.ok(app.includes('savePhotoVision'));assert.ok(app.includes('window.CollectorPhotoChronology.normalize(before,after)'));assert.ok(!app.includes('root.CollectorPhotoChronology=api'));assert.ok(fs.readFile(path.join(__dirname,'ai','photo-chronology.js'),'utf8'));assert.ok(app.includes('window.CollectorPhotoChronology.timestamp(a.createdAt)-window.CollectorPhotoChronology.timestamp(b.createdAt)'));assert.ok(app.includes('window.CollectorPhotoChronology.timestamp(b.createdAt)-window.CollectorPhotoChronology.timestamp(a.createdAt)'));assert.ok(app.includes('window.CollectorPhotoChronology.timestamp(b.createdAt)-window.CollectorPhotoChronology.timestamp(a.createdAt)'));
 assert.ok(client.includes('/api/ai/vision/compare'));assert.ok(app.includes('Compară fotografii în timp'));assert.ok(client.includes('comparePhotos'));assert.ok(provider.includes('compare({beforeDataUrl,afterDataUrl'));
});


test('photo chronology normalizes numeric and ISO timestamps before comparing images',async()=>{
 const chronology=require('./ai/photo-chronology');
 const app=await fs.readFile(path.join(__dirname,'app.js'),'utf8');
 const html=await fs.readFile(path.join(__dirname,'index.html'),'utf8');
 assert.ok(!app.includes('root.CollectorPhotoChronology=api'));
 assert.ok(html.includes('ai/photo-chronology.js'));
 assert.equal(chronology.timestamp(1760000000000),1760000000000);
 assert.equal(chronology.timestamp('1760000000'),1760000000000);
 assert.equal(chronology.timestamp('2026-11-29T12:00:00.000Z'),Date.parse('2026-11-29T12:00:00.000Z'));
 const older={id:'old',createdAt:'2026-11-29T10:00:00.000Z'},newer={id:'new',createdAt:'2026-11-29T11:00:00.000Z'};
 assert.deepEqual(chronology.normalize(newer,older),{before:older,after:newer});
 assert.deepEqual(chronology.normalize(older,newer),{before:older,after:newer});
});

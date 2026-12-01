'use strict';

const { test, expect } = require('@playwright/test');

test('mobile navigation opens, selects a section and closes accessibly', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/index-server.html');

  const sidebar = page.locator('#appSidebar');
  const toggle = page.getByRole('button', { name: 'Deschide meniul' });
  await expect(toggle).toBeVisible();
  await expect(sidebar).toBeHidden();

  await toggle.click();
  await expect(sidebar).toBeVisible();
  await expect(page.locator('#menuToggle')).toHaveAttribute('aria-expanded', 'true');

  await page.getByRole('button', { name: 'Entități' }).click();
  await expect(page.locator('#entities')).toBeVisible();
  await expect(sidebar).toBeHidden();
  await expect(page.locator('.nav[data-page="entities"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#menuToggle')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#menuToggle')).toBeFocused();
});

test('global action starts a local audio recording without committing an event', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() { window.__audioTrackStopped = true; } }] }) } });
    window.__audioTrackStopped = false;
    window.__wakeLockRequests = 0;
    window.__wakeLockReleases = 0;
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wakeLockRequests += 1; let released = false; return { get released() { return released; }, addEventListener() {}, release: async () => { if (!released) { released = true; window.__wakeLockReleases += 1; } } }; } } });
    window.MediaRecorder = class {
      static isTypeSupported() { return true; }
      constructor(stream, options) { this.stream = stream; this.mimeType = options?.mimeType || 'audio/webm'; this.state = 'inactive'; }
      start() { this.state = 'recording'; this.onstart?.(); }
      pause() { this.state = 'paused'; this.onpause?.(); }
      resume() { this.state = 'recording'; this.onresume?.(); }
      stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['audio-sample'], { type: this.mimeType }) }); this.onstop?.(); }
    };
  });
  await page.goto('/index-server.html');
  await page.locator('.nav[data-page="assistant"]').click();
  await page.locator('#globalVoice').click();
  await expect(page.locator('#assistant')).toBeVisible();
  await expect(page.locator('#audioRecorderStatus')).toContainText('Înregistrare audio activă');
  await expect(page.locator('#audioRecorderStatus')).toContainText('Ecranul este menținut activ');
  expect(await page.evaluate(() => window.__wakeLockRequests)).toBe(1);
  await expect(page.locator('#audioRecordPause')).toBeEnabled();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('collector_mvp_v2')).events.length)).toBe(0);
  await page.locator('#audioRecordPause').click();
  await expect(page.locator('#audioRecordResume')).toBeEnabled();
  await expect.poll(() => page.evaluate(() => window.__wakeLockReleases)).toBe(1);
  await page.locator('#audioRecordResume').click();
  await expect(page.locator('#audioRecordStop')).toBeEnabled();
  await expect.poll(() => page.evaluate(() => window.__wakeLockRequests)).toBe(2);
  await page.locator('#audioRecordStop').click();
  await expect(page.locator('#audioRecorderStatus')).toContainText('Înregistrare salvată local');
  await expect.poll(() => page.evaluate(() => window.__wakeLockReleases)).toBe(2);
  await expect(page.locator('#audioRecordingList')).toContainText('KB');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('collector_mvp_v2')).events.length)).toBe(0);
  expect(await page.evaluate(() => window.__audioTrackStopped)).toBe(true);
  await page.reload();
  await page.locator('.nav[data-page="assistant"]').click();
  await expect(page.locator('#audioRecordingList')).toContainText('KB');
  expect(await page.evaluate(async () => (await window.CollectorAudioStore.list()).length)).toBe(1);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: /Șterge înregistrarea din/ }).click();
  await expect(page.locator('#audioRecordingList')).toContainText('Nu există înregistrări audio locale');
  expect(await page.evaluate(async () => (await window.CollectorAudioStore.list()).length)).toBe(0);
});

test('desktop navigation exposes the current section to assistive technology', async ({ page }) => {
  await page.goto('/index-server.html');
  await expect(page.getByRole('navigation', { name: 'Secțiuni Collector' })).toBeVisible();
  await expect(page.locator('.nav[data-page="assistant"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'Think' })).toBeVisible();

  await page.getByRole('button', { name: 'Istoric' }).click();
  await expect(page.locator('#history')).toBeVisible();
  await expect(page.locator('.nav[data-page="history"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.nav[data-page="assistant"]')).not.toHaveAttribute('aria-current', 'page');
});

test('voice entry degrades to accessible text input when speech recognition is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: undefined });
    Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: undefined });
  });
  await page.goto('/index-server.html');
  await page.locator('.nav[data-page="assistant"]').click();
  await page.locator('#voiceSessionButton').click();

  await expect(page.locator('#assistant')).toBeVisible();
  await expect(page.locator('#commandResult')).toContainText('Sesiunea vocală nu este disponibilă');
  await expect(page.locator('#commandInput')).toBeFocused();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('collector_mvp_v2')).events.length)).toBe(0);
});


test('voice session accumulates multiple phrases and previews one note without auto-committing', async ({ page }) => {
  await page.addInitScript(() => {
    window.__collectorRecognition = null;
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: class {
      start() { window.__collectorRecognition = this; this.onstart?.(); }
      stop() { this.onend?.(); }
    } });
  });
  await page.goto('/index-server.html');
  await page.locator('.nav[data-page="assistant"]').click();
  await page.locator('#voiceSessionButton').click();
  await expect(page.locator('#voiceSessionButton')).toContainText('Oprește transcrierea');
  await page.evaluate(() => {
    const rec = window.__collectorRecognition;
    const first = [{ transcript: 'Observație: B3 are pH 6.4' }]; first.isFinal = true;
    const second = [{ transcript: 'Temperatura este 22 de grade' }]; second.isFinal = true;
    rec.onresult({ resultIndex: 0, results: [first, second] });
  });
  await expect(page.locator('#commandInput')).toHaveValue('Observație: B3 are pH 6.4 Temperatura este 22 de grade');
  await page.locator('#voiceSessionButton').click();
  // AI cloud is intentionally unavailable in CI; validate the local Core preview fallback.
  await page.locator('#parseCommand').click();
  await expect(page.locator('#confirmCoreCommand')).toBeVisible();
  await expect(page.locator('#commandResult')).toContainText('Observație');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('collector_mvp_v2')).events.length)).toBe(0);
  await page.locator('#confirmCoreCommand').click();
  await expect(page.locator('#commandResult')).toContainText('Salvat cu succes');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('collector_mvp_v2')).events.length)).toBe(1);
});

test('voice session fallback keeps text entry available when speech recognition is unsupported', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: undefined });
    Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: undefined });
  });
  await page.goto('/index-server.html');
  await page.locator('.nav[data-page="assistant"]').click();
  await page.locator('#voiceSessionButton').click();
  await expect(page.locator('#commandResult')).toContainText('Sesiunea vocală nu este disponibilă');
  await expect(page.locator('#commandInput')).toBeFocused();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('collector_mvp_v2')).events.length)).toBe(0);
});


test('one-shot dictation remains available for structured commands', async ({ page }) => {
  await page.addInitScript(() => {
    window.__oneShotStarts = 0;
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: class {
      start() { window.__oneShotStarts += 1; this.onstart?.(); }
      stop() { this.onend?.(); }
    } });
  });
  await page.goto('/index-server.html');
  await page.locator('.nav[data-page="assistant"]').click();
  await page.getByRole('button', { name: 'Începe dictarea' }).click();
  await expect(page.locator('#voiceButton')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.__oneShotStarts)).toBe(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('collector_mvp_v2')).events.length)).toBe(0);
  await page.locator('#voiceButton').click();
  await expect(page.locator('#voiceButton')).toHaveAttribute('aria-pressed', 'false');
});


test('audio recorder reports denied microphone permission and keeps Core journal unchanged', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { const error = new Error('permission denied'); error.name = 'NotAllowedError'; throw error; } } });
    window.MediaRecorder = class {};
  });
  await page.goto('/index-server.html');
  await page.locator('#globalVoice').click();
  await expect(page.locator('#audioRecorderStatus')).toContainText('Accesul la microfon a fost refuzat');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('collector_mvp_v2')).events.length)).toBe(0);
  expect(await page.evaluate(async () => (await window.CollectorAudioStore.list()).length)).toBe(0);
});


test('browser audio chunks survive reload and can be recovered from Work', async ({ page }) => {
  await page.goto('/index-server.html');
  await page.evaluate(async () => {
    const store = window.CollectorAudioStore;
    await store.beginSession({
      id: 'e2e-interrupted-audio',
      createdAt: '2026-11-25T13:00:00.000Z',
      mimeType: 'audio/webm'
    });
    await store.appendSessionChunk(
      'e2e-interrupted-audio',
      new Blob(['partial-audio-segment'], { type: 'audio/webm' }),
      4200
    );
  });

  await page.reload();
  await expect(page.locator('#audioRecoverPending')).toBeVisible();
  await page.locator('#audioRecoverPending').click();
  await expect(page.locator('#audioRecorderStatus')).toContainText('recuperată din 1 fragmente');
  await expect(page.locator('#audioRecordingList .audio-recording-row')).toHaveCount(1);

  const saved = await page.evaluate(async () => {
    const record = await window.CollectorAudioStore.get('e2e-interrupted-audio');
    return {
      text: await record.blob.text(),
      durationMs: record.durationMs,
      recovered: record.recovered,
      remaining: (await window.CollectorAudioStore.listInterruptedSessions()).length
    };
  });
  expect(saved.text).toBe('partial-audio-segment');
  expect(saved.durationMs).toBe(4200);
  expect(saved.recovered).toBe(true);
  expect(saved.remaining).toBe(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('collector_mvp_v2')).events.length)).toBe(0);
});

test('full local-data erasure clears journal, Work draft, reminder metadata and audio checkpoints but preserves cloud opt-out', async ({ page }) => {
  await page.goto('/index-server.html');
  await page.evaluate(async () => {
    await window.CollectorStorage.writeRaw('collector_mvp_v2', JSON.stringify(window.CollectorEngine.emptyState()));
    await window.CollectorStorage.writeRaw('collector_work_command_draft_v1', 'draft local');
    await window.CollectorStorage.writeRaw('collector_reminders_v1', JSON.stringify([{
      id: 'reminder-test', notificationId: 7331, title: 'Local reminder',
      at: new Date(Date.now() + 60_000).toISOString(), createdAt: new Date().toISOString()
    }]));
    localStorage.setItem('collector_cloud_opt_out', '1');
    localStorage.setItem('collector-intent:test', 'pending');
    localStorage.setItem('unrelated_app_key', 'keep');
    await window.CollectorAudioStore.beginSession({
      id: 'audio-checkpoint-test', createdAt: new Date().toISOString(), mimeType: 'audio/webm'
    });
    await window.CollectorAudioStore.appendSessionChunk('audio-checkpoint-test', new Blob(['partial audio'], { type: 'audio/webm' }), 1200);
    await window.CollectorAudioStore.save({
      id: 'audio-recording-test', createdAt: new Date().toISOString(), durationMs: 1200,
      mimeType: 'audio/webm', blob: new Blob(['saved audio'], { type: 'audio/webm' })
    });
  });
  await page.locator('.nav[data-page="audit"]').click();
  page.on('dialog', dialog => dialog.accept());
  await page.locator('#clearLocalData').click();
  await expect(page.locator('#localDataClearStatus')).toContainText('Datele locale au fost șterse');
  const result = await page.evaluate(async () => ({
    journal: await window.CollectorStorage.readRaw('collector_mvp_v2'),
    draft: await window.CollectorStorage.readRaw('collector_work_command_draft_v1'),
    reminders: await window.CollectorStorage.readRaw('collector_reminders_v1'),
    audio: await window.CollectorAudioStore.list(),
    interrupted: await window.CollectorAudioStore.listInterruptedSessions(),
    optOut: localStorage.getItem('collector_cloud_opt_out'),
    intent: localStorage.getItem('collector-intent:test'),
    unrelated: localStorage.getItem('unrelated_app_key')
  }));
  expect(result.journal).toBeNull();
  expect(result.draft).toBeNull();
  expect(result.reminders).toBeNull();
  expect(result.audio).toHaveLength(0);
  expect(result.interrupted).toHaveLength(0);
  expect(result.optOut).toBe('1');
  expect(result.intent).toBeNull();
  expect(result.unrelated).toBe('keep');
  await expect(page.locator('#entityCount')).toHaveText('0');
});


test('Think task editor previews, respects cancellation and persists edits through Core replay', async ({ page }) => {
  await page.goto('/index-server.html');
  await expect(page.locator('#entityCount')).toHaveText('0');
  const taskId = await page.evaluate(async () => {
    const Engine = window.CollectorEngine, Task = window.CollectorTaskCommand, Port = window.CollectorBrowserCorePort;
    let state = Engine.emptyState();
    const store = {
      getState: () => state,
      persistState: async next => { const raw=JSON.stringify(next),ok=await window.CollectorStorage.writeRaw('collector_mvp_v2',raw);if(ok===true)state=next;return ok; },
      readPersistedState: async () => Engine.validateImport(JSON.parse(await window.CollectorStorage.readRaw('collector_mvp_v2'))),
      publishState: async next => { state=next; }
    };
    const port=new Port({core:Engine,store});
    const command=Task.createTaskCommand({taskId:'e2e-task-edit',idempotencyKey:'e2e-create-task-edit',title:'Task inițial',priority:'normal',occurredAt:'2026-12-01T10:00:00Z'},state);
    if((await port.preview(command)).status!=='preview_ok')throw Error('Task seed preview failed');
    if((await port.execute(command,{confirmed:true})).status!=='committed')throw Error('Task seed commit failed');
    return 'e2e-task-edit';
  });
  await page.reload();
  await page.getByRole('button',{name:'Think'}).click();
  const row=page.locator('[data-task-id="'+taskId+'"]').first();
  await expect(row).toContainText('Task inițial');
  await row.locator('[data-task-edit]').click();
  await expect(page.locator('#taskEditTitle')).toHaveValue('Task inițial');
  await expect(page.locator('#taskEditDate')).toHaveValue('');
  await expect(page.locator('#taskEditTime')).toHaveValue('');
  await expect(page.locator('#taskEditPriority')).toHaveValue('normal');
  await expect(page.locator('#taskEditAssignee')).toHaveValue('');
  await expect(page.locator('#taskEditRecurrence')).toHaveValue('none');
  let unexpectedNoOpConfirm=false;
  const noOpDialog=dialog=>{unexpectedNoOpConfirm=true;void dialog.dismiss()};
  page.on('dialog',noOpDialog);
  await page.locator('#saveTaskEdit').click();
  page.off('dialog',noOpDialog);
  expect(unexpectedNoOpConfirm).toBe(false);
  await expect(page.locator('#appStatus')).toContainText('Nu există modificări de salvat');
  await expect(page.locator('#taskEditTitle')).toBeVisible();
  await page.locator('#taskEditTitle').fill('Task actualizat');
  await page.locator('#taskEditDate').fill('2030-01-03');
  await page.locator('#taskEditTime').fill('10:30');
  await page.locator('#taskEditTimezone').fill('Europe/Bucharest');
  await page.locator('#taskEditAssignee').fill('Ana');
  await page.locator('#taskEditRecurrence').selectOption('weekly');
  await page.locator('#taskEditPriority').selectOption('urgent');
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#saveTaskEdit').click();
  await expect(page.locator('#taskEditTitle')).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#saveTaskEdit').click();
  await expect(page.locator('#taskEditTitle')).toBeHidden();
  await expect(row).toContainText('Task actualizat');
  await expect(row).toContainText('2030-01-03 · 10:30 Europe/Bucharest');
  await expect(row).toContainText('Prioritate Urgentă');
  await expect(row).toContainText('Responsabil Ana');
  await expect(row).toContainText('Repetare săptămânal');
  const persisted=await page.evaluate(async taskId=>{
    const Engine=window.CollectorEngine,state=Engine.validateImport(JSON.parse(await window.CollectorStorage.readRaw('collector_mvp_v2'))),replay=Engine.replay(state.events,[]),task=replay.entities.find(entity=>entity.attributes?.taskId===taskId);
    return {task,warnings:replay.meta.replayWarnings,events:state.events};
  },taskId);
  expect(persisted.task.name).toBe('Task actualizat');
  expect(persisted.task.attributes.dueDate).toBe('2030-01-03');
  expect(persisted.task.attributes.dueTime).toBe('10:30');
  expect(persisted.task.attributes.timezone).toBe('Europe/Bucharest');
  expect(persisted.task.attributes.priority).toBe('urgent');
  expect(persisted.task.attributes.assignedTo).toBe('Ana');
  expect(persisted.task.attributes.recurrence).toBe('weekly');
  expect(persisted.warnings).toEqual([]);
  expect(persisted.events.some(event=>event.operations.some(operation=>operation.operation==='entity.rename'&&operation.data.name==='Task actualizat'))).toBe(true);
});

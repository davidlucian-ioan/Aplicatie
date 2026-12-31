'use strict';

const { test, expect } = require('@playwright/test');

test('language selector switches the complete UI between Romanian and English', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/index-server.html');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro-RO');
  const language = page.locator('#collectorLanguage');
  await expect(language).toHaveValue('ro');
  await expect(page.locator('#entities .page-intro h2')).toHaveText('Entități');

  await language.selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  await expect(page.locator('#entities .page-intro h2')).toHaveText('Entities');
  await expect(page.locator('#appSidebar nav')).toHaveAttribute('aria-label', 'Collector sections');
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible();

  await page.reload();
  await expect(page.locator('#collectorLanguage')).toHaveValue('en');
  await expect(page.locator('#entities .page-intro h2')).toHaveText('Entities');

  await page.locator('#collectorLanguage').selectOption('ro');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ro-RO');
  await expect(page.locator('#entities .page-intro h2')).toHaveText('Entități');
  await expect(page.locator('#appSidebar nav')).toHaveAttribute('aria-label', 'Secțiuni Collector');
});

test('voice language follows a worldwide device locale independently from UI language', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { configurable: true, get: () => ['fr-FR', 'en-US'] });
    Object.defineProperty(navigator, 'language', { configurable: true, get: () => 'fr-FR' });
    localStorage.setItem('collector_ui_language_v1', 'en');
  });
  await page.goto('/index-server.html');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  await expect(page.locator('#collectorLanguage')).toHaveValue('en');
  const speechLanguage = page.locator('#collectorSpeechLanguage');
  await expect(speechLanguage.locator('option[value="fr-FR"]')).toHaveCount(1);
  await expect(speechLanguage).toHaveValue('');
  expect(await page.evaluate(() => window.CollectorI18n.speechLanguage())).toBe('fr-FR');

  await speechLanguage.selectOption('en-GB');
  await page.locator('#collectorLanguage').selectOption('ro');
  expect(await page.evaluate(() => window.CollectorI18n.speechLanguage())).toBe('en-GB');
  await page.reload();
  await expect(page.locator('#collectorSpeechLanguage')).toHaveValue('en-GB');
  expect(await page.evaluate(() => window.CollectorI18n.speechLanguage())).toBe('en-GB');
});

test('English localization covers every primary workspace and keeps core controls readable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/index-server.html');
  await page.locator('#collectorLanguage').selectOption('en');

  const work = page.locator('#assistant');
  await expect(work.locator('.work-recorder h2')).toHaveText('Recorder');
  await expect(work.locator('.work-command h2')).toHaveText('Transcription and interpretation');
  await expect(work.locator('.memory-recall-panel h2')).toHaveText('Recall · Collector memory');
  await expect(work.locator('.work-reminders h2')).toHaveText('Reminders');
  await expect(work.locator('#commandInput')).toHaveAttribute('placeholder', /e\.g\.|Example/i);

  const sections = [
    {
      id: 'dashboard',
      heading: 'Overview',
      description: 'Collection status and recent activity at a glance.',
      labels: ['Quick actions', 'Active tasks', 'Latest events']
    },
    {
      id: 'entities',
      heading: 'Entities',
      description: 'Main register of tracked items.',
      labels: ['+ Entity'],
      placeholders: [['#entitySearch', 'Search by name, type or location…']]
    },
    {
      id: 'relations',
      heading: 'Relationships & locations',
      description: 'Structure and links between items.',
      labels: ['Active relationships', 'Location hierarchy'],
      placeholders: [['[data-filter-target="relationList"]', 'Search relationships…'], ['[data-filter-target="locationList"]', 'Search locations…']]
    },
    {
      id: 'inventory',
      heading: 'Inventory & balances',
      description: 'Track quantities and stock movements.',
      labels: ['Current balances', '+ Stock movement'],
      placeholders: [['[data-filter-target="stockList"]', 'Search population or location…']]
    },
    {
      id: 'finance',
      heading: 'Finance',
      description: 'Transactions and indicators derived from the journal.',
      labels: ['Event-derived metrics', 'Transactions'],
      placeholders: [['[data-filter-target="financeList"]', 'Search transaction, description or entity…']]
    },
    {
      id: 'attributes',
      heading: 'Attributes',
      description: 'Definitions, validation rules and history.',
      labels: ['+ Attribute definition'],
      placeholders: [['[data-filter-target="attributeList"]', 'Search attribute or property…']]
    },
    {
      id: 'events',
      heading: 'Events',
      description: 'Observations and recorded activity.',
      labels: ['+ Event / observation'],
      placeholders: [['[data-filter-target="eventList"]', 'Search events…']]
    },
    {
      id: 'history',
      heading: 'History',
      description: 'Filter the journal by item and event type.',
      labels: ['Item'],
      options: [['#historyEntityFilter option[value=""]', 'All items'], ['#historyTypeFilter option[value=""]', 'All types']]
    },
    {
      id: 'audit',
      heading: 'Audit & integrity',
      description: 'Checks, replay and journal status.',
      labels: ['Data audit & integrity', 'Known limitations', 'Local data on this device'],
      placeholders: [['[data-filter-target="auditList"]', 'Search audit…']]
    }
  ];

  for (const section of sections) {
    await page.locator('#menuToggle').click();
    await page.locator('.nav[data-page="' + section.id + '"]').click();
    const root = page.locator('#' + section.id);
    await expect(root.locator('.page-intro h2')).toHaveText(section.heading);
    await expect(root.locator('.page-intro p')).toHaveText(section.description);
    for (const label of section.labels) {
      await expect(root.getByText(label, { exact: true }).first()).toBeVisible();
    }
    for (const [selector, placeholder] of section.placeholders || []) {
      await expect(root.locator(selector)).toHaveAttribute('placeholder', placeholder);
    }
    for (const [selector, optionText] of section.options || []) {
      await expect(root.locator(selector)).toHaveText(optionText);
    }
      await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  }

  await page.reload();
  await expect(page.locator('#collectorLanguage')).toHaveValue('en');
  await page.locator('#menuToggle').click();
  await page.locator('.nav[data-page="inventory"]').click();
  await expect(page.locator('#inventory .page-intro h2')).toHaveText('Inventory & balances');
  await expect(page.locator('#inventory .page-intro p')).toHaveText('Track quantities and stock movements.');
});

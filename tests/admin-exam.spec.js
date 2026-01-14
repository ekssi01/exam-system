// Playwright tests for Admin Exam Builder (CRUD + Preview + Active exam)
// Usage: npx playwright test tests/admin-exam.spec.js

const { test, expect } = require('@playwright/test');
const { adminUrl, generateExamName, clearExams, readExamIndex } = require('./helpers');

test.describe('Admin Exam Builder', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to admin page and clear prior exam data
    await page.goto(adminUrl);
    await clearExams(page);
    // ensure page ready (use heading role to avoid text collisions)
    await expect(page.getByRole('heading', { name: 'Exams' })).toBeVisible();
  });

  test.afterEach(async ({ page }) => {
    // Clean up any exams created by the test
    await clearExams(page);
  });

  test('Create Exam: add MC and Short Answer questions and verify localStorage', async ({ page }) => {
    const examName = generateExamName('CreateTest');

    // Open create modal
    await page.click('#create-exam');
    await expect(page.locator('#exam-modal')).toBeVisible();

    // Fill basic info
    await page.fill('#exam-name', examName);
    await page.selectOption('#exam-level', 'A2');
    await page.fill('#exam-duration', '20');

    // Add MC question
    await page.selectOption('#q-type', 'mc');
    await page.fill('#q-text', 'What is the German word for "house"?');
    // add two options
    await page.click('#add-q-option');
    await page.click('#add-q-option');
    const optInputs = page.locator('#q-options-list input');
    await optInputs.nth(0).fill('Haus');
    await optInputs.nth(1).fill('Baum');
    await page.click('#add-question');

    // Add Short Answer question
    await page.selectOption('#q-type', 'short');
    await page.fill('#q-text', 'Translate: "Good morning"');
    await page.click('#add-question');

    // Save exam and wait for test-visible indicator (fallback for dialogs)
    await page.click('#exam-save');
    await page.waitForFunction(() => !!window.__lastSavedExamId, null, { timeout: 5000 });
    const savedId = await page.evaluate(() => window.__lastSavedExamId);
    expect(savedId).toBeTruthy();

    // Verify exam appears in index and localStorage entry exists
    const index = await readExamIndex(page);
    const entry = index.find(e => e.name === examName);
    expect(entry).toBeTruthy();
    const examRaw = await page.evaluate((id) => localStorage.getItem('exam_' + id), entry.examId);
    expect(examRaw).toBeTruthy();
    const exam = JSON.parse(examRaw);
    expect(exam.questions).toHaveLength(2);
    expect(exam.level).toBe('A2');
  });

  test('Preview Exam: read-only modal shows exam content', async ({ page }) => {
    const examName = generateExamName('PreviewTest');

    // Create exam via UI (re-use flows from prior test)
    await page.click('#create-exam');
    await page.fill('#exam-name', examName);
    await page.selectOption('#exam-level', 'B1');
    await page.fill('#exam-duration', '30');
    await page.selectOption('#q-type', 'short');
    await page.fill('#q-text', 'Write a short introduction in German.');
    await page.click('#add-question');
    await page.click('#exam-save');
    await page.waitForFunction(() => !!window.__lastSavedExamId, null, { timeout: 5000 });
    const savedIdForPreview = await page.evaluate(() => window.__lastSavedExamId);
    expect(savedIdForPreview).toBeTruthy();

    // Locate the exam item and click Preview
    const item = page.locator('.exam-item', { hasText: examName });
    await expect(item).toBeVisible();
    await item.locator('button', { hasText: 'Preview' }).click();

    // Preview modal visible and contains exam text and duration
    await expect(page.locator('#exam-preview-modal')).toBeVisible();
    await expect(page.locator('#exam-preview-body')).toContainText('Duration');
    await expect(page.locator('#exam-preview-body')).toContainText('Write a short introduction');

    // Close preview
    await page.click('#exam-preview-ok');
    await expect(page.locator('#exam-preview-modal')).toBeHidden();
  });

  test('Edit Exam: modify details and questions, verify changes persisted', async ({ page }) => {
    const examName = generateExamName('EditTest');

    // Create exam
    await page.click('#create-exam');
    await page.fill('#exam-name', examName);
    await page.selectOption('#exam-level', 'A1');
    await page.fill('#exam-duration', '15');
    await page.selectOption('#q-type', 'short');
    await page.fill('#q-text', 'Initial question');
    await page.click('#add-question');
    // Save and wait for app-exposed saved id (robust in headless/file environments)
    await page.click('#exam-save');
    await page.waitForFunction(() => !!window.__lastSavedExamId, null, { timeout: 5000 });
    const savedIdEditCreate = await page.evaluate(() => window.__lastSavedExamId);
    expect(savedIdEditCreate).toBeTruthy();

    // Edit the exam: change name, add MC question
    const item = page.locator('.exam-item', { hasText: examName });
    await item.locator('button', { hasText: 'Edit' }).click();
    await expect(page.locator('#exam-modal')).toBeVisible();

    const newName = examName + '-Edited';
    await page.fill('#exam-name', newName);
    await page.selectOption('#q-type', 'mc');
    await page.fill('#q-text', 'Choose the correct option');
    await page.click('#add-q-option');
    await page.click('#add-q-option');
    const optInputs = page.locator('#q-options-list input');
    await optInputs.nth(0).fill('Option 1');
    await optInputs.nth(1).fill('Option 2');
    await page.click('#add-question');

    // Save edited exam and wait for saved id
    await page.click('#exam-save');
    await page.waitForFunction(() => !!window.__lastSavedExamId, null, { timeout: 5000 });
    const savedIdEdit = await page.evaluate(() => window.__lastSavedExamId);
    expect(savedIdEdit).toBeTruthy();

    // Verify changes in localStorage
    const index = await readExamIndex(page);
    const entry = index.find(e => e.name === newName);
    expect(entry).toBeTruthy();
    const exam = JSON.parse(await page.evaluate((id) => localStorage.getItem('exam_' + id), entry.examId));
    expect(exam.name).toBe(newName);
    expect(exam.questions.length).toBe(2);
  });

  test('Delete Exam: remove exam and verify localStorage updated', async ({ page }) => {
    const examName = generateExamName('DeleteTest');

    // Create exam
    await page.click('#create-exam');
    await page.fill('#exam-name', examName);
    await page.selectOption('#q-type', 'short');
    await page.fill('#q-text', 'To be deleted');
    await page.click('#add-question');
    await page.click('#exam-save');
    await page.waitForFunction(() => !!window.__lastSavedExamId, null, { timeout: 5000 });
    const savedIdDelete = await page.evaluate(() => window.__lastSavedExamId);
    expect(savedIdDelete).toBeTruthy();

    const indexBefore = await readExamIndex(page);
    const entry = indexBefore.find(e => e.name === examName);
    expect(entry).toBeTruthy();

    // Delete - confirm dialog will appear
    const item = page.locator('.exam-item', { hasText: examName });
    page.once('dialog', async dialog => { expect(dialog.message()).toContain('Delete this exam'); await dialog.accept(); });
    await item.locator('button', { hasText: 'Delete' }).click();

    // Verify removed
    const indexAfter = await readExamIndex(page);
    expect(indexAfter.some(e => e.examId === entry.examId)).toBeFalsy();
    // Also check individual exam key absent
    const raw = await page.evaluate((id) => localStorage.getItem('exam_' + id), entry.examId);
    expect(raw).toBeNull();
  });

  test('Mark Active Exam: set one exam active and ensure uniqueness', async ({ page }) => {
    const name1 = generateExamName('Active1');
    const name2 = generateExamName('Active2');

    // Create first exam
    await page.click('#create-exam');
    await page.fill('#exam-name', name1);
    await page.selectOption('#q-type', 'short');
    await page.fill('#q-text', 'First exam');
    await page.click('#add-question');
    await page.click('#exam-save');
    await page.waitForFunction(() => !!window.__lastSavedExamId, null, { timeout: 5000 });
    const saved1 = await page.evaluate(() => window.__lastSavedExamId);
    expect(saved1).toBeTruthy();

    // Create second exam
    await page.click('#create-exam');
    await page.fill('#exam-name', name2);
    await page.selectOption('#q-type', 'short');
    await page.fill('#q-text', 'Second exam');
    await page.click('#add-question');
    await page.click('#exam-save');
    await page.waitForFunction(() => !!window.__lastSavedExamId, null, { timeout: 5000 });
    const saved2 = await page.evaluate(() => window.__lastSavedExamId);
    expect(saved2).toBeTruthy();

    // Mark second as active
    const item2 = page.locator('.exam-item', { hasText: name2 });
    await item2.locator('button', { hasText: 'Mark active' }).click();

    // Verify only one active in localStorage
    const idx = await readExamIndex(page);
    const activeCount = idx.filter(i => i.active).length;
    expect(activeCount).toBe(1);
    expect(idx.some(i => i.name === name2 && i.active)).toBeTruthy();
  });

});

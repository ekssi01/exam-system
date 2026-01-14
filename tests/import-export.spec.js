// Playwright tests: Export / Import workflow for Admin UI
// Run instructions:
// 1. Install: npm init -y && npm i -D @playwright/test
// 2. Install browsers: npx playwright install
// 3. Run: npx playwright test tests/import-export.spec.js

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const url = require('url');

// Helper: file:// URL to admin.html
const adminPath = path.resolve(__dirname, '..', 'admin.html');
const adminUrl = url.pathToFileURL(adminPath).href;

// Utility to list submission keys in localStorage
async function listSubmissionKeys(page){
  return await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('submission_')));
}

// Utility to read submission_index from localStorage
async function readSubmissionIndex(page){
  return await page.evaluate(() => JSON.parse(localStorage.getItem('submission_index') || '[]'));
}

// Test 1: Export -> Import -> Select none (no writes)
test('Export then Import (Select none) makes no changes', async ({ page }) => {
  // Navigate to Admin page and clear storage
  await page.goto(adminUrl);
  await page.evaluate(() => localStorage.clear());

  // Seed one existing submission
  const existingId = 's_existing_123';
  const existingSubmission = { submissionId: existingId, examId: 'exam1', studentId: 'stu1', studentName: 'Existing Student', submittedAt: new Date().toISOString(), answers: {} };
  const indexEntry = { submissionId: existingId, examId: 'exam1', studentId: 'stu1', studentName: 'Existing Student', submittedAt: existingSubmission.submittedAt };

  await page.evaluate(([s, idx]) => {
    localStorage.setItem('submission_' + s.submissionId, JSON.stringify(s));
    localStorage.setItem('submission_index', JSON.stringify([idx]));
  }, [existingSubmission, indexEntry]);

  // Ensure seed present
  let keys = await listSubmissionKeys(page);
  expect(keys).toContain('submission_' + existingId);

  // Export -> trigger export and read payload from test-visible window property
  await page.click('#export-submissions');
  const payload = await page.evaluate(() => window.__lastExportPayload);
  expect(payload).toBeTruthy();

  // Write the same payload to a temp file (simulate re-import)
  const tmpPath = path.join(__dirname, 'tmp_export_same.json');
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');

  // Capture count before import
  const beforeKeys = await listSubmissionKeys(page);

  // Import the file (set input files) and wait for preview modal
  const input = await page.$('#import-file');
  await input.setInputFiles(tmpPath);
  await page.waitForSelector('#import-preview-modal:not([hidden])');

  // 'Select none' should be disabled when there are no new items
  const selectNoneBtn = page.locator('#import-select-none-btn');
  await expect(selectNoneBtn).toBeDisabled();

  // Confirm should also be disabled
  const confirm = page.locator('#import-confirm');
  await expect(confirm).toBeDisabled();

  // Close modal (cancel)
  await page.click('#import-cancel');
  await expect(page.locator('#import-preview-modal')).toBeHidden();

  // Verify no new submission keys were added
  const afterKeys = await listSubmissionKeys(page);
  expect(afterKeys).toEqual(beforeKeys);

  // cleanup
  fs.unlinkSync(tmpPath);
});

// Test 2: Export -> modify file add one new submission -> Import -> Select all -> confirm
test('Export modified file then Import (Select all) adds the new submission', async ({ page }) => {
  await page.goto(adminUrl);
  await page.evaluate(() => localStorage.clear());

  // Seed one existing submission as before
  const existingId = 's_existing_123';
  const existingSubmission = { submissionId: existingId, examId: 'exam1', studentId: 'stu1', studentName: 'Existing Student', submittedAt: new Date().toISOString(), answers: {} };
  const indexEntry = { submissionId: existingId, examId: 'exam1', studentId: 'stu1', studentName: 'Existing Student', submittedAt: existingSubmission.submittedAt };
  await page.evaluate(([s, idx]) => {
    localStorage.setItem('submission_' + s.submissionId, JSON.stringify(s));
    localStorage.setItem('submission_index', JSON.stringify([idx]));
  }, [existingSubmission, indexEntry]);

  // Export
  await page.click('#export-submissions');
  const payload = await page.evaluate(() => window.__lastExportPayload);
  expect(payload).toBeTruthy();

  // Add one new submission into payload (not present in current localStorage)
  const newId = 's_new_456';
  const newSub = { submissionId: newId, examId: 'exam1', studentId: 'stu_new', studentName: 'New Student', submittedAt: new Date().toISOString(), answers: { q1: 'a' } };
  payload.submissionIndex.push({ submissionId: newId, examId: 'exam1', studentId: 'stu_new', studentName: 'New Student', submittedAt: newSub.submittedAt, flagged: false });
  payload.submissions[newId] = newSub;

  const tmpPath = path.join(__dirname, 'tmp_export_with_new.json');
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');

  // Import modified file
  const input = await page.$('#import-file');
  await input.setInputFiles(tmpPath);
  await page.waitForSelector('#import-preview-modal:not([hidden])');

  // Click 'Select all' and assert confirm becomes enabled
  await page.click('#import-select-all-btn');
  const confirmBtn = page.locator('#import-confirm');
  await expect(confirmBtn).toBeEnabled();

  // Intercept alert dialog to assert result contains Added: 1
  let dialogMessage = null;
  page.on('dialog', dialog => { dialogMessage = dialog.message(); dialog.accept(); });

  // Confirm import
  await page.click('#import-confirm');
  // Wait a moment for import to complete and modal to close
  await expect(page.locator('#import-preview-modal')).toBeHidden();

  expect(dialogMessage).toContain('Added: 1');

  // Verify new submission key exists in localStorage
  const keys = await listSubmissionKeys(page);
  expect(keys).toContain('submission_' + newId);

  // Verify submission_index updated and contains newId
  const index = await readSubmissionIndex(page);
  expect(index.some(i => i.submissionId === newId)).toBeTruthy();

  // cleanup
  fs.unlinkSync(tmpPath);
});

// Smoke E2E (Phase 2 Prep)
// This test is currently SKIPPED because the student runner (index.html)
// has not yet been implemented to load the active exam from localStorage.
// To enable the test once Phase 2 is implemented, remove or change the skip below.

const { test, expect } = require('@playwright/test');
const path = require('path');
const url = require('url');
const { generateExamName, clearExams } = require('./helpers');

const indexPath = path.resolve(__dirname, '..', 'index.html');
const indexUrl = url.pathToFileURL(indexPath).href;

// Skip until Phase 2 is implemented
test.skip(true, 'Phase 2 pending: student runner must read active exam from localStorage');

test.describe('Smoke E2E (Phase 2) - Student loads active exam', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('about:blank');
    await clearExams(page);
    // Also clear any student-specific state
    await page.evaluate(() => { try{ localStorage.removeItem('student_id'); }catch(e){} });
  });

  test.afterEach(async ({ page }) => {
    await clearExams(page);
  });

  test('Student should load active exam and start', async ({ page }) => {
    // Test steps (to be executed once student runner is implemented):
    // 1) Create an exam object in localStorage with active=true
    const examId = 'smoke_' + Date.now();
    const exam = {
      examId, name: generateExamName('SmokeExam'), level: 'A1', durationMinutes: 10,
      questions: [ { id: 'q1', type: 'short', text: 'Say hello' }, { id: 'q2', type: 'mc', text: 'Pick', options: ['A','B'] } ],
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), active: true
    };

    await page.goto(indexUrl);

    // Inject the exam and index into the student page's localStorage and reload
    await page.evaluate(({ examId, exam }) => {
      const idx = [{ examId, name: exam.name, level: exam.level, createdAt: exam.createdAt, active: true }];
      localStorage.setItem('exam_index', JSON.stringify(idx));
      localStorage.setItem('exam_' + examId, JSON.stringify(exam));
    }, { examId, exam });

    await page.reload();

    // EXPECTATION (once implemented): the student UI should show exam details and allow start
    await expect(page.locator('#exam-runner, #start-exam')).toBeVisible();
    await expect(page.locator('text=' + exam.name)).toBeVisible();

    // Optionally start the exam and check timer exists
    await page.click('#start-exam');
    await expect(page.locator('#timer')).toBeVisible();
  });
});

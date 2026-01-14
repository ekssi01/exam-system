Playwright tests (local)

Prerequisites

- Node.js (>= 14)

Install

1. npm init -y
2. npm i -D @playwright/test
3. npx playwright install

Run tests

- npx playwright test tests/import-export.spec.js
- npx playwright test tests/admin-exam.spec.js

Smoke E2E (Phase 2) (disabled)

- A smoke test for end-to-end Phase 2 is included at `tests/smoke-e2e.spec.js` but is intentionally skipped until the student runner reads the active exam from `localStorage`.
- To enable locally: remove or comment out the `test.skip(true, ...)` line at the top of `tests/smoke-e2e.spec.js`, then run:
  - `npx playwright test tests/smoke-e2e.spec.js`

Notes

- The smoke test injects `exam_index` and `exam_<examId>` into localStorage for the `file://` origin and verifies the student UI loads the active exam and can start it. It assumes the student runner will use these keys in Phase 2.

Notes

- Tests use the local file `admin.html` via file:// URL; ensure the repository root is the working directory when running tests.
- Tests read/write localStorage in the browser context; they clean up temporary files they create.

# German Exam — Minimal Foundation

This workspace contains a minimal, production-oriented foundation for a web-based exam system built with **Vanilla HTML, CSS, and JavaScript** (no frameworks, no build tools).

Files:
- `index.html` — Student entry point with language selector
- `admin.html` — Admin panel placeholder
- `styles.css` — Simple accessible styles
- `app.js` — Language switching and simple placeholders

How to use:
- Open `index.html` in your browser (double-click or use the editor Live Server extension)

Next steps (choose one):
1. Implement secure admin authentication (local-first)
2. Implement exam creation UI in Admin
3. Implement exam runner for students (timer, anti-cheat hooks)
4. Implement audio/listening handling and restrictions

---

Data model upgrade (multiple submissions & students) — Testing checklist:
- Student ID logic
  - On first visit a `student_id` is generated and stored in `localStorage`.
  - The Student ID input on the Student page is prefilled with the generated ID. You may enter a manual ID or name instead.
- Multiple submissions
  - Start an exam twice with the same Student ID: each Start creates a new `submission_<submissionId>` (unless you resume an in-progress submission).
  - Start exams with two different Student IDs: submissions are stored independently and listed in Admin.
- Migration
  - If `submission_index` is missing, the app will scan existing `exam_result_*` and create `submission_<submissionId>` entries and a `submission_index` (old keys are not deleted).
- Admin
  - Open `admin.html` -> Submissions: entries are read from `submission_index` and you can view answers, violation logs, download JSON, and save grades.

How to run quick tests locally:
1. Open `index.html` in two different browser profiles/windows and use different Student IDs.
2. Start, answer a few questions, Save, and Submit. Verify `localStorage` keys (`submission_*`, `submission_index`, `grade_*`).
3. Open `admin.html`, refresh and verify the submissions appear and can be graded.

If you'd like, I can now write automated QA steps you can run manually, or add a simple import/export helper to move storage data between browsers.
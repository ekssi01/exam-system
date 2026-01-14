/* app.js — Minimal app foundation for language switching and basic navigation
   - Vanilla JS, accessible, no globals
   - Next steps: add authentication, exam creation, exam runner (one feature at a time)
*/
(function(){
  'use strict';

  const locales = {
    en: {
      welcome_title: 'Welcome',
      welcome_text: 'Take your German exam from the browser. Click Start when you are ready.',
      admin_title: 'Admin Panel',
      admin_text: 'Manage exams, students and settings here. (Feature work is incremental.)',
      active_exam_none: 'No active exam (using sample)',
      active_exam_level: 'Level',
      active_exam_duration: 'Duration',
      minutes_short: 'min'
    },
    de: {
      welcome_title: 'Willkommen',
      welcome_text: 'Machen Sie Ihre Deutschprüfung im Browser. Klicken Sie auf Start, wenn Sie bereit sind.',
      admin_title: 'Admin-Bereich',
      admin_text: 'Verwalten Sie hier Prüfungen, Schüler und Einstellungen. (Funktionen schrittweise erweitert)',
      active_exam_none: 'Keine aktive Prüfung (Verwendung der Beispielprüfung)',
      active_exam_level: 'Niveau',
      active_exam_duration: 'Dauer',
      minutes_short: 'Min.'
    },
    ar: {
      welcome_title: 'مرحبًا',
      welcome_text: 'قدّم امتحان اللغة الألمانية من المتصفح. انقر ابدأ عندما تكون جاهزًا.',
      admin_title: 'لوحة المشرف',
      admin_text: 'قم بإدارة الامتحانات والطلاب والإعدادات هنا. (سيتم إضافة الميزات تدريجيًا)',
      active_exam_none: 'لا توجد امتحان نشط (استخدام المثال)',
      active_exam_level: 'المستوى',
      active_exam_duration: 'المدة',
      minutes_short: 'دقيقة'
    }
  };

  // notify listeners when the language changes so localized widgets can update
  function translatePage(lang){
    document.documentElement.lang = lang;
    // rtl support for Arabic
    document.documentElement.dir = (lang === 'ar') ? 'rtl' : 'ltr';

    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if(locales[lang] && locales[lang][key]){
        el.textContent = locales[lang][key];
      }
    });

    // dispatch an event so other parts of the UI can re-render localized strings
    try{ document.dispatchEvent(new CustomEvent('language-changed')); }catch(e){}
  }

  // Render an active exam indicator on the student page
  function renderActiveExamIndicator(){
    const container = document.getElementById('active-exam-info');
    if(!container) return;
    const titleEl = document.getElementById('active-exam-title');
    const levelEl = document.getElementById('active-exam-level');
    const durationEl = document.getElementById('active-exam-duration');
    const lang = document.documentElement.lang || 'en';
    const exam = getActiveExam();

    if(!exam || !exam.id){
      container.classList.add('hidden');
      container.setAttribute('aria-hidden','true');
      titleEl.textContent = locales[lang] && locales[lang].active_exam_none ? locales[lang].active_exam_none : 'No active exam';
      levelEl.textContent = '';
      durationEl.textContent = '';
      return;
    }

    container.classList.remove('hidden');
    container.setAttribute('aria-hidden','false');
    // visual highlight when an admin-provided exam is active
    container.classList.add('active');

    titleEl.textContent = exam.title || exam.name || 'Exam';
    levelEl.textContent = (locales[lang] && locales[lang].active_exam_level ? locales[lang].active_exam_level + ': ' : 'Level: ') + (exam.level || '');
    durationEl.textContent = (locales[lang] && locales[lang].active_exam_duration ? locales[lang].active_exam_duration + ': ' : 'Duration: ') + (exam.durationMinutes || exam.duration || '') + ' ' + (locales[lang] && locales[lang].minutes_short ? locales[lang].minutes_short : 'min');
  }

  // Update indicator when language changes
  document.addEventListener('language-changed', () => renderActiveExamIndicator());


  function translatePage(lang){
    document.documentElement.lang = lang;
    // rtl support for Arabic
    document.documentElement.dir = (lang === 'ar') ? 'rtl' : 'ltr';

    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if(locales[lang] && locales[lang][key]){
        el.textContent = locales[lang][key];
      }
    });
  }

  function initLanguageSelector(selectEl){
    const stored = localStorage.getItem('exam_lang') || navigator.language.slice(0,2) || 'en';
    const starting = (stored in locales) ? stored : 'en';
    selectEl.value = starting;
    translatePage(starting);

    selectEl.addEventListener('change', (e) => {
      const lang = e.target.value;
      localStorage.setItem('exam_lang', lang);
      translatePage(lang);
    });
  }

  function init(){
    // student page selector
    const langSelect = document.getElementById('lang-select');
    if(langSelect) initLanguageSelector(langSelect);

    // admin page selector
    const langSelectAdmin = document.getElementById('lang-select-admin');
    if(langSelectAdmin) initLanguageSelector(langSelectAdmin);

    // Exam runner implementation (timer, navigation, save answers)
    const SAMPLE_EXAM = {
      id: 'sample-1',
      title: 'Sample German Exam',
      durationMinutes: 15,
      questions: [
        { id: 'q1', type: 'mcq', text: 'Was ist die richtige Übersetzung für "apple"?', choices: ['Apfel','Banane','Orange','Gurke'] },
        { id: 'q2', type: 'short', text: 'Schreiben Sie das deutsche Wort für "house".' },
        { id: 'q3', type: 'mcq', text: 'Welche Farbe ist der Himmel?', choices: ['Grün','Blau','Rot','Schwarz'] }
      ]
    };

    // Run migration once if needed to convert old keys to the new submission model
    try{ migrateOldDataIfNeeded(); }catch(e){ console.warn('Migration check failed', e); }

    // Submission storage helpers
    // - Persist submissions under `submission_<submissionId>`
    // - Maintain a `submission_index` (array) for quick admin listing
    const submissionKey = (submissionId) => `submission_${submissionId}`;
    const submissionIndexKey = 'submission_index';

    let examState = null;
    let timerInterval = null;
    let autosaveInterval = null;

    function formatTime(sec){
      const m = Math.floor(sec / 60).toString().padStart(2,'0');
      const s = (sec % 60).toString().padStart(2,'0');
      return `${m}:${s}`;
    }

    // Student ID logic:
    // - On first visit generate and store `student_id` (used as default)
    // - The student may enter a custom Student ID / name in the input before starting
    function getOrCreateStudentId(){
      let id = localStorage.getItem('student_id');
      if(!id){ id = `s_${Date.now()}_${Math.random().toString(36).slice(2,6)}`; localStorage.setItem('student_id', id); }
      return id;
    }

    // Load submission (in-progress or finished)
    function loadSubmission(submissionId){
      const raw = localStorage.getItem(submissionKey(submissionId));
      if(!raw) return null;
      try{ return JSON.parse(raw); }catch(e){ return null; }
    }

    // Find an existing in-progress submission for the same exam & student
    function findExistingSubmission(examId, studentId){
      for(let i=0;i<localStorage.length;i++){
        const key = localStorage.key(i);
        if(!key) continue;
        if(key.indexOf('submission_') === 0){
          try{
            const s = JSON.parse(localStorage.getItem(key));
            if(s && s.examId === examId && s.studentId === studentId && !s.finished){
              return { submissionId: s.submissionId, state: s };
            }
          }catch(e){/* ignore malformed */}
        }
      }
      return null;
    }

    // Submission ID logic: `${examId}_${Date.now()}_${randomString}` (no student in the id)
    function generateSubmissionId(examId){
      return `${examId}_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
    }

    // Student runner: load the active exam from localStorage (admin sets `exam_index` and `exam_<examId>`)
    // - If an active exam is present, use that. Otherwise, fall back to SAMPLE_EXAM for backward compatibility.
    function normalizeExam(exam){
      if(!exam) return null;
      const id = exam.examId || exam.id || 'sample-1';
      const title = exam.name || exam.title || 'Exam';
      const durationMinutes = Number(exam.durationMinutes || exam.duration || 15);
      const questions = Array.isArray(exam.questions) ? exam.questions.map((q, idx) => ({
        id: q.id || `q_${idx}_${Math.random().toString(36).slice(2,5)}`,
        type: (q.type === 'mcq' || q.type === 'mc') ? 'mc' : 'short',
        text: q.text || q.prompt || '',
        choices: q.choices || q.options || [],
        timeLimit: q.timeLimit || q.timeLimitMinutes || null
      })) : [];
      return { id, title, durationMinutes, questions };
    }

    function getActiveExam(){
      try{
        const idx = JSON.parse(localStorage.getItem('exam_index') || '[]');
        const active = Array.isArray(idx) ? idx.find(i => i.active) : null;
        if(active){
          const exRaw = localStorage.getItem(`exam_${active.examId}`);
          if(exRaw){
            const ex = JSON.parse(exRaw);
            return normalizeExam(ex);
          }
        }
      }catch(e){ /* ignore parsing errors */ }
      // fallback to bundled sample exam
      return normalizeExam(SAMPLE_EXAM);
    }

    // Persist the current examState into `submission_<submissionId>` (autosave & on submit)
    function persistState(){
      if(!examState || !examState.submissionId) return;
      const payload = {
        submissionId: examState.submissionId,
        examId: examState.examId,
        studentId: examState.studentId || null,
        studentName: examState.studentName || null,
        startedAt: examState.startedAt || null,
        submittedAt: examState.submittedAt || null,
        duration: examState.duration || null,
        answers: examState.answers || {},
        violationLog: examState.violationLog || [],
        violationsCount: examState.violationsCount || 0,
        flagged: !!examState.flagged,
        finished: !!examState.finished,
        // store full state for potential migration/debug
        _state: examState
      };
      localStorage.setItem(submissionKey(examState.submissionId), JSON.stringify(payload));
      // Keep old key for backward compatibility (migration will pick these up); do not delete
      try{ localStorage.setItem(`exam_result_${examState.submissionId}`, JSON.stringify({ submissionId: payload.submissionId, examId: payload.examId, studentId: payload.studentId, answers: payload.answers, submittedAt: payload.submittedAt || null, auto: false, flagged: payload.flagged, violationsCount: payload.violationsCount })); }catch(e){}
    }

    function loadState(submissionId){
      return loadSubmission(submissionId);
    }

    function renderQuestion(){
      const exam = getActiveExam();
      const container = document.getElementById('question-container');
      const qTotalEl = document.getElementById('q-total');
      const qIndexEl = document.getElementById('q-index');
      if(!exam || !exam.questions || exam.questions.length === 0){
        container.innerHTML = '<div>No questions available for this exam.</div>';
        qTotalEl.textContent = '0';
        qIndexEl.textContent = '0';
        return;
      }
      const q = exam.questions[examState.currentIndex];
      qTotalEl.textContent = exam.questions.length;
      qIndexEl.textContent = examState.currentIndex + 1;

      container.innerHTML = '';
      const h = document.createElement('h3');
      h.textContent = `${examState.currentIndex + 1}. ${q.text}`;
      container.appendChild(h);

      const answerValue = examState.answers[q.id] || '';

      // support both 'mc' (admin) and 'mcq' (legacy sample)
      if(q.type === 'mc' || q.type === 'mcq'){
        const choices = q.choices || q.options || [];
        const ul = document.createElement('div');
        ul.className = 'choices';
        choices.forEach((choice, idx) => {
          const id = `choice_${q.id}_${idx}`;
          const label = document.createElement('label');
          label.className = 'choice-label';
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = q.id;
          input.value = choice;
          input.id = id;
          if(answerValue === choice) input.checked = true;
          input.addEventListener('change', () => {
            examState.answers[q.id] = input.value;
            persistState();
          });
          label.appendChild(input);
          const span = document.createElement('span');
          span.textContent = choice;
          label.appendChild(span);
          ul.appendChild(label);
        });
        container.appendChild(ul);
      } else if(q.type === 'short'){
        const ta = document.createElement('textarea');
        ta.rows = 4;
        ta.className = 'short-answer';
        ta.value = answerValue;
        ta.addEventListener('input', (e) => {
          examState.answers[q.id] = e.target.value;
          // don't persist on every keystroke; autosave handles it, but persist lightly
        });
        container.appendChild(ta);
      }

      // focus first interactive element for accessibility
      const first = container.querySelector('input, textarea, button');
      if(first) first.focus();
    }

    function startTimer(){
      const timerEl = document.getElementById('timer');
      if(!timerEl) return;
      if(timerInterval) clearInterval(timerInterval);
      timerInterval = setInterval(() => {
        if(examState.remainingSeconds <= 0){
          clearInterval(timerInterval);
          finishExam(true);
          return;
        }
        examState.remainingSeconds -= 1;
        timerEl.textContent = formatTime(examState.remainingSeconds);
      }, 1000);
      // immediate update
      timerEl.textContent = formatTime(examState.remainingSeconds);
    }

    function startAutosave(){
      if(autosaveInterval) clearInterval(autosaveInterval);
      autosaveInterval = setInterval(() => persistState(), 5000);
    }

    /* Anti-cheat module: detects visibility/tab switch, clipboard actions, context menu, fullscreen exit, and devtools heuristics.
       - Records violations in `examState.violationLog`
       - Shows a banner with counts and latest reason
       - On repeated violations (threshold) auto-submits and flags result
    */
    const ANTI_CHEAT = { maxViolations: 3, devtoolsThreshold: 160, devtoolsPollMs: 1000 };
    let devtoolsPoll = null;
    let devtoolsState = false;

    function updateCheatBanner(){
      const banner = document.getElementById('cheat-banner');
      if(!banner) return;
      const count = examState && examState.violationsCount ? examState.violationsCount : 0;
      if(count === 0){ banner.hidden = true; banner.textContent = ''; return; }
      const last = examState.violationLog && examState.violationLog[examState.violationLog.length - 1];
      banner.hidden = false;
      banner.textContent = `Warnings: ${count}. Latest: ${last ? last.type + (last.detail ? ' ('+last.detail+')' : '') : ''}`;
    }

    function recordViolation(type, detail){
      if(!examState) return;
      examState.violationsCount = (examState.violationsCount || 0) + 1;
      examState.violationLog = examState.violationLog || [];
      examState.violationLog.push({ type, detail: detail || '', at: new Date().toISOString() });
      persistState();
      updateCheatBanner();
      // optional immediate UI feedback
      console.warn('Anti-cheat violation:', type, detail);
      if(examState.violationsCount >= ANTI_CHEAT.maxViolations){
        try{ alert('Multiple integrity violations detected. The exam will be submitted and flagged for review.'); }catch(e){}
        // mark flagged and submit
        examState.flagged = true;
        // mark legacy flagged key (submission-scoped) for compatibility, prefer new model (submission record)
        if(examState.submissionId){ localStorage.setItem(`exam_flagged_${examState.submissionId}`, JSON.stringify({ flagged: true, at: new Date().toISOString(), violations: examState.violationsCount })); }
        finishExam(false);
      }
    }

    function onVisibilityChange(){ if(document.hidden){ recordViolation('tab-switch','document.hidden'); } }
    function onWindowBlur(){ recordViolation('blur','window lost focus'); }
    function onContextMenu(e){ e.preventDefault(); recordViolation('contextmenu','right-click'); }
    function onClipboard(e){ e.preventDefault(); recordViolation('clipboard', e.type); }
    function onKeyDownAnti(e){
      // block copy/paste/cut and most printing/devtools shortcuts
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      if(ctrl && (key === 'c' || key === 'x' || key === 'v' || key === 'p')){ e.preventDefault(); recordViolation('keyboard', key); }
      // block F12 and Ctrl+Shift+I
      if(e.key === 'F12' || (e.ctrlKey && e.shiftKey && key === 'i')){ e.preventDefault(); recordViolation('devtools-shortcut','F12/Ctrl+Shift+I'); }
    }

    function startDevtoolsPoll(){
      if(devtoolsPoll) clearInterval(devtoolsPoll);
      devtoolsPoll = setInterval(() => {
        const open = (window.outerWidth - window.innerWidth) > ANTI_CHEAT.devtoolsThreshold || (window.outerHeight - window.innerHeight) > ANTI_CHEAT.devtoolsThreshold;
        if(open && !devtoolsState){ devtoolsState = true; recordViolation('devtools','heuristic open'); }
        if(!open && devtoolsState){ devtoolsState = false; }
      }, ANTI_CHEAT.devtoolsPollMs);
    }

    function stopDevtoolsPoll(){ if(devtoolsPoll) clearInterval(devtoolsPoll); devtoolsPoll = null; devtoolsState = false; }

    function onFullscreenChange(){ if(document.fullscreenElement === null){ recordViolation('exit-fullscreen','left fullscreen'); } }

    function bindAntiCheat(){
      // visual restriction: disable text selection to discourage copy/paste
      document.body.classList.add('no-select');
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('blur', onWindowBlur);
      document.addEventListener('contextmenu', onContextMenu, true);
      document.addEventListener('copy', onClipboard, true);
      document.addEventListener('cut', onClipboard, true);
      document.addEventListener('paste', onClipboard, true);
      document.addEventListener('keydown', onKeyDownAnti, true);
      document.addEventListener('fullscreenchange', onFullscreenChange);
      startDevtoolsPoll();
      updateCheatBanner();
    }

    function unbindAntiCheat(){
      document.body.classList.remove('no-select');
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('contextmenu', onContextMenu, true);
      document.removeEventListener('copy', onClipboard, true);
      document.removeEventListener('cut', onClipboard, true);
      document.removeEventListener('paste', onClipboard, true);
      document.removeEventListener('keydown', onKeyDownAnti, true);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      stopDevtoolsPoll();
      updateCheatBanner();
    }

    function showRunner(){
      const welcome = document.getElementById('welcome');
      const runner = document.getElementById('exam-runner');
      if(welcome) welcome.hidden = true;
      if(runner) runner.hidden = false;
      renderQuestion();
      startTimer();
      startAutosave();

      // bind anti-cheat checks
      bindAntiCheat();

      // try to enter fullscreen for integrity (user gesture present on Start button)
      if(document.documentElement.requestFullscreen){
        document.documentElement.requestFullscreen().catch(() => {
          recordViolation('fullscreen-denied','user refused or blocked');
        });
      }

      // warn before leaving
      window.addEventListener('beforeunload', beforeUnloadHandler);
    }

    function beforeUnloadHandler(e){
      if(examState && !examState.finished){
        const msg = 'You have an ongoing exam. Leaving will keep your progress saved, but you may lose time.';
        e.returnValue = msg;
        return msg;
      }
    }

    function finishExam(auto){
      if(!examState) return;
      examState.finished = true;
      examState.submittedAt = new Date().toISOString();
      // persist final submission
      persistState();
      if(timerInterval) clearInterval(timerInterval);
      if(autosaveInterval) clearInterval(autosaveInterval);

      // unbind anti-cheat and exit fullscreen
      try{ unbindAntiCheat(); }catch(e){}
      if(document.fullscreenElement){ document.exitFullscreen().catch(()=>{}); }

      // append to submission_index safely (do not overwrite existing entries)
      try{
        const idxRaw = localStorage.getItem(submissionIndexKey);
        const index = idxRaw ? JSON.parse(idxRaw) : [];
        // prevent duplicate indices for same submissionId
        if(!index.find(i => i.submissionId === examState.submissionId)){
          index.push({ submissionId: examState.submissionId, examId: examState.examId, studentId: examState.studentId || null, studentName: examState.studentName || null, submittedAt: examState.submittedAt, flagged: !!examState.flagged, reviewed: false });
          localStorage.setItem(submissionIndexKey, JSON.stringify(index));
        }
      }catch(e){ console.warn('Could not update submission_index', e); }

      // legacy keys for compatibility (left in place; migration will handle conversion)
      try{ localStorage.setItem(`exam_result_${examState.submissionId}`, JSON.stringify({ submissionId: examState.submissionId, examId: examState.examId, studentId: examState.studentId, answers: examState.answers, submittedAt: examState.submittedAt, auto: !!auto, flagged: !!examState.flagged, violationsCount: examState.violationsCount || 0 })); }catch(e){}
      if(examState.flagged){ try{ localStorage.setItem(`exam_flagged_${examState.submissionId}`, JSON.stringify({ flagged: true, at: new Date().toISOString(), violations: examState.violationsCount || 0 })); }catch(e){} }

      window.removeEventListener('beforeunload', beforeUnloadHandler);
      const runner = document.getElementById('exam-runner');
      if(runner) runner.hidden = true;
      const status = document.getElementById('status');
      if(status){
        status.hidden = false;
        status.textContent = auto ? 'Time is up. Your answers were saved and submitted for manual grading.' : 'Exam submitted. Your answers were saved for manual grading.';
      }
    }

    function goNext(){
      const exam = getActiveExam();
      if(!exam) return;
      if(examState.currentIndex < exam.questions.length - 1){
        examState.currentIndex += 1;
        renderQuestion();
        persistState();
      }
    }

    function goPrev(){
      if(examState.currentIndex > 0){
        examState.currentIndex -= 1;
        renderQuestion();
        persistState();
      }
    }

    // bind runner buttons & keyboard
    const startBtn = document.getElementById('start-exam');
    if(startBtn){
      // prefill student id input with generated default for convenience
      const defaultStudentId = getOrCreateStudentId();
      const sidInput = document.getElementById('student-id'); if(sidInput && !sidInput.value) sidInput.value = defaultStudentId;

      startBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const sidInput = document.getElementById('student-id');
        const manual = sidInput && sidInput.value ? sidInput.value.trim() : '';
        const studentId = manual || getOrCreateStudentId();
        const studentName = manual || null;

        // determine active exam and use its id/duration
        const activeExam = getActiveExam();
        const examId = activeExam && activeExam.id ? activeExam.id : SAMPLE_EXAM.id;
        const examDuration = activeExam && activeExam.durationMinutes ? activeExam.durationMinutes : SAMPLE_EXAM.durationMinutes;

        // check for an existing in-progress submission for this student & exam
        const found = findExistingSubmission(examId, studentId);
        if(found){
          const resume = confirm('An in-progress submission for this Student ID was found. Resume?');
          if(resume){
            examState = found.state; // state already contains submissionId and other fields
          } else {
            const submissionId = generateSubmissionId(examId);
            examState = { submissionId, examId, studentId, studentName, currentIndex: 0, answers: {}, remainingSeconds: examDuration * 60, startedAt: new Date().toISOString(), duration: examDuration * 60, finished: false, violationsCount: 0 };
            persistState();
          }
        } else {
          const submissionId = generateSubmissionId(examId);
          examState = { submissionId, examId, studentId, studentName, currentIndex: 0, answers: {}, remainingSeconds: examDuration * 60, duration: examDuration * 60, startedAt: new Date().toISOString(), finished: false, violationsCount: 0 };
          persistState();
        }

        // show student info (include exam title when available)
        const studentInfo = document.getElementById('student-info'); if(studentInfo) studentInfo.textContent = `${activeExam && activeExam.title ? 'Exam: '+activeExam.title+' — ' : ''}Student: ${examState.studentId}${examState.studentName ? ' — '+examState.studentName : ''} (${examState.submissionId})`;        // store student profile (local-only) for convenience
        try{ localStorage.setItem(`student_${examState.studentId}`, JSON.stringify({ studentId: examState.studentId, studentName: examState.studentName || null, lastSeen: new Date().toISOString() })); }catch(e){}

        showRunner();
      });
    }

    const nextBtn = document.getElementById('next-q');
    if(nextBtn) nextBtn.addEventListener('click', goNext);
    const prevBtn = document.getElementById('prev-q');
    if(prevBtn) prevBtn.addEventListener('click', goPrev);
    const saveBtn = document.getElementById('save-progress');
    if(saveBtn) saveBtn.addEventListener('click', () => { persistState(); alert('Progress saved locally.'); });
    const submitBtn = document.getElementById('submit-exam');
    if(submitBtn) submitBtn.addEventListener('click', () => { if(confirm('Submit exam for manual grading?')) finishExam(false); });

    // keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if(!examState || examState.finished) return;
      if(e.key === 'ArrowRight') { goNext(); }
      else if(e.key === 'ArrowLeft') { goPrev(); }
      else if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's'){
        e.preventDefault(); persistState(); alert('Progress saved locally.');
      }
    });

    // UX hint for students on load
    const statusHint = document.getElementById('status');
    if(statusHint){ statusHint.hidden = false; statusHint.textContent = 'Enter your Student ID and click Start. If you have an in-progress submission for this exam it will be offered to resume.'; setTimeout(()=>{ statusHint.hidden = true; }, 4000); }

    // Render the active exam indicator on page load (student page)
    try{ renderActiveExamIndicator(); }catch(e){}


    // (Exam Builder button wiring is implemented later in the admin code)

    /* Migration: convert old keys (`exam_result_*`, `exam_flagged_*`) into new `submission_<id>` + `submission_index`
       - If `submission_index` already exists we assume migration was done previously.
       - We do NOT delete old keys; migrations are additive and marked with `_migrated: true`.
    */
    function migrateOldDataIfNeeded(){
      try{
        if(localStorage.getItem(submissionIndexKey)) return; // already migrated or using new model
        const index = [];
        for(let i=0;i<localStorage.length;i++){
          const key = localStorage.key(i);
          if(!key) continue;
          if(key.indexOf('exam_result_') === 0){
            try{
              const result = JSON.parse(localStorage.getItem(key));
              const oldId = key.slice('exam_result_'.length);
              const examId = result && result.examId ? result.examId : (result && result.examId ? result.examId : 'unknown-exam');
              // try to pull state and flagged from old keys
              const oldState = JSON.parse(localStorage.getItem(`exam_state_${oldId}`) || 'null');
              const oldFlag = JSON.parse(localStorage.getItem(`exam_flagged_${oldId}`) || 'null');

              const submissionId = generateSubmissionId(examId);
              const submission = {
                submissionId,
                examId,
                studentId: result.studentId || (oldState && oldState.studentId) || null,
                studentName: (oldState && oldState.studentName) || null,
                startedAt: (oldState && oldState.startedAt) || result.startedAt || null,
                submittedAt: result.submittedAt || null,
                duration: (oldState && oldState.duration) || null,
                answers: result.answers || {},
                violationLog: (oldState && oldState.violationLog) || [],
                violationsCount: (oldState && oldState.violationsCount) || (oldFlag && oldFlag.violations) || 0,
                flagged: !!(oldFlag || result.flagged),
                _migrated: true
              };
              // save submission and add to index
              localStorage.setItem(submissionKey(submissionId), JSON.stringify(submission));
              index.push({ submissionId: submission.submissionId, examId: submission.examId, studentId: submission.studentId, studentName: submission.studentName, submittedAt: submission.submittedAt, flagged: submission.flagged, reviewed: false, _migrated: true });
            }catch(e){ /* ignore malformed */ }
          }
        }
        if(index.length) localStorage.setItem(submissionIndexKey, JSON.stringify(index));
      }catch(e){ console.warn('Migration failed', e); }
    }

    /* Admin: read submissions from `submission_index` when present; fall back to old keys if not migrated */
    function scanSubmissions(){
      const items = [];
      const idxRaw = localStorage.getItem(submissionIndexKey);
      if(idxRaw){
        try{
          const index = JSON.parse(idxRaw) || [];
          index.forEach(entry => {
            const s = loadSubmission(entry.submissionId) || {};
            const grade = JSON.parse(localStorage.getItem(`grade_${entry.submissionId}`) || 'null');
            items.push({ submissionId: entry.submissionId, examId: entry.examId, studentId: entry.studentId, studentName: entry.studentName, submittedAt: entry.submittedAt, flagged: entry.flagged, reviewed: entry.reviewed, submission: s, grade });
          });
        }catch(e){ console.warn('Invalid submission_index', e); }
      } else {
        // fallback: pre-migration behavior (scan old keys)
        for(let i=0;i<localStorage.length;i++){
          const key = localStorage.key(i);
          if(!key) continue;
          if(key.indexOf('exam_result_') === 0){
            try{
              const result = JSON.parse(localStorage.getItem(key));
              const submissionId = result && result.submissionId ? result.submissionId : key.slice('exam_result_'.length);
              const submission = loadSubmission(submissionId) || null;
              const flagged = JSON.parse(localStorage.getItem(`exam_flagged_${submissionId}`) || 'null');
              const grade = JSON.parse(localStorage.getItem(`grade_${submissionId}`) || 'null');
              items.push({ submissionId, examId: result.examId, studentId: result.studentId, studentName: (submission && submission.studentName) || null, submittedAt: result.submittedAt, flagged: flagged ? flagged.flagged : false, reviewed: false, submission, grade });
            }catch(e){/* ignore malformed */}
          }
        }
      }

      // sort by submittedAt desc if available
      items.sort((a,b) => {
        const da = a.submittedAt ? Date.parse(a.submittedAt) : 0;
        const db = b.submittedAt ? Date.parse(b.submittedAt) : 0;
        return db - da;
      });
      return items;
    }

    function renderSubmissionsList(items){
      const listEl = document.getElementById('submissions-list');
      if(!listEl) return;
      const search = (document.getElementById('search-sub') || {value:''}).value.trim().toLowerCase();
      const flaggedOnly = (document.getElementById('filter-flagged') || {checked:false}).checked;
      listEl.innerHTML = '';
      items.filter(item => {
        if(flaggedOnly && !item.flagged) return false;
        if(!search) return true;
        return (item.examId && item.examId.toLowerCase().includes(search)) || (item.studentId && item.studentId.toLowerCase().includes(search)) || (item.submittedAt && item.submittedAt.toLowerCase().includes(search));
      }).forEach(item => {
        const row = document.createElement('div');
        row.className = 'submission-row';

        const meta = document.createElement('div');
        meta.className = 'submission-meta';
        const id = document.createElement('div'); id.textContent = `${item.examId} — ${item.studentId || 'Unknown'}`;
        const submitted = document.createElement('div'); submitted.textContent = item.submittedAt ? new Date(item.submittedAt).toLocaleString() : 'N/A';
        meta.appendChild(id); meta.appendChild(submitted);
        if(item.flagged){ const b = document.createElement('div'); b.className = 'submission-badge'; b.textContent = 'FLAGGED'; meta.appendChild(b); }
        const vCount = item.submission && item.submission.violationsCount ? item.submission.violationsCount : 0;
        if(vCount){ const v = document.createElement('div'); v.textContent = `${vCount} violations`; meta.appendChild(v); }

        const actions = document.createElement('div'); actions.className = 'submission-actions';
        const viewBtn = document.createElement('button'); viewBtn.textContent = 'View';
        viewBtn.addEventListener('click', () => showSubmissionDetail(item));
        const downloadBtn = document.createElement('button'); downloadBtn.textContent = 'Download';
        downloadBtn.addEventListener('click', () => downloadSubmission(item));
        const gradeBtn = document.createElement('button'); gradeBtn.textContent = item.grade ? (item.grade.grade || 'Graded') : 'Grade';
        gradeBtn.addEventListener('click', () => { showSubmissionDetail(item); document.getElementById('score-input')?.focus(); });
        actions.appendChild(viewBtn); actions.appendChild(downloadBtn); actions.appendChild(gradeBtn);

        row.appendChild(meta); row.appendChild(actions);
        listEl.appendChild(row);
      });
    }

    function showSubmissionDetail(item){
      const detail = document.getElementById('submission-detail');
      if(!detail) return;
      detail.hidden = false; detail.innerHTML = '';
      const h = document.createElement('h4'); h.textContent = `Submission: ${item.examId} — ${item.studentId || 'Unknown'} — ${item.submissionId}`;
      detail.appendChild(h);

      if(item.flagged) {
        const f = document.createElement('div'); f.className = 'submission-badge'; f.textContent = 'FLAGGED'; detail.appendChild(f);
      }

      const answersHeader = document.createElement('h5'); answersHeader.textContent = 'Answers';
      detail.appendChild(answersHeader);
      const pre = document.createElement('pre'); pre.textContent = JSON.stringify(item.result && item.result.answers ? item.result.answers : {}, null, 2);
      detail.appendChild(pre);

      const violationsHeader = document.createElement('h5'); violationsHeader.textContent = 'Violation Log';
      detail.appendChild(violationsHeader);
      const viol = document.createElement('pre'); viol.textContent = item.state && item.state.violationLog ? JSON.stringify(item.state.violationLog, null, 2) : 'No known violations.';
      detail.appendChild(viol);

      const gradeHeader = document.createElement('h5'); gradeHeader.textContent = 'Grade / Review';
      detail.appendChild(gradeHeader);

      const form = document.createElement('div');
      form.innerHTML = `
        <label>Score (0-100) <input id="score-input" type="number" min="0" max="100" value="${item.grade && item.grade.score != null ? item.grade.score : ''}"></label>
        <label>Grade <input id="grade-input" type="text" value="${item.grade && item.grade.grade ? item.grade.grade : ''}"></label>
        <label>Notes <textarea id="notes-input">${item.grade && item.grade.notes ? item.grade.notes : ''}</textarea></label>
        <div style="margin-top:.5rem">
          <button id="save-grade" class="secondary">Save Grade</button>
          <button id="mark-reviewed">Mark Reviewed</button>
          <button id="close-detail" class="secondary">Close</button>
        </div>
      `;
      // small styles for inputs
      Array.from(form.querySelectorAll('label')).forEach(l => { l.style.display = 'block'; l.style.margin = '.4rem 0'; });
      Array.from(form.querySelectorAll('input,textarea')).forEach(el => { el.style.width = '100%'; el.style.maxWidth = '480px'; });
      detail.appendChild(form);

      document.getElementById('save-grade').addEventListener('click', () => saveGrade(item));
      document.getElementById('mark-reviewed').addEventListener('click', () => { saveGrade(item, { reviewed: true }); });
      document.getElementById('close-detail').addEventListener('click', () => { detail.hidden = true; document.getElementById('submission-detail').innerHTML = ''; });
    }

    function downloadSubmission(item){
      const filename = `${item.examId}_${item.result && item.result.submittedAt ? item.result.submittedAt.replace(/[: ]/g,'_') : 'submission'}.json`;
      const payload = { examId: item.examId, result: item.result, state: item.state, flagged: item.flagged, grade: item.grade };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    }

    function renderSubmissionsList(items){
      const listEl = document.getElementById('submissions-list');
      if(!listEl) return;
      const search = (document.getElementById('search-sub') || {value:''}).value.trim().toLowerCase();
      const flaggedOnly = (document.getElementById('filter-flagged') || {checked:false}).checked;
      listEl.innerHTML = '';
      items.filter(item => {
        if(flaggedOnly && !item.flagged) return false;
        if(!search) return true;
        return item.examId.toLowerCase().includes(search) || (item.result && item.result.submittedAt && item.result.submittedAt.toLowerCase().includes(search));
      }).forEach(item => {
        const row = document.createElement('div');
        row.className = 'submission-row';

        const meta = document.createElement('div');
        meta.className = 'submission-meta';
        const id = document.createElement('div'); id.textContent = item.examId;
        const submitted = document.createElement('div'); submitted.textContent = item.result && item.result.submittedAt ? new Date(item.result.submittedAt).toLocaleString() : 'N/A';
        meta.appendChild(id); meta.appendChild(submitted);
        if(item.flagged){ const b = document.createElement('div'); b.className = 'submission-badge'; b.textContent = 'FLAGGED'; meta.appendChild(b); }
        if(item.state && item.state.violationsCount){ const v = document.createElement('div'); v.textContent = `${item.state.violationsCount} violations`; meta.appendChild(v); }

        const actions = document.createElement('div'); actions.className = 'submission-actions';
        const viewBtn = document.createElement('button'); viewBtn.textContent = 'View';
        viewBtn.addEventListener('click', () => showSubmissionDetail(item));
        const downloadBtn = document.createElement('button'); downloadBtn.textContent = 'Download';
        downloadBtn.addEventListener('click', () => downloadSubmission(item));
        const gradeBtn = document.createElement('button'); gradeBtn.textContent = item.grade ? (item.grade.grade || 'Graded') : 'Grade';
        gradeBtn.addEventListener('click', () => { showSubmissionDetail(item); document.getElementById('score-input')?.focus(); });
        actions.appendChild(viewBtn); actions.appendChild(downloadBtn); actions.appendChild(gradeBtn);

        row.appendChild(meta); row.appendChild(actions);
        listEl.appendChild(row);
      });
    }

    function showSubmissionDetail(item){
      const detail = document.getElementById('submission-detail');
      if(!detail) return;
      // ensure we have the full submission loaded
      const submission = item.submission || loadSubmission(item.submissionId);
      detail.hidden = false; detail.innerHTML = '';
      const h = document.createElement('h4'); h.textContent = `Submission: ${item.examId} — ${item.studentId || 'Unknown'} — ${item.submissionId}`;
      detail.appendChild(h);

      if(item.flagged) {
        const f = document.createElement('div'); f.className = 'submission-badge'; f.textContent = 'FLAGGED'; detail.appendChild(f);
      }

      const answersHeader = document.createElement('h5'); answersHeader.textContent = 'Answers';
      detail.appendChild(answersHeader);
      const pre = document.createElement('pre'); pre.textContent = JSON.stringify(submission && submission.answers ? submission.answers : {}, null, 2);
      detail.appendChild(pre);

      const violationsHeader = document.createElement('h5'); violationsHeader.textContent = 'Violation Log';
      detail.appendChild(violationsHeader);
      const viol = document.createElement('pre'); viol.textContent = submission && submission.violationLog ? JSON.stringify(submission.violationLog, null, 2) : 'No known violations.';
      detail.appendChild(viol);

      const gradeHeader = document.createElement('h5'); gradeHeader.textContent = 'Grade / Review';
      detail.appendChild(gradeHeader);

      const gradeObj = item.grade || JSON.parse(localStorage.getItem(`grade_${item.submissionId}`) || 'null');

      const form = document.createElement('div');
      form.innerHTML = `
        <label>Score (0-100) <input id="score-input" type="number" min="0" max="100" value="${gradeObj && gradeObj.score != null ? gradeObj.score : ''}"></label>
        <label>Grade <input id="grade-input" type="text" value="${gradeObj && gradeObj.grade ? gradeObj.grade : ''}"></label>
        <label>Notes <textarea id="notes-input">${gradeObj && gradeObj.notes ? gradeObj.notes : ''}</textarea></label>
        <div style="margin-top:.5rem">
          <button id="save-grade" class="secondary">Save Grade</button>
          <button id="mark-reviewed">Mark Reviewed</button>
          <button id="close-detail" class="secondary">Close</button>
        </div>
      `;
      // small styles for inputs
      Array.from(form.querySelectorAll('label')).forEach(l => { l.style.display = 'block'; l.style.margin = '.4rem 0'; });
      Array.from(form.querySelectorAll('input,textarea')).forEach(el => { el.style.width = '100%'; el.style.maxWidth = '480px'; });
      detail.appendChild(form);

      document.getElementById('save-grade').addEventListener('click', () => saveGrade(item));
      document.getElementById('mark-reviewed').addEventListener('click', () => { saveGrade(item, { reviewed: true }); });
      document.getElementById('close-detail').addEventListener('click', () => { detail.hidden = true; document.getElementById('submission-detail').innerHTML = ''; });
    }

    function saveGrade(item, opts){
      const score = Number(document.getElementById('score-input').value || 0);
      const gradeText = document.getElementById('grade-input').value || '';
      const notes = document.getElementById('notes-input').value || '';
      const submissionId = item.submissionId || (item.result && item.result.submissionId) || null;
      const key = `grade_${submissionId}`;
      const payload = { submissionId, examId: item.examId, studentId: item.studentId, score, grade: gradeText, notes, gradedAt: new Date().toISOString(), reviewed: !!opts && !!opts.reviewed };
      localStorage.setItem(key, JSON.stringify(payload));
      // update index reviewed flag if present
      try{
        const idxRaw = localStorage.getItem(submissionIndexKey);
        if(idxRaw){
          const index = JSON.parse(idxRaw);
          const entry = index.find(i => i.submissionId === submissionId);
          if(entry && payload.reviewed){ entry.reviewed = true; localStorage.setItem(submissionIndexKey, JSON.stringify(index)); }
        }
      }catch(e){}
      const status = document.getElementById('status'); if(status){ status.hidden = false; status.textContent = 'Grade saved.'; setTimeout(()=>status.hidden = true, 2000); }
      // refresh list and detail
      renderSubmissionsList(scanSubmissions());
    }

    function downloadSubmission(item){
      const filename = `${item.examId}_${item.result && item.result.submittedAt ? item.result.submittedAt.replace(/[: ]/g,'_') : 'submission'}.json`;
      const payload = { examId: item.examId, result: item.result, state: item.state, flagged: item.flagged, grade: item.grade };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    }



    // bind admin controls
    function downloadSubmission(item){
      const submissionId = item.submissionId;
      const submission = loadSubmission(submissionId) || item.submission || null;
      const grade = JSON.parse(localStorage.getItem(`grade_${submissionId}`) || 'null');
      const filename = `${item.examId}_${item.studentId || 'unknown'}_${submissionId}.json`;
      const payload = { submissionId, submission, grade };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    }

    // consolidated admin functions (override duplicates if any)
    function renderSubmissionsList(items){
      const listEl = document.getElementById('submissions-list');
      if(!listEl) return;
      const search = (document.getElementById('search-sub') || {value:''}).value.trim().toLowerCase();
      const flaggedOnly = (document.getElementById('filter-flagged') || {checked:false}).checked;
      listEl.innerHTML = '';
      items.filter(item => {
        if(flaggedOnly && !item.flagged) return false;
        if(!search) return true;
        return (item.examId && item.examId.toLowerCase().includes(search)) || (item.studentId && item.studentId.toLowerCase().includes(search)) || (item.submittedAt && item.submittedAt.toLowerCase().includes(search));
      }).forEach(item => {
        const row = document.createElement('div');
        row.className = 'submission-row';

        const meta = document.createElement('div');
        meta.className = 'submission-meta';
        const id = document.createElement('div'); id.textContent = `${item.examId} — ${item.studentId || 'Unknown'}`;
        const submitted = document.createElement('div'); submitted.textContent = item.submittedAt ? new Date(item.submittedAt).toLocaleString() : 'N/A';
        meta.appendChild(id); meta.appendChild(submitted);
        if(item.flagged){ const b = document.createElement('div'); b.className = 'submission-badge'; b.textContent = 'FLAGGED'; meta.appendChild(b); }
        const vCount = item.submission && item.submission.violationsCount ? item.submission.violationsCount : 0;
        if(vCount){ const v = document.createElement('div'); v.textContent = `${vCount} violations`; meta.appendChild(v); }

        const actions = document.createElement('div'); actions.className = 'submission-actions';
        const viewBtn = document.createElement('button'); viewBtn.textContent = 'View';
        viewBtn.addEventListener('click', () => showSubmissionDetail(item));
        const downloadBtn = document.createElement('button'); downloadBtn.textContent = 'Download';
        downloadBtn.addEventListener('click', () => downloadSubmission(item));
        const gradeBtn = document.createElement('button'); gradeBtn.textContent = item.grade ? (item.grade.grade || 'Graded') : 'Grade';
        gradeBtn.addEventListener('click', () => { showSubmissionDetail(item); document.getElementById('score-input')?.focus(); });
        actions.appendChild(viewBtn); actions.appendChild(downloadBtn); actions.appendChild(gradeBtn);

        row.appendChild(meta); row.appendChild(actions);
        listEl.appendChild(row);
      });
    }

    function showSubmissionDetail(item){
      const detail = document.getElementById('submission-detail');
      if(!detail) return;
      const submission = item.submission || loadSubmission(item.submissionId);
      const gradeObj = item.grade || JSON.parse(localStorage.getItem(`grade_${item.submissionId}`) || 'null');
      detail.hidden = false; detail.innerHTML = '';
      const h = document.createElement('h4'); h.textContent = `Submission: ${item.examId} — ${item.studentId || 'Unknown'} — ${item.submissionId}`;
      detail.appendChild(h);

      if(item.flagged) { const f = document.createElement('div'); f.className = 'submission-badge'; f.textContent = 'FLAGGED'; detail.appendChild(f); }

      const answersHeader = document.createElement('h5'); answersHeader.textContent = 'Answers';
      detail.appendChild(answersHeader);
      const pre = document.createElement('pre'); pre.textContent = JSON.stringify(submission && submission.answers ? submission.answers : {}, null, 2);
      detail.appendChild(pre);

      const violationsHeader = document.createElement('h5'); violationsHeader.textContent = 'Violation Log';
      detail.appendChild(violationsHeader);
      const viol = document.createElement('pre'); viol.textContent = submission && submission.violationLog ? JSON.stringify(submission.violationLog, null, 2) : 'No known violations.';
      detail.appendChild(viol);

      const gradeHeader = document.createElement('h5'); gradeHeader.textContent = 'Grade / Review';
      detail.appendChild(gradeHeader);

      const form = document.createElement('div');
      form.innerHTML = `
        <label>Score (0-100) <input id="score-input" type="number" min="0" max="100" value="${gradeObj && gradeObj.score != null ? gradeObj.score : ''}"></label>
        <label>Grade <input id="grade-input" type="text" value="${gradeObj && gradeObj.grade ? gradeObj.grade : ''}"></label>
        <label>Notes <textarea id="notes-input">${gradeObj && gradeObj.notes ? gradeObj.notes : ''}</textarea></label>
        <div style="margin-top:.5rem">
          <button id="save-grade" class="secondary">Save Grade</button>
          <button id="mark-reviewed">Mark Reviewed</button>
          <button id="close-detail" class="secondary">Close</button>
        </div>
      `;
      Array.from(form.querySelectorAll('label')).forEach(l => { l.style.display = 'block'; l.style.margin = '.4rem 0'; });
      Array.from(form.querySelectorAll('input,textarea')).forEach(el => { el.style.width = '100%'; el.style.maxWidth = '480px'; });
      detail.appendChild(form);

      document.getElementById('save-grade').addEventListener('click', () => saveGrade(item));
      document.getElementById('mark-reviewed').addEventListener('click', () => { saveGrade(item, { reviewed: true }); });
      document.getElementById('close-detail').addEventListener('click', () => { detail.hidden = true; document.getElementById('submission-detail').innerHTML = ''; });
    }

    function saveGrade(item, opts){
      const score = Number(document.getElementById('score-input').value || 0);
      const gradeText = document.getElementById('grade-input').value || '';
      const notes = document.getElementById('notes-input').value || '';
      const submissionId = item.submissionId;
      const key = `grade_${submissionId}`;
      const payload = { submissionId, examId: item.examId, studentId: item.studentId, score, grade: gradeText, notes, gradedAt: new Date().toISOString(), reviewed: !!opts && !!opts.reviewed };
      localStorage.setItem(key, JSON.stringify(payload));
      try{ const idxRaw = localStorage.getItem(submissionIndexKey); if(idxRaw){ const index = JSON.parse(idxRaw); const entry = index.find(i => i.submissionId === submissionId); if(entry && payload.reviewed){ entry.reviewed = true; localStorage.setItem(submissionIndexKey, JSON.stringify(index)); } } }catch(e){}
      const status = document.getElementById('status'); if(status){ status.hidden = false; status.textContent = 'Grade saved.'; setTimeout(()=>status.hidden = true, 2000); }
      renderSubmissionsList(scanSubmissions());
    }

    function downloadSubmission(item){
      const submissionId = item.submissionId;
      const submission = loadSubmission(submissionId) || item.submission || null;
      const grade = JSON.parse(localStorage.getItem(`grade_${submissionId}`) || 'null');
      const filename = `${item.examId}_${item.studentId || 'unknown'}_${submissionId}.json`;
      const payload = { submissionId, submission, grade };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    }

    // bind admin controls
    const refreshBtn = document.getElementById('refresh-submissions');
    if(refreshBtn) refreshBtn.addEventListener('click', () => renderSubmissionsList(scanSubmissions()));
    const searchInput = document.getElementById('search-sub');
    if(searchInput) searchInput.addEventListener('input', () => renderSubmissionsList(scanSubmissions()));
    const filterFlagged = document.getElementById('filter-flagged');
    if(filterFlagged) filterFlagged.addEventListener('change', () => renderSubmissionsList(scanSubmissions()));

    // Export submissions: gather index and submissions and download as JSON
    function exportSubmissions(){
      try{
        const idxRaw = localStorage.getItem(submissionIndexKey) || '[]';
        const index = JSON.parse(idxRaw);
        const submissions = {};
        index.forEach(entry => {
          const s = loadSubmission(entry.submissionId);
          if(s) submissions[entry.submissionId] = s;
        });
        const grades = {};
        index.forEach(entry => {
          const g = JSON.parse(localStorage.getItem(`grade_${entry.submissionId}`) || 'null');
          if(g) grades[entry.submissionId] = g;
        });
        const payload = { submissionIndex: index, submissions, grades, exportedAt: new Date().toISOString() };
        // Expose the payload for test harnesses to read when downloads are not available (file:// environments)
        try{ window.__lastExportPayload = payload; }catch(e){}
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = `submissions_export_${new Date().toISOString().replace(/[:.]/g,'_')}.json`; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      }catch(e){ alert('Export failed: '+(e && e.message)); }
    }

    // Import helper: accepts a File (JSON), validates and merges submissions
    function importSubmissionsFromObject(obj){
      // Expected shape: { submissionIndex: Array, submissions: { id: submission }, grades: { id: grade } }
      if(!obj || !Array.isArray(obj.submissionIndex) || typeof obj.submissions !== 'object'){
        throw new Error('Invalid import format');
      }
      const added = []; const skipped = [];
      // merge submissions
      let index = JSON.parse(localStorage.getItem(submissionIndexKey) || '[]');
      const indexMap = new Map(index.map(i => [i.submissionId, i]));
      obj.submissionIndex.forEach(entry => {
        const sid = entry.submissionId;
        const submission = obj.submissions && obj.submissions[sid];
        if(!submission) return; // invalid
        if(localStorage.getItem(submissionKey(sid))){ skipped.push(sid); return; }
        // save submission and add to index if not present
        localStorage.setItem(submissionKey(sid), JSON.stringify(submission));
        if(!indexMap.has(sid)){
          index.push({ submissionId: sid, examId: entry.examId, studentId: entry.studentId, studentName: entry.studentName || null, submittedAt: entry.submittedAt || null, flagged: !!entry.flagged, reviewed: !!entry.reviewed });
          indexMap.set(sid, true);
        }
        // import grade if available and not present
        if(obj.grades && obj.grades[sid] && !localStorage.getItem(`grade_${sid}`)){
          localStorage.setItem(`grade_${sid}`, JSON.stringify(obj.grades[sid]));
        }
        added.push(sid);
      });
      if(added.length) localStorage.setItem(submissionIndexKey, JSON.stringify(index));
      return { added, skipped };
    }

    // When a file is chosen we parse and *preview* the import without mutating localStorage.
    // The preview modal lets the admin confirm or cancel before any writes happen.
    function handleImportFile(file){
      if(!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        try{
          const obj = JSON.parse(String(e.target.result));
          // Validate basic shape
          if(!obj || !Array.isArray(obj.submissionIndex) || typeof obj.submissions !== 'object'){
            alert('Invalid import file: missing required fields.');
            return;
          }
          const preview = buildImportPreview(obj);
          showImportPreviewModal(preview, obj);
        }catch(err){ alert('Import failed: '+(err && err.message)); }
      };
      reader.onerror = () => alert('Failed to read file');
      reader.readAsText(file);
    }

    // Build a preview object without writing to localStorage
    function buildImportPreview(obj){
      const total = Array.isArray(obj.submissionIndex) ? obj.submissionIndex.length : 0;
      const toAdd = [];
      const toSkip = [];
      obj.submissionIndex.forEach(entry => {
        const sid = entry.submissionId;
        const submission = obj.submissions && obj.submissions[sid];
        if(!submission) return; // malformed entry in file
        const exists = !!localStorage.getItem(submissionKey(sid));
        const previewItem = { submissionId: sid, examId: entry.examId || (submission && submission.examId) || 'unknown', studentName: entry.studentName || (submission && submission.studentName) || null, submittedAt: entry.submittedAt || (submission && submission.submittedAt) || null, flagged: !!entry.flagged || !!submission.flagged };
        if(exists) toSkip.push(previewItem); else toAdd.push(previewItem);
      });
      return { total, toAdd, toSkip };
    }

    // Show modal with preview; on confirm call the existing import function to perform the merge
    function showImportPreviewModal(preview, obj){
      const modal = document.getElementById('import-preview-modal');
      const title = document.getElementById('import-modal-title');
      const summaryEl = document.getElementById('import-summary');
      const listEl = document.getElementById('import-list');
      const closeBtn = document.getElementById('import-modal-close');
      const cancelBtn = document.getElementById('import-cancel');
      const confirmBtn = document.getElementById('import-confirm');

      if(!modal || !summaryEl || !listEl) { alert('Import preview failed to open (missing elements).'); return; }

      title.textContent = `Import Preview (${preview.total} submissions)`;
      // We will render dynamic summary that updates as admin toggles checkboxes
      function updateSummary(selectedCount){
        summaryEl.innerHTML = `Total in file: ${preview.total}. <strong>Selected to import: ${selectedCount}</strong>. Skipped (already exist): ${preview.toSkip.length}.`;
      }

      listEl.innerHTML = '';

      // Keep track of which submissionIds are selected for import
      const selectedIds = new Set();
      preview.toAdd.forEach(it => selectedIds.add(it.submissionId)); // default: all new items selected

      // Helper to render an item row with optional checkbox
      function renderNewItem(it){
        const li = document.createElement('li'); li.className = 'import-item import-new';
        const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.className = 'import-select-item'; checkbox.checked = true; checkbox.dataset.sid = it.submissionId; checkbox.id = `import_${it.submissionId}`;
        const label = document.createElement('label'); label.htmlFor = checkbox.id; label.className = 'import-label';
        const left = document.createElement('div'); left.className = 'left'; left.textContent = `${it.studentName || it.studentId || 'Unknown'} — ${it.examId}`;
        const right = document.createElement('div'); right.className = 'right'; right.textContent = `${it.submittedAt || 'N/A'} ${it.flagged ? ' — FLAGGED' : ''}`;
        label.appendChild(left); label.appendChild(right);
        li.appendChild(checkbox); li.appendChild(label);
        return li;
      }

      function renderSkippedItem(it){
        const li = document.createElement('li'); li.className = 'import-item import-skip';
        const left = document.createElement('div'); left.className = 'left'; left.textContent = `${it.studentName || it.studentId || 'Unknown'} — ${it.examId}`;
        const right = document.createElement('div'); right.className = 'right'; right.textContent = `${it.submittedAt || 'N/A'} — ALREADY EXISTS${it.flagged ? ' — FLAGGED' : ''}`;
        li.appendChild(left); li.appendChild(right);
        return li;
      }

      // Render selectable new items
      if(preview.toAdd.length === 0 && preview.toSkip.length === 0){
        const li = document.createElement('li'); li.textContent = 'No valid submissions found in file.'; listEl.appendChild(li);
      } else {
        if(preview.toAdd.length){
          const header = document.createElement('li'); header.className = 'import-section-header'; header.textContent = `New (${preview.toAdd.length}) — select which to import:`; listEl.appendChild(header);

          // Render each new selectable item (explicit Select all / Select none buttons are in the modal header)
          preview.toAdd.forEach(it => {
            const li = renderNewItem(it);
            listEl.appendChild(li);
          });
        }

        if(preview.toSkip.length){
          const header2 = document.createElement('li'); header2.className = 'import-section-header'; header2.textContent = `Already exist (${preview.toSkip.length}) — will be skipped:`; listEl.appendChild(header2);
          preview.toSkip.forEach(it => { listEl.appendChild(renderSkippedItem(it)); });
        }
      }

      // show modal
      modal.hidden = false; modal.setAttribute('aria-hidden','false');

      // Wire modal-level Select all / Select none buttons
      const selectAllBtn = document.getElementById('import-select-all-btn');
      const selectNoneBtn = document.getElementById('import-select-none-btn');

      // Disable buttons if there are no selectable (new) items
      if(selectAllBtn) selectAllBtn.disabled = preview.toAdd.length === 0;
      if(selectNoneBtn) selectNoneBtn.disabled = preview.toAdd.length === 0;

      // Initial summary
      updateSummary(selectedIds.size);
      confirmBtn.disabled = selectedIds.size === 0;

      function cleanup(){
        modal.hidden = true; modal.setAttribute('aria-hidden','true'); listEl.innerHTML = '';
        // detach button handlers to avoid leaks
        if(selectAllBtn) selectAllBtn.onclick = null;
        if(selectNoneBtn) selectNoneBtn.onclick = null;
      }

      closeBtn.onclick = () => cleanup();
      cancelBtn.onclick = () => cleanup();

      // Handle individual checkbox changes (only for selectable items)
      listEl.addEventListener('change', (e) => {
        const target = e.target;
        if(target && target.classList && target.classList.contains('import-select-item')){
          const sid = target.dataset.sid;
          if(target.checked) selectedIds.add(sid); else selectedIds.delete(sid);
          updateSummary(selectedIds.size);
          confirmBtn.disabled = selectedIds.size === 0;
        }
      });

      // Select all new submissions
      if(selectAllBtn){
        selectAllBtn.onclick = () => {
          const selectable = listEl.querySelectorAll('.import-select-item');
          selectable.forEach(i => { i.checked = true; selectedIds.add(i.dataset.sid); });
          updateSummary(selectedIds.size);
          confirmBtn.disabled = selectedIds.size === 0;
        };
      }

      // Select none (deselect all new submissions)
      if(selectNoneBtn){
        selectNoneBtn.onclick = () => {
          const selectable = listEl.querySelectorAll('.import-select-item');
          selectable.forEach(i => { i.checked = false; selectedIds.delete(i.dataset.sid); });
          updateSummary(selectedIds.size);
          confirmBtn.disabled = selectedIds.size === 0;
        };
      }

      confirmBtn.onclick = () => {
        try{
          if(selectedIds.size === 0){ alert('No submissions selected for import.'); return; }
          // Build filtered object containing only selected submission entries
          const filteredIndex = (obj.submissionIndex || []).filter(ent => selectedIds.has(ent.submissionId));
          const filteredSubs = {};
          const filteredGrades = {};
          filteredIndex.forEach(ent => {
            const sid = ent.submissionId;
            if(obj.submissions && obj.submissions[sid]) filteredSubs[sid] = obj.submissions[sid];
            if(obj.grades && obj.grades[sid]) filteredGrades[sid] = obj.grades[sid];
          });
          const filteredObj = { submissionIndex: filteredIndex, submissions: filteredSubs, grades: filteredGrades };
          const res = importSubmissionsFromObject(filteredObj);
          cleanup();
          alert(`Import complete. Added: ${res.added.length}. Skipped: ${res.skipped.length}.`);
          renderSubmissionsList(scanSubmissions());
        }catch(err){ alert('Import failed: '+(err && err.message)); }
      };
    }

    const exportBtn = document.getElementById('export-submissions');
    if(exportBtn) exportBtn.addEventListener('click', exportSubmissions);
    const importBtn = document.getElementById('import-submissions');
    const importFileInput = document.getElementById('import-file');
    if(importBtn && importFileInput){
      importBtn.addEventListener('click', () => importFileInput.click());
      importFileInput.addEventListener('change', (e) => { const file = e.target.files && e.target.files[0]; if(file) handleImportFile(file); importFileInput.value = ''; });
    }

    // --- Exam Builder (Admin-side) ---
    // Data model (localStorage):
    // - exam_index : Array of { examId, name, level, createdAt, active }
    // - exam_<examId> : full exam object {
    //     examId, name, level, durationMinutes, questions: [ { id, type: 'mc'|'short', text, options?, timeLimit? } ], createdAt, updatedAt, active
    //   }
    // Phase 2 note: The student runner (phase 2) will read `exam_index` to find the active exam and then load `exam_<examId>` to present questions to students.

    const examIndexKey = 'exam_index';
    function examKey(id){ return `exam_${id}`; }
    function generateExamId(){ return `exam_${Date.now()}_${Math.random().toString(36).slice(2,8)}`; }

    function saveExam(exam){
      // persist exam object and keep lightweight index in sync
      const now = new Date().toISOString();
      if(!exam.examId){ exam.examId = generateExamId(); exam.createdAt = now; }
      exam.updatedAt = now;
      localStorage.setItem(examKey(exam.examId), JSON.stringify(exam));

      let index = JSON.parse(localStorage.getItem(examIndexKey) || '[]');
      const existing = index.find(i => i.examId === exam.examId);
      if(existing){ existing.name = exam.name; existing.level = exam.level; existing.updatedAt = now; existing.active = !!exam.active; }
      else { index.push({ examId: exam.examId, name: exam.name, level: exam.level, createdAt: exam.createdAt, active: !!exam.active }); }
      localStorage.setItem(examIndexKey, JSON.stringify(index));
      return exam.examId;
    }

    function loadExam(examId){
      try{ return JSON.parse(localStorage.getItem(examKey(examId)) || 'null'); }catch(e){ return null; }
    }

    function deleteExam(examId){
      if(!confirm('Delete this exam? This cannot be undone.')) return false;
      localStorage.removeItem(examKey(examId));
      let index = JSON.parse(localStorage.getItem(examIndexKey) || '[]');
      index = index.filter(i => i.examId !== examId);
      localStorage.setItem(examIndexKey, JSON.stringify(index));
      return true;
    }

    function setActiveExam(examId){
      let index = JSON.parse(localStorage.getItem(examIndexKey) || '[]');
      index = index.map(i => ({ ...i, active: i.examId === examId }));
      localStorage.setItem(examIndexKey, JSON.stringify(index));
    }

    // Render exams list in admin
    function renderExamsList(){
      const listEl = document.getElementById('exams-list');
      if(!listEl) return;
      const index = JSON.parse(localStorage.getItem(examIndexKey) || '[]');
      listEl.innerHTML = '';
      if(index.length === 0){ listEl.textContent = 'No exams yet. Click "Create Exam" to add one.'; return; }
      index.forEach(entry => {
        const div = document.createElement('div'); div.className = 'exam-item';
        const left = document.createElement('div'); left.className = 'left'; left.innerHTML = `<strong>${entry.name}</strong> <span class="muted">(${entry.level})</span>`;
        const right = document.createElement('div'); right.className = 'right';
        const previewBtn = document.createElement('button'); previewBtn.className = 'secondary'; previewBtn.textContent = 'Preview';
        const editBtn = document.createElement('button'); editBtn.className = 'secondary'; editBtn.textContent = 'Edit';
        const delBtn = document.createElement('button'); delBtn.className = 'secondary'; delBtn.textContent = 'Delete';
        const activeBtn = document.createElement('button'); activeBtn.className = entry.active ? 'primary' : 'secondary'; activeBtn.textContent = entry.active ? 'Active' : 'Mark active';
        right.appendChild(previewBtn); right.appendChild(editBtn); right.appendChild(delBtn); right.appendChild(activeBtn);
        div.appendChild(left); div.appendChild(right);
        listEl.appendChild(div);

        previewBtn.onclick = () => { const ex = loadExam(entry.examId); showExamPreviewModal(ex); };
        editBtn.onclick = () => { const ex = loadExam(entry.examId); showExamModal(ex); };
        delBtn.onclick = () => { if(deleteExam(entry.examId)){ renderExamsList(); } };
        activeBtn.onclick = () => { setActiveExam(entry.examId); renderExamsList(); };
      });
    }

    // Modal helpers: create/edit exam
    function showExamModal(existing){
      const modal = document.getElementById('exam-modal');
      const title = document.getElementById('exam-modal-title');
      const nameEl = document.getElementById('exam-name');
      const levelEl = document.getElementById('exam-level');
      const durationEl = document.getElementById('exam-duration');
      const qType = document.getElementById('q-type');
      const qText = document.getElementById('q-text');
      const qOptionsContainer = document.getElementById('q-options-container');
      const qOptionsList = document.getElementById('q-options-list');
      const addOptionBtn = document.getElementById('add-q-option');
      const addQuestionBtn = document.getElementById('add-question');
      const qTime = document.getElementById('q-time');
      const questionsListEl = document.getElementById('exam-questions-list');
      const saveBtn = document.getElementById('exam-save');
      const cancelBtn = document.getElementById('exam-cancel');
      const closeBtn = document.getElementById('exam-modal-close');

      let draft = existing ? JSON.parse(JSON.stringify(existing)) : { examId: null, name: '', level: 'A1', durationMinutes: 30, questions: [], createdAt: null, updatedAt: null };
      let editingQuestionId = null;

      function renderQuestions(){
        questionsListEl.innerHTML = '';
        if(!draft.questions || draft.questions.length === 0){ const li = document.createElement('li'); li.textContent = 'No questions yet.'; questionsListEl.appendChild(li); return; }
        draft.questions.forEach(q => {
          const li = document.createElement('li'); li.className = 'import-item';
          const left = document.createElement('div'); left.className = 'left'; left.textContent = `${q.type.toUpperCase()} — ${q.text}`;
          const right = document.createElement('div'); right.className = 'right';
          const editq = document.createElement('button'); editq.className = 'secondary'; editq.textContent = 'Edit';
          const delq = document.createElement('button'); delq.className = 'secondary'; delq.textContent = 'Remove';
          right.appendChild(editq); right.appendChild(delq);
          li.appendChild(left); li.appendChild(right);
          questionsListEl.appendChild(li);
          editq.onclick = () => { // load into editor
            editingQuestionId = q.id;
            qType.value = q.type;
            qText.value = q.text;
            qTime.value = q.timeLimit || '';
            // populate options if MC
            qOptionsList.innerHTML = '';
            if(q.type === 'mc'){
              q.options.forEach(opt => addOptionInput(opt));
              qOptionsContainer.hidden = false;
            } else { qOptionsContainer.hidden = true; }
          };
          delq.onclick = () => { draft.questions = draft.questions.filter(xx => xx.id !== q.id); renderQuestions(); };
        });
      }

      function addOptionInput(value){
        const div = document.createElement('div'); div.style.display = 'flex'; div.style.gap = '.4rem'; div.style.marginBottom = '.25rem';
        const inp = document.createElement('input'); inp.type = 'text'; inp.value = value || '';
        const rem = document.createElement('button'); rem.type = 'button'; rem.className = 'secondary'; rem.textContent = 'Remove';
        rem.onclick = () => div.remove();
        div.appendChild(inp); div.appendChild(rem); qOptionsList.appendChild(div);
      }

      // Setup initial editor visibility
      qType.onchange = () => { qOptionsContainer.hidden = qType.value !== 'mc'; if(qType.value !== 'mc') qOptionsList.innerHTML = ''; };
      addOptionBtn.onclick = () => addOptionInput('');

      addQuestionBtn.onclick = () => {
        const type = qType.value; const text = qText.value && qText.value.trim(); const timeLimit = qTime.value ? Number(qTime.value) : undefined;
        if(!text){ alert('Question text required'); return; }
        let options = [];
        if(type === 'mc'){
          const optInputs = qOptionsList.querySelectorAll('input');
          options = Array.from(optInputs).map(i => i.value).filter(v => v && v.trim());
          if(options.length < 2){ alert('Multiple choice requires at least 2 options'); return; }
        }
        if(editingQuestionId){ // replace
          const idx = draft.questions.findIndex(q => q.id === editingQuestionId);
          if(idx >= 0){ draft.questions[idx] = { id: editingQuestionId, type, text, options, timeLimit }; }
          editingQuestionId = null;
        } else {
          draft.questions.push({ id: 'q_' + Math.random().toString(36).slice(2,8), type, text, options, timeLimit });
        }
        // clear editor
        qText.value = ''; qOptionsList.innerHTML = ''; qOptionsContainer.hidden = true; qTime.value = '';
        renderQuestions();
      };

      // populate form
      title.textContent = existing ? 'Edit Exam' : 'Create Exam';
      nameEl.value = draft.name || '';
      levelEl.value = draft.level || 'A1';
      durationEl.value = draft.durationMinutes || 30;
      renderQuestions();

      // show modal
      modal.hidden = false; modal.setAttribute('aria-hidden','false');

      function cleanup(){ modal.hidden = true; modal.setAttribute('aria-hidden','true'); questionsListEl.innerHTML = ''; qOptionsList.innerHTML = ''; editingQuestionId = null; }

      closeBtn.onclick = () => cleanup();
      cancelBtn.onclick = () => cleanup();

      saveBtn.onclick = () => {
        const name = nameEl.value && nameEl.value.trim();
        if(!name){ alert('Exam name is required'); return; }
        draft.name = name; draft.level = levelEl.value; draft.durationMinutes = Number(durationEl.value) || 0;
        const id = saveExam(draft);
        // Expose last saved id for test harnesses and emit event for UI hooks
        try{ window.__lastSavedExamId = id; window.__lastSavedExamName = draft.name; }catch(e){}
        try{ document.dispatchEvent(new CustomEvent('exam-saved', { detail: { examId: id } })); }catch(e){}
        cleanup(); renderExamsList();
        // Non-blocking save notification (avoid alert dialogs which block automated tests)
        try{
          const st = document.getElementById('status'); if(st){ st.hidden = false; st.textContent = 'Saved exam: '+id; setTimeout(()=>{ st.hidden = true; }, 3000); } else { console.log('Saved exam: '+id); }
        }catch(e){ console.log('Saved exam: '+id); }
      };
    }

    // Read-only preview
    function showExamPreviewModal(exam){
      const modal = document.getElementById('exam-preview-modal');
      const title = document.getElementById('exam-preview-title');
      const body = document.getElementById('exam-preview-body');
      const ok = document.getElementById('exam-preview-ok');
      const closeBtn = document.getElementById('exam-preview-close');
      if(!exam){ alert('Exam not found'); return; }
      title.textContent = `Preview: ${exam.name} (${exam.level})`;
      const html = [];
      html.push(`<div><strong>Duration:</strong> ${exam.durationMinutes} minutes</div>`);
      if(exam.questions && exam.questions.length){
        html.push('<ol>');
        exam.questions.forEach(q => {
          html.push(`<li><strong>${q.type.toUpperCase()}</strong>: ${q.text}${q.options && q.options.length ? ' <em>['+q.options.join(', ')+']</em>' : ''}</li>`);
        });
        html.push('</ol>');
      } else { html.push('<div>No questions</div>'); }
      body.innerHTML = html.join('');
      modal.hidden = false; modal.setAttribute('aria-hidden','false');
      function cleanup(){ modal.hidden = true; modal.setAttribute('aria-hidden','true'); body.innerHTML = ''; }
      ok.onclick = () => cleanup(); closeBtn.onclick = () => cleanup();
    }

    // Wire the Create Exam top button
    const createExamBtn = document.getElementById('create-exam');
    if(createExamBtn) createExamBtn.addEventListener('click', () => showExamModal(null));

    // initial render if on admin page
    if(document.getElementById('submissions-list')){
      renderExamsList();
      renderSubmissionsList(scanSubmissions());
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
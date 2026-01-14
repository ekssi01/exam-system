const path = require('path');
const url = require('url');

const adminPath = path.resolve(__dirname, '..', 'admin.html');
const adminUrl = url.pathToFileURL(adminPath).href;

function generateExamName(prefix = 'Exam'){
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2,6)}`;
}

// Utility: clear exams from localStorage
async function clearExams(page){
  await page.evaluate(() => {
    try{
      // clear any test-visible globals set by the app
      try{ delete window.__lastSavedExamId; delete window.__lastSavedExamName; delete window.__lastExportPayload; }catch(e){}
      const keys = Object.keys(localStorage).filter(k => k.indexOf('exam_') === 0 || k === 'exam_index');
      keys.forEach(k => localStorage.removeItem(k));
    }catch(e){ }
  });
}

// Utility: read exam_index
async function readExamIndex(page){
  return await page.evaluate(() => JSON.parse(localStorage.getItem('exam_index') || '[]'));
}

module.exports = { adminUrl, generateExamName, clearExams, readExamIndex };

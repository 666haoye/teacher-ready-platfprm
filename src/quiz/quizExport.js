// 试卷渲染与 100% 离线单文件 HTML 导出器
// - 工作台右侧预览与导出的离线 HTML 共用同一套结构化渲染逻辑，保证所见即所得
// - 导出的离线 HTML 内置「学生版 / 教师版」一键切换与「打印 / 存为 PDF」按钮，零外部依赖

const SECTION_ORDER = ['single', 'multiple', 'fill', 'experiment', 'calculation'];
const SECTION_LABELS = {
  single: '单选题',
  multiple: '多选题',
  fill: '填空题',
  experiment: '实验题',
  calculation: '计算题',
};
const CN_NUMERALS = ['一', '二', '三', '四', '五', '六'];

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function formatParagraphs(text) {
  return escapeHtml(text)
    .replace(/\*\*([^*\r\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\r?\n/g, '<br>');
}

function groupQuestions(questions = []) {
  const buckets = new Map();
  for (const type of SECTION_ORDER) buckets.set(type, []);
  for (const q of questions) {
    const key = buckets.has(q.type) ? q.type : 'single';
    buckets.get(key).push(q);
  }
  const sections = [];
  for (const type of SECTION_ORDER) {
    const list = buckets.get(type);
    if (list.length > 0) {
      const subtotal = list.reduce((sum, item) => sum + (Number(item.score) || 0), 0);
      sections.push({
        type,
        title: SECTION_LABELS[type] || '试题',
        subtotal,
        questions: list,
      });
    }
  }
  return sections;
}

/**
 * 渲染 A4 试卷主体 HTML（同时用于工作台预览与离线导出）。
 * 通过外层容器的 data-edition="student" | "teacher" 切换显示学生作答区或教师解析。
 */
export function renderQuizPaperHtml(quiz) {
  const sections = groupQuestions(quiz?.questions || []);
  let seq = 0;

  const sectionsHtml = sections.map((sec, sIdx) => {
    const num = CN_NUMERALS[sIdx] || String(sIdx + 1);
    const itemsHtml = sec.questions.map((q) => {
      seq += 1;
      const optionsHtml = Array.isArray(q.options) && q.options.length > 0
        ? `<ul class="qp-options">${q.options.map((opt) => `<li>${formatParagraphs(opt)}</li>`).join('')}</ul>`
        : '';

      let studentSpaceHtml = '';
      if (q.type === 'calculation') {
        studentSpaceHtml = '<div class="qp-answer-box qp-answer-box-lg" aria-label="学生作答区">解：</div>';
      } else if (q.type === 'experiment') {
        studentSpaceHtml = '<div class="qp-answer-box qp-answer-box-md" aria-label="学生作答区">答：</div>';
      }

      const tagsHtml = Array.isArray(q.knowledgePoints) && q.knowledgePoints.length > 0
        ? `<div class="qp-tags">${q.knowledgePoints.map((kp) => `<span class="qp-tag">${escapeHtml(kp)}</span>`).join('')}</div>`
        : '';

      const mistakesHtml = q.commonMistakes
        ? `<div class="qp-mistake"><strong>易错提醒：</strong>${formatParagraphs(q.commonMistakes)}</div>`
        : '';

      return `
        <article class="qp-question" data-type="${escapeHtml(q.type)}">
          <div class="qp-stem">
            <span class="qp-qnum">${seq}.</span>
            <span class="qp-score">（${Number(q.score) || 0} 分）</span>
            <span class="qp-stem-text">${formatParagraphs(q.stem)}</span>
          </div>
          ${optionsHtml}
          ${studentSpaceHtml}
          <div class="qp-teacher-panel">
            <div class="qp-answer-line"><strong>【标准答案】</strong><span>${formatParagraphs(q.answer)}</span></div>
            <div class="qp-analysis"><strong>【分步解析】</strong><div>${formatParagraphs(q.analysis)}</div></div>
            ${mistakesHtml}
            ${tagsHtml}
          </div>
        </article>`;
    }).join('');

    return `
      <section class="qp-section">
        <h3 class="qp-section-title">${num}、${escapeHtml(sec.title)}<span>（共 ${sec.questions.length} 题，共 ${sec.subtotal} 分）</span></h3>
        ${itemsHtml}
      </section>`;
  }).join('');

  return `
    <div class="qp-sheet">
      <header class="qp-header">
        <h1 class="qp-title">${escapeHtml(quiz.title || '高中物理随堂检测卷')}</h1>
        <p class="qp-subtitle">${escapeHtml(quiz.subtitle || '')}</p>
        <div class="qp-meta">
          <span>难度：<strong>${escapeHtml(quiz.difficultyLabel || '同步提高')}</strong></span>
          <span>题量：<strong>${(quiz.questions || []).length} 题</strong></span>
          <span>满分：<strong>${Number(quiz.totalScore) || 0} 分</strong></span>
          <span>建议用时：<strong>${Number(quiz.suggestedMinutes) || 20} 分钟</strong></span>
        </div>
        <div class="qp-student-info">
          <span>班级：________________</span>
          <span>姓名：________________</span>
          <span>得分：__________</span>
        </div>
      </header>
      <div class="qp-body">${sectionsHtml}</div>
      <footer class="qp-footer">
        <span>由「物理沙盒 · AI 出题工作台」生成</span>
        <span>${quiz.mode === 'variant' ? '举一反三变式题' : '知识点定向命题'}</span>
      </footer>
    </div>`;
}

const OFFLINE_PAPER_CSS = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 24px 16px 48px;
    background: #eef2f5;
    color: #16212c;
    font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, -apple-system, sans-serif;
    line-height: 1.75;
  }
  .qp-toolbar {
    position: sticky;
    top: 12px;
    z-index: 20;
    max-width: 820px;
    margin: 0 auto 18px;
    padding: 10px 16px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    background: rgba(255, 255, 255, 0.96);
    border: 1px solid #d7e2e0;
    border-radius: 12px;
    box-shadow: 0 8px 24px rgba(15, 35, 34, 0.08);
  }
  .qp-toolbar-group { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .qp-btn {
    border: 1px solid #cfe0dd;
    background: #fff;
    color: #1b3836;
    border-radius: 8px;
    padding: 7px 13px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }
  .qp-btn.is-active { background: #0f766e; border-color: #0f766e; color: #fff; }
  .qp-btn-print { background: #145b56; border-color: #145b56; color: #fff; }
  .qp-paper-root { max-width: 820px; margin: 0 auto; }
  .qp-sheet {
    background: #fff;
    border: 1px solid #dce5e3;
    border-radius: 10px;
    padding: 36px 44px;
    box-shadow: 0 12px 32px rgba(15, 35, 34, 0.07);
  }
  .qp-header { text-align: center; border-bottom: 2px solid #1e293b; padding-bottom: 16px; margin-bottom: 22px; }
  .qp-title { margin: 0 0 6px; font-size: 22px; font-weight: 700; color: #0f172a; }
  .qp-subtitle { margin: 0 0 12px; font-size: 13px; color: #526374; }
  .qp-meta { display: flex; justify-content: center; flex-wrap: wrap; gap: 16px; font-size: 13px; color: #334155; margin-bottom: 12px; }
  .qp-student-info { display: flex; justify-content: center; flex-wrap: wrap; gap: 24px; font-size: 13.5px; color: #1e293b; padding-top: 6px; }
  .qp-section { margin-bottom: 24px; }
  .qp-section-title { margin: 0 0 12px; font-size: 16px; font-weight: 700; color: #0f172a; border-left: 4px solid #0f766e; padding-left: 10px; }
  .qp-section-title span { font-size: 13px; font-weight: 500; color: #64748b; }
  .qp-question { margin-bottom: 18px; page-break-inside: avoid; break-inside: avoid; }
  .qp-stem { font-size: 14.5px; color: #0f172a; }
  .qp-qnum { font-weight: 700; margin-right: 4px; }
  .qp-score { color: #64748b; font-size: 13px; margin-right: 4px; }
  .qp-options { list-style: none; margin: 8px 0 4px 20px; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 20px; font-size: 14px; }
  .qp-answer-box { margin: 10px 0 6px 20px; border: 1px dashed #cbd5e1; border-radius: 6px; padding: 10px 14px; color: #64748b; font-size: 13.5px; }
  .qp-answer-box-md { min-height: 78px; }
  .qp-answer-box-lg { min-height: 150px; }
  .qp-teacher-panel {
    margin: 10px 0 4px 20px;
    padding: 12px 15px;
    background: #f4faf8;
    border-left: 3px solid #0f766e;
    border-radius: 6px;
    font-size: 13.5px;
    color: #1e3332;
  }
  .qp-answer-line { margin-bottom: 6px; color: #0f5f58; }
  .qp-analysis { margin-bottom: 6px; }
  .qp-mistake { margin-bottom: 6px; color: #9a3412; }
  .qp-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .qp-tag { display: inline-block; padding: 2px 8px; border-radius: 99px; background: #e2f2ef; color: #0f5f58; font-size: 12px; }
  .qp-footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 12px; color: #94a3b8; }
  [data-edition="student"] .qp-teacher-panel { display: none; }
  [data-edition="teacher"] .qp-answer-box { display: none; }
  [data-edition="teacher"] .qp-student-info { display: none; }
  @media (max-width: 640px) {
    .qp-sheet { padding: 22px 18px; }
    .qp-options { grid-template-columns: 1fr; }
  }
  @media print {
    @page { size: A4; margin: 14mm 16mm; }
    body { background: #fff; padding: 0; }
    .qp-toolbar { display: none !important; }
    .qp-sheet { border: 0; box-shadow: none; padding: 0; border-radius: 0; }
    .qp-teacher-panel { background: #f8fafc; }
  }
`;

/**
 * 构建 100% 离线可打开、可切换学生版/教师版、可打印存 PDF 的单文件 HTML 字符串。
 */
export function buildOfflineQuizHtml(quiz, initialEdition = 'student') {
  const safeEdition = initialEdition === 'teacher' ? 'teacher' : 'student';
  const title = escapeHtml(quiz?.title || '高中物理试题卷');
  const paperHtml = renderQuizPaperHtml(quiz);

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>${OFFLINE_PAPER_CSS}</style>
</head>
<body>
  <div class="qp-toolbar">
    <div class="qp-toolbar-group" role="group" aria-label="试卷版本切换">
      <button type="button" class="qp-btn${safeEdition === 'student' ? ' is-active' : ''}" data-set-edition="student">学生版（无答案）</button>
      <button type="button" class="qp-btn${safeEdition === 'teacher' ? ' is-active' : ''}" data-set-edition="teacher">教师版（含答案解析）</button>
    </div>
    <div class="qp-toolbar-group">
      <button type="button" class="qp-btn qp-btn-print" id="qp-print-btn">打印 / 存为 PDF</button>
    </div>
  </div>
  <main class="qp-paper-root" id="qp-root" data-edition="${safeEdition}">
    ${paperHtml}
  </main>
  <script>
    (function () {
      var root = document.getElementById('qp-root');
      var buttons = document.querySelectorAll('[data-set-edition]');
      buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var ed = btn.getAttribute('data-set-edition');
          root.setAttribute('data-edition', ed);
          buttons.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        });
      });
      var printBtn = document.getElementById('qp-print-btn');
      if (printBtn) printBtn.addEventListener('click', function () { window.print(); });
    })();
  </script>
</body>
</html>`;
}

/**
 * 触发浏览器下载离线 HTML 试卷。
 */
export function downloadQuizHtml(quiz, edition = 'student') {
  const html = buildOfflineQuizHtml(quiz, edition);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const rawName = (quiz?.title || '高中物理试卷').replace(/[\\/:*?"<>|]/g, '_').slice(0, 48);
  const suffix = edition === 'teacher' ? '教师版' : '学生版';
  const filename = `${rawName}-${suffix}.html`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

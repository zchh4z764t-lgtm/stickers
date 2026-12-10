/* ==================== Utility ==================== */

const fetchJSON = async (url, options = {}) => {
  const defaults = {
    headers: { 'Content-Type': 'application/json' },
  };
  if (options.body && typeof options.body === 'object') {
    options.body = JSON.stringify(options.body);
  }
  const res = await fetch(url, { ...defaults, ...options });
  if (!res.ok) throw new Error(`请求失败: ${res.status}`);
  return res.json();
};

const showMessage = (text, type = 'info') => {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = text;
  container.appendChild(toast);
  setTimeout(() => { toast.remove(); }, 3000);
};

const formatDate = (dateStr) => {
  const d = new Date(dateStr);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${m}月${day}日 ${h}:${min}`;
};

/* ==================== KaTeX ==================== */

const renderMath = () => {
  if (typeof renderMathInElement !== 'function') return;
  renderMathInElement(document.body, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\[', right: '\\]', display: true },
      { left: '\\(', right: '\\)', display: false },
    ],
    throwOnError: false,
  });
};

/* ==================== Practice Mode ==================== */

let practiceState = {
  questions: [],
  current: 0,
  answers: [],
  startTime: null,
};

const loadQuestions = async () => {
  const subjectEl = document.getElementById('filter-subject');
  const topicEl = document.getElementById('filter-topic');
  const typeEl = document.getElementById('filter-type');
  const countEl = document.getElementById('filter-count');
  if (!subjectEl) return;

  const params = new URLSearchParams();
  if (topicEl && topicEl.value) params.set('topic_id', topicEl.value);
  if (typeEl && typeEl.value) params.set('type', typeEl.value);
  if (countEl && countEl.value) params.set('count', countEl.value);
  if (subjectEl.value) params.set('subject_code', subjectEl.value);

  try {
    const data = await fetchJSON(`/api/questions?${params}`);
    if (!data.questions || data.questions.length === 0) {
      showMessage('没有找到符合条件的题目', 'error');
      return;
    }
    practiceState.questions = data.questions;
    practiceState.current = 0;
    practiceState.answers = [];
    practiceState.startTime = Date.now();
    document.getElementById('practice-area').style.display = 'block';
    document.getElementById('practice-result-area').style.display = 'none';
    displayQuestion(0);
  } catch (e) {
    showMessage('加载题目失败: ' + e.message, 'error');
  }
};

const displayQuestion = (index) => {
  const q = practiceState.questions[index];
  if (!q) return;

  const area = document.getElementById('practice-area');
  const total = practiceState.questions.length;

  const typeMap = { choice: '选择题', fill: '填空题', calculation: '计算题' };

  let optionsHTML = '';
  if (q.type === 'choice' && q.options) {
    const opts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
    for (const [key, val] of Object.entries(opts)) {
      optionsHTML += `
        <div class="option-card" data-value="${key}" onclick="selectOption(this, '${key}')">
          <span class="option-label">${key}</span>
          <span class="option-text">${val}</span>
        </div>`;
    }
  } else if (q.type === 'fill') {
    optionsHTML = `<input type="text" id="fill-answer" placeholder="请输入答案" style="width:100%;margin-top:8px;">`;
  } else {
    optionsHTML = `
      <textarea id="calc-answer" placeholder="请写出解题过程（可选）" style="margin-top:8px;"></textarea>
      <div style="margin-top:8px;">
        <button class="btn btn-secondary btn-sm" onclick="toggleSolution()">查看解析</button>
      </div>
      <div id="solution-area" class="solution-box" style="display:none;">
        <div class="solution-title">参考解答</div>
        <div>${q.solution || '暂无解析'}</div>
      </div>`;
  }

  area.innerHTML = `
    <div class="practice-progress">
      <span class="current-num">第 ${index + 1} 题</span>
      <span class="text-muted text-sm">/ 共 ${total} 题</span>
      <div class="progress-bar" style="flex:1;margin-left:12px;">
        <div class="fill" style="width:${((index + 1) / total) * 100}%"></div>
      </div>
    </div>
    <div class="question-card">
      <div class="q-header">
        <span class="q-number">题目 ${index + 1}</span>
        <span class="q-type">${typeMap[q.type] || q.type}</span>
      </div>
      <div class="q-content">${q.content}</div>
      <div id="options-area">${optionsHTML}</div>
      <div id="result-area"></div>
      <div style="margin-top:16px;display:flex;gap:8px;">
        ${q.type !== 'calculation' ? '<button class="btn btn-primary" id="btn-submit" onclick="submitAnswer()">提交答案</button>' : ''}
        <button class="btn btn-secondary" id="btn-next" onclick="nextQuestion()" style="display:none;">下一题</button>
      </div>
    </div>`;

  renderMath();
};

let selectedOption = null;

const selectOption = (el, value) => {
  if (document.getElementById('btn-submit')?.disabled) return;
  document.querySelectorAll('#options-area .option-card').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  selectedOption = value;
};

const toggleSolution = () => {
  const area = document.getElementById('solution-area');
  if (area) {
    area.style.display = area.style.display === 'none' ? 'block' : 'none';
    renderMath();
  }
};

const submitAnswer = async () => {
  const q = practiceState.questions[practiceState.current];
  let userAnswer = '';

  if (q.type === 'choice') {
    if (!selectedOption) { showMessage('请选择一个选项', 'error'); return; }
    userAnswer = selectedOption;
  } else if (q.type === 'fill') {
    userAnswer = document.getElementById('fill-answer')?.value?.trim() || '';
    if (!userAnswer) { showMessage('请输入答案', 'error'); return; }
  }

  const timeSpent = Math.round((Date.now() - practiceState.startTime) / 1000);

  try {
    const result = await fetchJSON('/api/submit-answer', {
      method: 'POST',
      body: { question_id: q.id, answer: userAnswer, time_spent: timeSpent },
    });

    practiceState.answers.push(result);
    practiceState.startTime = Date.now();

    const resultArea = document.getElementById('result-area');
    if (result.is_correct) {
      resultArea.innerHTML = `<div class="result-correct">&#10004; 回答正确！</div>`;
    } else {
      resultArea.innerHTML = `
        <div class="result-wrong">&#10008; 回答错误，正确答案是: ${result.correct_answer}</div>`;
    }

    if (result.solution) {
      resultArea.innerHTML += `
        <div class="solution-box">
          <div class="solution-title">解析</div>
          <div>${result.solution}</div>
        </div>`;
    }

    if (q.type === 'choice') {
      document.querySelectorAll('#options-area .option-card').forEach(c => {
        const v = c.dataset.value;
        if (v === result.correct_answer) c.classList.add('correct');
        else if (v === userAnswer && !result.is_correct) c.classList.add('wrong');
      });
    }

    const submitBtn = document.getElementById('btn-submit');
    if (submitBtn) submitBtn.disabled = true;
    document.getElementById('btn-next').style.display = 'inline-flex';
    selectedOption = null;
    renderMath();

  } catch (e) {
    showMessage('提交失败: ' + e.message, 'error');
  }
};

const nextQuestion = () => {
  practiceState.current++;
  if (practiceState.current >= practiceState.questions.length) {
    showPracticeResults();
  } else {
    displayQuestion(practiceState.current);
  }
};

const showPracticeResults = () => {
  document.getElementById('practice-area').style.display = 'none';
  const resultArea = document.getElementById('practice-result-area');
  resultArea.style.display = 'block';

  const total = practiceState.answers.length;
  const correct = practiceState.answers.filter(a => a.is_correct).length;
  const rate = total > 0 ? Math.round((correct / total) * 100) : 0;

  resultArea.innerHTML = `
    <div class="card text-center" style="padding:40px;">
      <h2 style="margin-bottom:20px;">练习完成！</h2>
      <div class="progress-circle" style="--p:${rate};margin:0 auto 20px;">
        <span>${rate}%</span>
      </div>
      <p style="font-size:1.1em;margin-bottom:8px;">
        共 ${total} 题，答对 <strong style="color:var(--success)">${correct}</strong> 题
      </p>
      <p class="text-muted text-sm">正确率 ${rate}%</p>
      <div style="margin-top:24px;">
        <button class="btn btn-primary" onclick="location.reload()">继续练习</button>
        <button class="btn btn-secondary" onclick="location.href='/wrong-book'" style="margin-left:8px;">查看错题</button>
      </div>
    </div>`;
};

/* ==================== Topic filter update ==================== */

const updateTopicFilter = async () => {
  const subjectEl = document.getElementById('filter-subject');
  const topicEl = document.getElementById('filter-topic');
  if (!subjectEl || !topicEl) return;

  const code = subjectEl.value;
  if (!code) {
    topicEl.innerHTML = '<option value="">全部知识点</option>';
    return;
  }

  try {
    const data = await fetchJSON(`/api/topics?subject_code=${code}`);
    let html = '<option value="">全部知识点</option>';
    for (const t of data.topics) {
      html += `<option value="${t.id}">${t.name}</option>`;
    }
    topicEl.innerHTML = html;
  } catch (e) {
    console.error(e);
  }
};

/* ==================== Wrong Book ==================== */

const markMastered = async (id) => {
  try {
    await fetchJSON(`/api/master/${id}`, { method: 'POST' });
    const el = document.querySelector(`.wrong-item[data-id="${id}"]`);
    if (el) {
      el.classList.add('mastered');
      setTimeout(() => el.remove(), 500);
    }
    showMessage('已标记为掌握', 'success');
  } catch (e) {
    showMessage('操作失败', 'error');
  }
};

const retryQuestion = async (questionId) => {
  location.href = `/practice?question_id=${questionId}`;
};

/* ==================== Exam Mode ==================== */

let examState = {
  questions: [],
  current: 0,
  answers: {},
  sessionId: null,
  timerInterval: null,
  timeLeft: 0,
};

const startExam = async (subjectId) => {
  if (!subjectId) { showMessage('请选择科目', 'error'); return; }

  try {
    const data = await fetchJSON('/api/exam/generate', {
      method: 'POST',
      body: { subject_id: subjectId },
    });

    examState.questions = data.questions;
    examState.sessionId = data.session_id;
    examState.current = 0;
    examState.answers = {};
    examState.timeLeft = data.duration || 7200;

    document.getElementById('exam-setup').style.display = 'none';
    document.getElementById('exam-content').style.display = 'block';

    updateExamNav();
    displayExamQuestion(0);
    startTimer();

  } catch (e) {
    showMessage('生成试卷失败: ' + e.message, 'error');
  }
};

const displayExamQuestion = (index) => {
  examState.current = index;
  const q = examState.questions[index];
  if (!q) return;

  const typeMap = { choice: '选择题', fill: '填空题', calculation: '计算题' };
  const saved = examState.answers[q.id] || '';

  let inputHTML = '';
  if (q.type === 'choice' && q.options) {
    const opts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
    for (const [key, val] of Object.entries(opts)) {
      const sel = saved === key ? 'selected' : '';
      inputHTML += `
        <div class="option-card ${sel}" data-value="${key}" onclick="examSelectOption(this, '${key}', ${q.id})">
          <span class="option-label">${key}</span>
          <span class="option-text">${val}</span>
        </div>`;
    }
  } else if (q.type === 'fill') {
    inputHTML = `<input type="text" id="exam-fill" value="${saved}" placeholder="请输入答案"
      style="width:100%;margin-top:8px;" oninput="examSaveFill(${q.id})">`;
  } else {
    inputHTML = `<textarea id="exam-calc" placeholder="写出解题过程（提交后显示参考答案）"
      style="margin-top:8px;">${saved}</textarea>`;
    inputHTML += `<input type="hidden" oninput="examSaveCalc(${q.id})">`;
  }

  const area = document.getElementById('exam-question-area');
  area.innerHTML = `
    <div class="question-card">
      <div class="q-header">
        <span class="q-number">第 ${index + 1} 题（${q.points || 5}分）</span>
        <span class="q-type">${typeMap[q.type] || q.type}</span>
      </div>
      <div class="q-content">${q.content}</div>
      <div>${inputHTML}</div>
    </div>
    <div style="display:flex;gap:8px;margin-top:12px;">
      ${index > 0 ? '<button class="btn btn-secondary" onclick="displayExamQuestion(' + (index - 1) + ')">上一题</button>' : ''}
      ${index < examState.questions.length - 1 ? '<button class="btn btn-primary" onclick="displayExamQuestion(' + (index + 1) + ')">下一题</button>' : ''}
    </div>`;

  updateExamNav();
  renderMath();
};

const examSelectOption = (el, value, qId) => {
  document.querySelectorAll('#exam-question-area .option-card').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  examState.answers[qId] = value;
  updateExamNav();
};

const examSaveFill = (qId) => {
  const v = document.getElementById('exam-fill')?.value?.trim();
  if (v) examState.answers[qId] = v;
  updateExamNav();
};

const updateExamNav = () => {
  const nav = document.getElementById('exam-nav-items');
  if (!nav) return;
  let html = '';
  examState.questions.forEach((q, i) => {
    const cls = [];
    if (i === examState.current) cls.push('current');
    if (examState.answers[q.id]) cls.push('answered');
    html += `<div class="nav-item ${cls.join(' ')}" onclick="displayExamQuestion(${i})">${i + 1}</div>`;
  });
  nav.innerHTML = html;
};

const startTimer = () => {
  const el = document.getElementById('timer-display');
  if (examState.timerInterval) clearInterval(examState.timerInterval);

  const update = () => {
    const mins = Math.floor(examState.timeLeft / 60);
    const secs = examState.timeLeft % 60;
    el.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    if (examState.timeLeft <= 300) el.parentElement.className = 'timer danger';
    else if (examState.timeLeft <= 600) el.parentElement.className = 'timer warning';

    if (examState.timeLeft <= 0) {
      clearInterval(examState.timerInterval);
      showMessage('考试时间到！自动交卷', 'info');
      submitExam();
    }
    examState.timeLeft--;
  };

  update();
  examState.timerInterval = setInterval(update, 1000);
};

const submitExam = async () => {
  const answered = Object.keys(examState.answers).length;
  const total = examState.questions.length;

  if (answered < total) {
    const yes = confirm(`你还有 ${total - answered} 道题未作答，确定交卷吗？`);
    if (!yes) return;
  }

  if (examState.timerInterval) clearInterval(examState.timerInterval);

  try {
    const result = await fetchJSON('/api/exam/submit', {
      method: 'POST',
      body: {
        session_id: examState.sessionId,
        answers: examState.answers,
        duration: 7200 - examState.timeLeft,
      },
    });
    showExamResults(result);
  } catch (e) {
    showMessage('交卷失败: ' + e.message, 'error');
  }
};

const showExamResults = (data) => {
  document.getElementById('exam-content').style.display = 'none';
  const area = document.getElementById('exam-result-area');
  area.style.display = 'block';

  let breakdownHTML = '';
  if (data.breakdown) {
    for (const item of data.breakdown) {
      const rate = item.total > 0 ? Math.round((item.correct / item.total) * 100) : 0;
      breakdownHTML += `
        <div class="breakdown-item">
          <span>${item.topic_name}</span>
          <span>${item.correct}/${item.total} (${rate}%)</span>
        </div>`;
    }
  }

  const scoreRate = data.total_score > 0 ? Math.round((data.earned_score / data.total_score) * 100) : 0;

  area.innerHTML = `
    <div class="card exam-result">
      <h2>考试结果</h2>
      <div class="score">${data.earned_score}</div>
      <div class="score-label">总分 ${data.total_score}</div>
      <div class="progress-circle" style="--p:${scoreRate};margin:0 auto 20px;">
        <span>${scoreRate}%</span>
      </div>
      ${breakdownHTML ? `<div class="breakdown"><h3 style="margin-bottom:10px;">各知识点得分</h3>${breakdownHTML}</div>` : ''}
      <div style="margin-top:24px;">
        <button class="btn btn-primary" onclick="location.href='/exam'">再考一次</button>
        <button class="btn btn-secondary" onclick="location.href='/wrong-book'" style="margin-left:8px;">查看错题</button>
        <button class="btn btn-secondary" onclick="location.href='/analytics'" style="margin-left:8px;">查看分析</button>
      </div>
    </div>`;
};

/* ==================== Analytics Charts ==================== */

const drawRadarChart = (canvasId, data) => {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W = 380, H = 380;
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx.scale(dpr, dpr);

  const cx = W / 2, cy = H / 2, R = 140;
  const n = data.length;
  if (n === 0) return;

  const angleStep = (2 * Math.PI) / n;
  const startAngle = -Math.PI / 2;

  const getPoint = (i, r) => ({
    x: cx + r * Math.cos(startAngle + i * angleStep),
    y: cy + r * Math.sin(startAngle + i * angleStep),
  });

  ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 1;
  for (let level = 1; level <= 5; level++) {
    const r = R * (level / 5);
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const p = getPoint(i % n, r);
      i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = '#E2E8F0';
  for (let i = 0; i < n; i++) {
    const p = getPoint(i, R);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(p.x, p.y); ctx.stroke();
  }

  ctx.beginPath();
  data.forEach((d, i) => {
    const p = getPoint(i, R * (d.value / 100));
    i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(79, 70, 229, 0.15)';
  ctx.fill();
  ctx.strokeStyle = '#4F46E5'; ctx.lineWidth = 2;
  ctx.stroke();

  data.forEach((d, i) => {
    const p = getPoint(i, R * (d.value / 100));
    ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#4F46E5'; ctx.fill();
  });

  ctx.fillStyle = '#1E293B'; ctx.font = '12px system-ui,"PingFang SC"';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  data.forEach((d, i) => {
    const p = getPoint(i, R + 22);
    let label = d.label.length > 6 ? d.label.slice(0, 6) + '…' : d.label;
    ctx.fillText(label, p.x, p.y);
    const vp = getPoint(i, R + 36);
    ctx.fillStyle = '#64748B'; ctx.font = '11px system-ui';
    ctx.fillText(d.value + '%', vp.x, vp.y);
    ctx.fillStyle = '#1E293B'; ctx.font = '12px system-ui,"PingFang SC"';
  });
};

const drawBarChart = (canvasId, data) => {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W = 560, H = 280;
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  ctx.scale(dpr, dpr);

  const pad = { top: 20, right: 20, bottom: 40, left: 40 };
  const cw = W - pad.left - pad.right;
  const ch = H - pad.top - pad.bottom;

  const maxVal = Math.max(...data.map(d => d.value), 1);
  const barW = Math.min(40, (cw / data.length) * 0.6);
  const gap = (cw - barW * data.length) / (data.length + 1);

  ctx.strokeStyle = '#E2E8F0'; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + ch - (ch * i / 4);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    ctx.fillStyle = '#94A3B8'; ctx.font = '11px system-ui';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText(Math.round(maxVal * i / 4), pad.left - 6, y);
  }

  data.forEach((d, i) => {
    const x = pad.left + gap + i * (barW + gap);
    const h = (d.value / maxVal) * ch;
    const y = pad.top + ch - h;

    const grad = ctx.createLinearGradient(x, y, x, pad.top + ch);
    grad.addColorStop(0, '#4F46E5'); grad.addColorStop(1, '#818CF8');
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.roundRect(x, y, barW, h, [4, 4, 0, 0]);
    ctx.fill();

    ctx.fillStyle = '#64748B'; ctx.font = '11px system-ui';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText(d.label, x + barW / 2, pad.top + ch + 8);
  });
};

/* ==================== Page Init ==================== */

document.addEventListener('DOMContentLoaded', () => {
  renderMath();

  const subjectFilter = document.getElementById('filter-subject');
  if (subjectFilter) {
    subjectFilter.addEventListener('change', updateTopicFilter);
  }

  if (document.getElementById('radar-chart')) {
    fetchJSON('/api/stats').then(data => {
      if (data.topic_mastery) drawRadarChart('radar-chart', data.topic_mastery);
      if (data.daily_attempts) drawBarChart('bar-chart', data.daily_attempts);
    }).catch(() => {});
  }
});

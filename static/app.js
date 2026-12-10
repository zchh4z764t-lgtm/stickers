/* ==================== Utility ==================== */

const fetchJSON = async (url, opts = {}) => {
  const defaults = { headers: { 'Content-Type': 'application/json' } };
  if (opts.body && typeof opts.body === 'object') opts.body = JSON.stringify(opts.body);
  const res = await fetch(url, { ...defaults, ...opts });
  if (!res.ok) throw new Error(`请求失败: ${res.status}`);
  return res.json();
};

const showMessage = (text, type = 'info') => {
  let c = document.querySelector('.toast-container');
  if (!c) { c = document.createElement('div'); c.className = 'toast-container'; document.body.appendChild(c); }
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.textContent = text;
  c.appendChild(t);
  setTimeout(() => t.remove(), 3000);
};

const renderMath = () => {
  if (typeof renderMathInElement !== 'function') return;
  renderMathInElement(document.body, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
    ],
    throwOnError: false,
  });
};

/* ==================== Tabs ==================== */

function switchTab(panelId, btn) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  const panel = document.getElementById(panelId);
  if (panel) panel.classList.add('active');
  if (btn) btn.classList.add('active');
}

/* ==================== Practice Mode ==================== */

let practiceState = { questions: [], current: 0, answers: [], startTime: null };

function updateTopicFilter() {
  const subjectId = document.getElementById('filter-subject').value;
  const topicSelect = document.getElementById('filter-topic');
  const options = topicSelect.querySelectorAll('option[data-subject]');
  options.forEach(opt => {
    opt.style.display = (!subjectId || opt.dataset.subject === subjectId) ? '' : 'none';
  });
  if (topicSelect.selectedOptions[0] && topicSelect.selectedOptions[0].style.display === 'none') {
    topicSelect.value = '';
  }
}

async function startPractice() {
  const params = new URLSearchParams();
  const subjectId = document.getElementById('filter-subject').value;
  const topicId = document.getElementById('filter-topic').value;
  const qtype = document.getElementById('filter-type').value;
  const count = document.getElementById('filter-count').value || '10';

  if (subjectId) params.set('subject_id', subjectId);
  if (topicId) params.set('topic_id', topicId);
  if (qtype) params.set('type', qtype);
  params.set('count', count);

  try {
    const data = await fetchJSON(`/api/questions?${params}`);
    if (!data.length) { showMessage('没有找到题目，请调整筛选条件', 'error'); return; }
    practiceState = { questions: data, current: 0, answers: new Array(data.length).fill(null), startTime: Date.now() };
    document.getElementById('practice-setup').hidden = true;
    document.getElementById('practice-area').hidden = false;
    document.getElementById('practice-result').hidden = true;
    displayQuestion(0);
  } catch (e) {
    showMessage(e.message, 'error');
  }
}

function displayQuestion(idx) {
  const q = practiceState.questions[idx];
  const total = practiceState.questions.length;

  document.getElementById('practice-progress-text').textContent = `第 ${idx + 1} / ${total} 题`;
  document.getElementById('practice-progress-fill').style.width = `${((idx + 1) / total) * 100}%`;

  const typeMap = { choice: '选择题', fill: '填空题', calculation: '计算题' };
  document.getElementById('question-type-badge').textContent = typeMap[q.type] || q.type;
  document.getElementById('question-content').innerHTML = q.content;

  // Reset UI
  document.getElementById('choice-options').hidden = true;
  document.getElementById('fill-input-wrap').hidden = true;
  document.getElementById('calc-input-wrap').hidden = true;
  document.getElementById('answer-feedback').hidden = true;
  document.getElementById('solution-section').hidden = true;
  document.getElementById('btn-submit').hidden = false;
  document.getElementById('btn-submit').disabled = false;
  document.getElementById('btn-show-solution').hidden = true;
  document.getElementById('btn-next').hidden = true;

  if (q.type === 'choice') {
    const opts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
    const container = document.getElementById('choice-options');
    container.innerHTML = '';
    container.hidden = false;
    for (const [key, val] of Object.entries(opts)) {
      const div = document.createElement('div');
      div.className = 'option-card';
      div.dataset.value = key;
      div.onclick = () => {
        container.querySelectorAll('.option-card').forEach(c => c.classList.remove('selected'));
        div.classList.add('selected');
      };
      div.innerHTML = `<span class="option-label">${key}</span><span>${val}</span>`;
      container.appendChild(div);
    }
  } else if (q.type === 'fill') {
    document.getElementById('fill-input-wrap').hidden = false;
    document.getElementById('fill-input').value = '';
  } else {
    document.getElementById('calc-input-wrap').hidden = false;
    document.getElementById('calc-input').value = '';
  }

  renderMath();
}

async function submitAnswer() {
  const q = practiceState.questions[practiceState.current];
  let userAnswer = '';

  if (q.type === 'choice') {
    const sel = document.querySelector('#choice-options .option-card.selected');
    if (!sel) { showMessage('请先选择一个选项', 'error'); return; }
    userAnswer = sel.dataset.value;
  } else if (q.type === 'fill') {
    userAnswer = document.getElementById('fill-input').value.trim();
    if (!userAnswer) { showMessage('请填写答案', 'error'); return; }
  } else {
    userAnswer = document.getElementById('calc-input').value.trim();
  }

  const timeSpent = Math.round((Date.now() - practiceState.startTime) / 1000);
  document.getElementById('btn-submit').disabled = true;

  try {
    const result = await fetchJSON('/api/submit-answer', {
      method: 'POST',
      body: { question_id: q.id, user_answer: userAnswer, time_spent: timeSpent },
    });

    practiceState.answers[practiceState.current] = { userAnswer, correct: result.correct };

    const fb = document.getElementById('answer-feedback');
    fb.hidden = false;
    fb.className = 'answer-feedback ' + (result.correct ? 'correct' : 'wrong');
    fb.textContent = result.correct ? '回答正确！' : '回答错误';

    if (q.type === 'choice') {
      document.querySelectorAll('#choice-options .option-card').forEach(card => {
        if (card.dataset.value === result.answer) card.classList.add('correct');
        if (!result.correct && card.classList.contains('selected')) card.classList.add('wrong');
      });
    }

    document.getElementById('correct-answer').innerHTML = result.answer;
    document.getElementById('solution-content').innerHTML = result.solution || '暂无解析';

    document.getElementById('btn-submit').hidden = true;
    document.getElementById('btn-show-solution').hidden = false;
    document.getElementById('btn-next').hidden = false;

    practiceState.startTime = Date.now();
    renderMath();
  } catch (e) {
    showMessage(e.message, 'error');
    document.getElementById('btn-submit').disabled = false;
  }
}

function showSolution() {
  document.getElementById('solution-section').hidden = false;
  document.getElementById('btn-show-solution').hidden = true;
  renderMath();
}

function nextQuestion() {
  if (practiceState.current < practiceState.questions.length - 1) {
    practiceState.current++;
    displayQuestion(practiceState.current);
  } else {
    showPracticeResult();
  }
}

function showPracticeResult() {
  document.getElementById('practice-area').hidden = true;
  document.getElementById('practice-result').hidden = false;

  const total = practiceState.answers.length;
  const correct = practiceState.answers.filter(a => a && a.correct).length;
  document.getElementById('result-correct').textContent = correct;
  document.getElementById('result-total').textContent = total;
  document.getElementById('result-rate').textContent = `正确率 ${total > 0 ? Math.round(correct / total * 100) : 0}%`;
}

function resetPractice() {
  document.getElementById('practice-setup').hidden = false;
  document.getElementById('practice-area').hidden = true;
  document.getElementById('practice-result').hidden = true;
  practiceState = { questions: [], current: 0, answers: [], startTime: null };
}

/* ==================== Wrong Book ==================== */

async function markMastered(wid) {
  try {
    await fetchJSON(`/api/master/${wid}`, { method: 'POST' });
    const el = document.getElementById(`wrong-${wid}`);
    if (el) el.style.display = 'none';
    showMessage('已标记为掌握', 'success');
  } catch (e) {
    showMessage(e.message, 'error');
  }
}

function filterWrong(code, btn) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  document.querySelectorAll('.wrong-group').forEach(g => {
    g.style.display = (code === 'all' || g.dataset.subject === code) ? '' : 'none';
  });
}

/* ==================== Exam Mode ==================== */

let examState = { subjectId: null, subjectName: '', questions: [], current: 0, answers: {}, timer: null, timeLeft: 7200 };

function selectExamSubject(id, name) {
  examState.subjectId = id;
  examState.subjectName = name;
  document.getElementById('exam-select').hidden = true;
  document.getElementById('exam-confirm').hidden = false;
  document.getElementById('exam-confirm-title').textContent = name + ' 模拟考试';
}

function backToSelect() {
  document.getElementById('exam-select').hidden = false;
  document.getElementById('exam-confirm').hidden = true;
  document.getElementById('exam-area').hidden = true;
  document.getElementById('exam-result').hidden = true;
  if (examState.timer) clearInterval(examState.timer);
}

async function startExam() {
  try {
    const data = await fetchJSON('/api/exam/generate', {
      method: 'POST',
      body: { subject_id: examState.subjectId },
    });
    examState.questions = data.questions;
    examState.current = 0;
    examState.answers = {};
    examState.timeLeft = 7200;

    document.getElementById('exam-confirm').hidden = true;
    document.getElementById('exam-area').hidden = false;

    // Build nav
    const nav = document.getElementById('exam-nav');
    nav.innerHTML = '';
    data.questions.forEach((q, i) => {
      const btn = document.createElement('div');
      btn.className = 'exam-nav .nav-item' ? 'nav-item' : 'nav-item';
      btn.className = 'nav-item' + (i === 0 ? ' current' : '');
      btn.textContent = i + 1;
      btn.onclick = () => goToExamQuestion(i);
      nav.appendChild(btn);
    });

    displayExamQuestion(0);
    examState.timer = setInterval(tickExam, 1000);
  } catch (e) {
    showMessage(e.message, 'error');
  }
}

function tickExam() {
  examState.timeLeft--;
  if (examState.timeLeft <= 0) {
    clearInterval(examState.timer);
    submitExam();
    return;
  }
  const m = Math.floor(examState.timeLeft / 60);
  const s = examState.timeLeft % 60;
  const timerEl = document.getElementById('exam-timer');
  timerEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  if (examState.timeLeft < 300) timerEl.style.color = 'var(--danger)';
  else if (examState.timeLeft < 600) timerEl.style.color = 'var(--warning)';
}

function saveCurrentExamAnswer() {
  const q = examState.questions[examState.current];
  if (!q) return;
  let ans = '';
  if (q.type === 'choice') {
    const sel = document.querySelector('#exam-choice-options .option-card.selected');
    if (sel) ans = sel.dataset.value;
  } else if (q.type === 'fill') {
    ans = document.getElementById('exam-fill-input').value.trim();
  } else {
    ans = document.getElementById('exam-calc-input').value.trim();
  }
  if (ans) examState.answers[q.id] = ans;
}

function displayExamQuestion(idx) {
  saveCurrentExamAnswer();

  const q = examState.questions[idx];
  examState.current = idx;

  document.getElementById('exam-question-num').textContent = `第 ${idx + 1} 题`;
  document.getElementById('exam-question-points').textContent = `(${q.points}分)`;
  document.getElementById('exam-question-content').innerHTML = q.content;

  document.getElementById('exam-choice-options').hidden = true;
  document.getElementById('exam-fill-wrap').hidden = true;
  document.getElementById('exam-calc-wrap').hidden = true;

  if (q.type === 'choice') {
    const opts = typeof q.options === 'string' ? JSON.parse(q.options) : q.options;
    const container = document.getElementById('exam-choice-options');
    container.innerHTML = '';
    container.hidden = false;
    for (const [key, val] of Object.entries(opts)) {
      const div = document.createElement('div');
      div.className = 'option-card';
      div.dataset.value = key;
      if (examState.answers[q.id] === key) div.classList.add('selected');
      div.onclick = () => {
        container.querySelectorAll('.option-card').forEach(c => c.classList.remove('selected'));
        div.classList.add('selected');
      };
      div.innerHTML = `<span class="option-label">${key}</span><span>${val}</span>`;
      container.appendChild(div);
    }
  } else if (q.type === 'fill') {
    document.getElementById('exam-fill-wrap').hidden = false;
    document.getElementById('exam-fill-input').value = examState.answers[q.id] || '';
  } else {
    document.getElementById('exam-calc-wrap').hidden = false;
    document.getElementById('exam-calc-input').value = examState.answers[q.id] || '';
  }

  // Update nav
  document.querySelectorAll('#exam-nav .nav-item').forEach((item, i) => {
    item.classList.toggle('current', i === idx);
    if (examState.answers[examState.questions[i]?.id]) item.classList.add('answered');
  });

  document.getElementById('btn-prev-q').disabled = idx === 0;
  document.getElementById('btn-next-q').textContent = idx === examState.questions.length - 1 ? '检查完毕' : '下一题';

  renderMath();
}

function goToExamQuestion(idx) { displayExamQuestion(idx); }
function prevExamQuestion() { if (examState.current > 0) displayExamQuestion(examState.current - 1); }
function nextExamQuestion() {
  if (examState.current < examState.questions.length - 1) {
    displayExamQuestion(examState.current + 1);
  }
}

function confirmSubmitExam() {
  saveCurrentExamAnswer();
  const unanswered = examState.questions.filter(q => !examState.answers[q.id]).length;
  const msg = unanswered > 0 ? `还有 ${unanswered} 题未作答，确定要交卷吗？` : '确定交卷吗？';
  if (confirm(msg)) submitExam();
}

async function submitExam() {
  saveCurrentExamAnswer();
  if (examState.timer) clearInterval(examState.timer);

  const answers = examState.questions.map(q => ({
    question_id: q.id,
    answer: examState.answers[q.id] || '',
    points: q.points,
  }));

  try {
    const result = await fetchJSON('/api/exam/submit', {
      method: 'POST',
      body: {
        subject_id: examState.subjectId,
        answers,
        duration: 7200 - examState.timeLeft,
      },
    });

    document.getElementById('exam-area').hidden = true;
    document.getElementById('exam-result').hidden = false;

    document.getElementById('exam-earned').textContent = result.earned_score;
    document.getElementById('exam-total').textContent = result.total_score;
    document.getElementById('exam-result-msg').textContent =
      `正确率 ${result.rate}%` + (result.rate >= 60 ? ' 及格！' : ' 继续加油！');

    const detailList = document.getElementById('exam-detail-list');
    detailList.innerHTML = '';
    result.results.forEach((r, i) => {
      const div = document.createElement('div');
      div.className = 'wrong-item-card';
      div.style.borderLeftColor = r.correct ? 'var(--success)' : 'var(--danger)';
      div.innerHTML = `
        <div style="display:flex;justify-content:space-between;margin-bottom:6px">
          <span style="font-weight:600">第${i + 1}题 (${r.points}分)</span>
          <span style="color:${r.correct ? 'var(--success)' : 'var(--danger)'};font-weight:600">${r.correct ? '✓ 正确' : '✗ 错误'} ${r.earned}/${r.points}分</span>
        </div>
        <div class="wrong-answers">
          <div><span class="answer-label">你的答案：</span><span class="${r.correct ? 'answer-correct' : 'answer-wrong'}">${r.user_answer || '未作答'}</span></div>
          <div><span class="answer-label">正确答案：</span><span class="answer-correct">${r.answer}</span></div>
        </div>
        ${r.solution ? `<details class="wrong-solution"><summary>查看解析</summary><div class="solution-text">${r.solution}</div></details>` : ''}
      `;
      detailList.appendChild(div);
    });

    renderMath();
  } catch (e) {
    showMessage(e.message, 'error');
  }
}

/* ==================== Analytics Charts ==================== */

function drawRadar(filter, btn) {
  if (btn) {
    btn.closest('.tabs').querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
  }

  if (typeof topicStatsData === 'undefined') return;
  const canvas = document.getElementById('radar-chart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  let data = topicStatsData;
  if (filter && filter !== 'all') {
    data = data.filter(d => d.subject_code === filter);
  }
  if (!data.length) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '14px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('暂无数据', W / 2, H / 2);
    return;
  }

  const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 40;
  const n = data.length;
  const angleStep = (2 * Math.PI) / n;

  // Draw grid
  for (let ring = 1; ring <= 5; ring++) {
    const r = R * ring / 5;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = i * angleStep - Math.PI / 2;
      const x = cx + r * Math.cos(a);
      const y = cy + r * Math.sin(a);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();
  }

  // Draw axes and labels
  data.forEach((d, i) => {
    const a = i * angleStep - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + R * Math.cos(a), cy + R * Math.sin(a));
    ctx.strokeStyle = '#E2E8F0';
    ctx.stroke();

    const lx = cx + (R + 20) * Math.cos(a);
    const ly = cy + (R + 20) * Math.sin(a);
    ctx.fillStyle = '#64748B';
    ctx.font = '11px system-ui';
    ctx.textAlign = Math.cos(a) < -0.1 ? 'right' : Math.cos(a) > 0.1 ? 'left' : 'center';
    ctx.textBaseline = Math.sin(a) < -0.1 ? 'bottom' : Math.sin(a) > 0.1 ? 'top' : 'middle';
    const label = d.name.length > 6 ? d.name.slice(0, 6) + '..' : d.name;
    ctx.fillText(label, lx, ly);
  });

  // Draw data
  ctx.beginPath();
  data.forEach((d, i) => {
    const a = i * angleStep - Math.PI / 2;
    const val = d.rate || 0;
    const r = R * val;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(79,70,229,0.15)';
  ctx.fill();
  ctx.strokeStyle = '#4F46E5';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Draw dots
  data.forEach((d, i) => {
    const a = i * angleStep - Math.PI / 2;
    const val = d.rate || 0;
    const r = R * val;
    ctx.beginPath();
    ctx.arc(cx + r * Math.cos(a), cy + r * Math.sin(a), 3, 0, 2 * Math.PI);
    ctx.fillStyle = '#4F46E5';
    ctx.fill();
  });
}

function drawBarChart() {
  if (typeof dailyCountsData === 'undefined') return;
  const canvas = document.getElementById('bar-chart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const data = dailyCountsData;
  const maxCount = Math.max(...data.map(d => d.count), 1);
  const barWidth = (W - 60) / data.length;
  const chartH = H - 50;

  // Y axis
  ctx.strokeStyle = '#E2E8F0';
  for (let i = 0; i <= 4; i++) {
    const y = 20 + chartH * (1 - i / 4);
    ctx.beginPath(); ctx.moveTo(50, y); ctx.lineTo(W - 10, y); ctx.stroke();
    ctx.fillStyle = '#94A3B8'; ctx.font = '11px system-ui'; ctx.textAlign = 'right';
    ctx.fillText(Math.round(maxCount * i / 4), 45, y + 4);
  }

  // Bars
  data.forEach((d, i) => {
    const barH = d.count > 0 ? (d.count / maxCount) * chartH : 0;
    const x = 55 + i * barWidth;
    const y = 20 + chartH - barH;
    const w = barWidth * 0.7;

    ctx.fillStyle = '#4F46E5';
    ctx.beginPath();
    ctx.roundRect(x, y, w, barH, [4, 4, 0, 0]);
    ctx.fill();

    // Date label
    ctx.fillStyle = '#94A3B8'; ctx.font = '11px system-ui'; ctx.textAlign = 'center';
    const dateLabel = d.date.slice(5);
    ctx.fillText(dateLabel, x + w / 2, 20 + chartH + 16);

    // Count on top
    if (d.count > 0) {
      ctx.fillStyle = '#4F46E5'; ctx.font = '12px system-ui';
      ctx.fillText(d.count, x + w / 2, y - 6);
    }
  });
}

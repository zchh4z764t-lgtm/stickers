import json
import random
from datetime import datetime, timedelta
from flask import Flask, render_template, request, jsonify
from database import get_db, init_db, query_db, execute_db

app = Flask(__name__)


@app.before_request
def before_first():
    if not getattr(app, '_db_initialized', False):
        init_db()
        app._db_initialized = True


@app.route('/')
def index():
    db = get_db()
    subjects = db.execute('SELECT * FROM subjects').fetchall()
    stats = []
    for s in subjects:
        total = db.execute('SELECT COUNT(*) c FROM questions q JOIN topics t ON q.topic_id=t.id WHERE t.subject_id=?', (s['id'],)).fetchone()['c']
        attempted = db.execute('''
            SELECT COUNT(DISTINCT a.question_id) c FROM attempts a
            JOIN questions q ON a.question_id=q.id
            JOIN topics t ON q.topic_id=t.id WHERE t.subject_id=?
        ''', (s['id'],)).fetchone()['c']
        correct = db.execute('''
            SELECT COUNT(DISTINCT a.question_id) c FROM attempts a
            JOIN questions q ON a.question_id=q.id
            JOIN topics t ON q.topic_id=t.id
            WHERE t.subject_id=? AND a.is_correct=1
        ''', (s['id'],)).fetchone()['c']
        rate = round(correct / attempted * 100) if attempted > 0 else 0
        stats.append({'subject': dict(s), 'total': total, 'attempted': attempted, 'correct': correct, 'rate': rate})

    topics_rows = db.execute('''
        SELECT t.id, t.name, t.subject_id, s.name as subject_name,
        COUNT(DISTINCT a.id) as attempt_count,
        SUM(CASE WHEN a.is_correct=1 THEN 1 ELSE 0 END) as correct_count
        FROM topics t
        JOIN subjects s ON t.subject_id=s.id
        LEFT JOIN questions q ON q.topic_id=t.id
        LEFT JOIN attempts a ON a.question_id=q.id
        GROUP BY t.id
    ''').fetchall()
    weak = [dict(t) for t in topics_rows if t['attempt_count'] > 0 and (t['correct_count'] or 0) / t['attempt_count'] < 0.6]

    recent_wrong = db.execute('''
        SELECT w.id, q.content, q.answer, a.user_answer, t.name as topic_name, q.type
        FROM wrong_book w
        JOIN attempts a ON w.attempt_id=a.id
        JOIN questions q ON w.question_id=q.id
        JOIN topics t ON q.topic_id=t.id
        WHERE w.mastered=0
        ORDER BY w.created_at DESC LIMIT 5
    ''').fetchall()

    db.close()
    return render_template('index.html', stats=stats, weak_topics=weak, recent_wrong=recent_wrong)


@app.route('/knowledge')
def knowledge():
    db = get_db()
    subjects = db.execute('SELECT * FROM subjects').fetchall()
    data = []
    for s in subjects:
        topics = db.execute('SELECT * FROM topics WHERE subject_id=?', (s['id'],)).fetchall()
        topic_list = []
        for t in topics:
            total = db.execute('SELECT COUNT(*) c FROM questions WHERE topic_id=?', (t['id'],)).fetchone()['c']
            attempted = db.execute('''
                SELECT COUNT(DISTINCT a.question_id) c FROM attempts a
                JOIN questions q ON a.question_id=q.id WHERE q.topic_id=?
            ''', (t['id'],)).fetchone()['c']
            correct = db.execute('''
                SELECT COUNT(DISTINCT a.question_id) c FROM attempts a
                JOIN questions q ON a.question_id=q.id WHERE q.topic_id=? AND a.is_correct=1
            ''', (t['id'],)).fetchone()['c']
            rate = round(correct / attempted * 100) if attempted > 0 else 0
            formulas = json.loads(t['key_formulas']) if t['key_formulas'] else []
            topic_list.append({
                'id': t['id'], 'name': t['name'], 'chapter': t['chapter'],
                'description': t['description'], 'difficulty': t['difficulty'],
                'formulas': formulas, 'total': total, 'attempted': attempted,
                'correct': correct, 'rate': rate
            })
        data.append({'subject': dict(s), 'topics': topic_list})
    db.close()
    return render_template('knowledge.html', data=data)


@app.route('/practice')
def practice():
    db = get_db()
    subjects = db.execute('SELECT * FROM subjects').fetchall()
    topics = db.execute('SELECT t.*, s.name as subject_name FROM topics t JOIN subjects s ON t.subject_id=s.id').fetchall()
    db.close()
    return render_template('practice.html', subjects=subjects, topics=topics,
                           sel_subject=request.args.get('subject_id', ''),
                           sel_topic=request.args.get('topic_id', ''),
                           sel_type=request.args.get('type', ''))


@app.route('/api/questions')
def api_questions():
    topic_id = request.args.get('topic_id')
    qtype = request.args.get('type')
    count = int(request.args.get('count', 10))
    subject_id = request.args.get('subject_id')

    conditions = []
    params = []
    if topic_id:
        conditions.append('q.topic_id=?')
        params.append(int(topic_id))
    if qtype:
        conditions.append('q.type=?')
        params.append(qtype)
    if subject_id:
        conditions.append('t.subject_id=?')
        params.append(int(subject_id))

    where = ('WHERE ' + ' AND '.join(conditions)) if conditions else ''
    sql = f'''
        SELECT q.id, q.content, q.type, q.options, q.difficulty, q.points, t.name as topic_name
        FROM questions q JOIN topics t ON q.topic_id=t.id {where}
        ORDER BY RANDOM() LIMIT ?
    '''
    params.append(count)
    rows = query_db(sql, params)
    questions = []
    for r in rows:
        q = dict(r)
        if q['options']:
            q['options'] = json.loads(q['options'])
        questions.append(q)
    return jsonify(questions)


@app.route('/api/submit-answer', methods=['POST'])
def submit_answer():
    data = request.get_json()
    qid = data['question_id']
    user_answer = data.get('user_answer', '').strip()
    time_spent = data.get('time_spent', 0)

    q = query_db('SELECT * FROM questions WHERE id=?', (qid,), one=True)
    if not q:
        return jsonify({'error': '题目不存在'}), 404

    correct_answer = q['answer'].strip()
    is_correct = 1 if user_answer == correct_answer else 0

    if q['type'] == 'choice':
        is_correct = 1 if user_answer.upper() == correct_answer.upper() else 0

    attempt_id = execute_db(
        'INSERT INTO attempts (question_id, user_answer, is_correct, time_spent) VALUES (?,?,?,?)',
        (qid, user_answer, is_correct, time_spent)
    )

    if not is_correct:
        existing = query_db(
            'SELECT id FROM wrong_book WHERE question_id=? AND mastered=0', (qid,), one=True
        )
        if not existing:
            execute_db(
                'INSERT INTO wrong_book (question_id, attempt_id) VALUES (?,?)',
                (qid, attempt_id)
            )

    return jsonify({
        'correct': bool(is_correct),
        'answer': q['answer'],
        'solution': q['solution'] or ''
    })


@app.route('/wrong-book')
def wrong_book():
    db = get_db()
    entries = db.execute('''
        SELECT w.id, w.mastered, q.content, q.answer, q.solution, q.type, q.options,
               a.user_answer, t.name as topic_name, t.id as topic_id, s.name as subject_name
        FROM wrong_book w
        JOIN questions q ON w.question_id=q.id
        JOIN attempts a ON w.attempt_id=a.id
        JOIN topics t ON q.topic_id=t.id
        JOIN subjects s ON t.subject_id=s.id
        WHERE w.mastered=0
        ORDER BY s.id, t.id, w.created_at DESC
    ''').fetchall()

    grouped = {}
    for e in entries:
        key = f"{e['subject_name']} - {e['topic_name']}"
        if key not in grouped:
            grouped[key] = []
        entry = dict(e)
        if entry['options']:
            entry['options'] = json.loads(entry['options'])
        grouped[key].append(entry)

    db.close()
    return render_template('wrong_book.html', grouped=grouped)


@app.route('/api/master/<int:wid>', methods=['POST'])
def master_wrong(wid):
    execute_db('UPDATE wrong_book SET mastered=1 WHERE id=?', (wid,))
    return jsonify({'ok': True})


@app.route('/exam')
def exam():
    subjects = query_db('SELECT * FROM subjects')
    return render_template('exam.html', subjects=subjects)


@app.route('/api/exam/generate', methods=['POST'])
def exam_generate():
    data = request.get_json()
    subject_id = data['subject_id']
    subject = query_db('SELECT * FROM subjects WHERE id=?', (subject_id,), one=True)
    if not subject:
        return jsonify({'error': '科目不存在'}), 404

    db = get_db()
    if subject['code'] == 'digital_electronics':
        specs = [('choice', 5, 2), ('fill', 3, 5), ('calculation', 2, 13)]
    else:
        specs = [('choice', 5, 2), ('fill', 3, 3), ('calculation', 2, 7)]

    questions = []
    for qtype, count, pts in specs:
        rows = db.execute('''
            SELECT q.id, q.content, q.type, q.options, q.difficulty, t.name as topic_name
            FROM questions q JOIN topics t ON q.topic_id=t.id
            WHERE t.subject_id=? AND q.type=?
            ORDER BY RANDOM() LIMIT ?
        ''', (subject_id, qtype, count)).fetchall()
        for r in rows:
            q = dict(r)
            q['points'] = pts
            if q['options']:
                q['options'] = json.loads(q['options'])
            questions.append(q)

    db.close()
    return jsonify({'subject': dict(subject), 'questions': questions})


@app.route('/api/exam/submit', methods=['POST'])
def exam_submit():
    data = request.get_json()
    answers = data.get('answers', [])
    duration = data.get('duration', 0)
    subject_id = data.get('subject_id')

    db = get_db()
    total_score = 0
    earned_score = 0
    results = []

    for item in answers:
        qid = item['question_id']
        user_ans = item.get('answer', '').strip()
        pts = item.get('points', 5)
        q = db.execute('SELECT * FROM questions WHERE id=?', (qid,)).fetchone()
        if not q:
            continue

        total_score += pts
        correct_answer = q['answer'].strip()
        is_correct = 0
        if q['type'] == 'choice':
            is_correct = 1 if user_ans.upper() == correct_answer.upper() else 0
        elif q['type'] == 'fill':
            is_correct = 1 if user_ans == correct_answer else 0

        if is_correct:
            earned_score += pts

        attempt_id = db.execute(
            'INSERT INTO attempts (question_id, user_answer, is_correct, time_spent) VALUES (?,?,?,?)',
            (qid, user_ans, is_correct, 0)
        ).lastrowid

        if not is_correct:
            existing = db.execute('SELECT id FROM wrong_book WHERE question_id=? AND mastered=0', (qid,)).fetchone()
            if not existing:
                db.execute('INSERT INTO wrong_book (question_id, attempt_id) VALUES (?,?)', (qid, attempt_id))

        results.append({
            'question_id': qid,
            'correct': bool(is_correct),
            'user_answer': user_ans,
            'answer': q['answer'],
            'solution': q['solution'] or '',
            'points': pts,
            'earned': pts if is_correct else 0
        })

    db.execute(
        'INSERT INTO exam_sessions (subject_id, total_score, earned_score, duration) VALUES (?,?,?,?)',
        (subject_id, total_score, earned_score, duration)
    )
    db.commit()
    db.close()

    return jsonify({
        'total_score': total_score,
        'earned_score': earned_score,
        'rate': round(earned_score / total_score * 100) if total_score > 0 else 0,
        'results': results
    })


@app.route('/analytics')
def analytics():
    db = get_db()
    subjects = db.execute('SELECT * FROM subjects').fetchall()

    total_attempts = db.execute('SELECT COUNT(*) c FROM attempts').fetchone()['c']
    correct_attempts = db.execute('SELECT COUNT(*) c FROM attempts WHERE is_correct=1').fetchone()['c']
    study_days = db.execute('SELECT COUNT(DISTINCT date(created_at)) c FROM attempts').fetchone()['c']
    wrong_count = db.execute('SELECT COUNT(*) c FROM wrong_book WHERE mastered=0').fetchone()['c']
    overall_stats = {
        'total_attempts': total_attempts,
        'correct_rate': correct_attempts / total_attempts if total_attempts > 0 else 0,
        'study_days': study_days,
        'wrong_count': wrong_count,
    }

    topic_stats = db.execute('''
        SELECT t.id, t.name, s.name as subject_name, s.code as subject_code,
        COUNT(DISTINCT q.id) as total,
        COUNT(DISTINCT CASE WHEN a.is_correct=1 THEN a.question_id END) as correct,
        COUNT(DISTINCT a.question_id) as attempted
        FROM topics t
        JOIN subjects s ON t.subject_id=s.id
        LEFT JOIN questions q ON q.topic_id=t.id
        LEFT JOIN attempts a ON a.question_id=q.id
        GROUP BY t.id ORDER BY s.id, t.id
    ''').fetchall()

    stats = []
    for t in topic_stats:
        rate = t['correct'] / t['attempted'] if t['attempted'] > 0 else 0
        stats.append({
            'name': t['name'], 'subject': t['subject_name'], 'subject_code': t['subject_code'],
            'id': t['id'], 'total': t['total'], 'attempted': t['attempted'],
            'correct': t['correct'], 'rate': rate
        })

    weak = sorted([s for s in stats if s['attempted'] > 0], key=lambda x: x['rate'])
    weak_topics = [{'name': w['name'], 'subject_name': w['subject'], 'correct_rate': w['rate'], 'id': w['id']} for w in weak[:5]]

    today = datetime.now().date()
    daily = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        ds = d.isoformat()
        count = db.execute("SELECT COUNT(*) c FROM attempts WHERE date(created_at)=?", (ds,)).fetchone()['c']
        daily.append({'date': ds, 'count': count})

    db.close()
    return render_template('analytics.html',
                           overall_stats=overall_stats,
                           subjects=[dict(s) for s in subjects],
                           weak_topics=weak_topics,
                           topic_stats_json=json.dumps(stats, ensure_ascii=False),
                           daily_counts_json=json.dumps(daily, ensure_ascii=False))


@app.route('/api/analytics-data')
def analytics_data():
    db = get_db()

    topic_stats = db.execute('''
        SELECT t.name, t.id, s.name as subject_name,
        COUNT(DISTINCT q.id) as total,
        COUNT(DISTINCT CASE WHEN a.is_correct=1 THEN a.question_id END) as correct,
        COUNT(DISTINCT a.question_id) as attempted
        FROM topics t
        JOIN subjects s ON t.subject_id=s.id
        LEFT JOIN questions q ON q.topic_id=t.id
        LEFT JOIN attempts a ON a.question_id=q.id
        GROUP BY t.id ORDER BY s.id, t.id
    ''').fetchall()

    stats = []
    for t in topic_stats:
        rate = round(t['correct'] / t['attempted'] * 100) if t['attempted'] > 0 else 0
        stats.append({
            'name': t['name'], 'subject': t['subject_name'],
            'total': t['total'], 'attempted': t['attempted'],
            'correct': t['correct'], 'rate': rate
        })

    today = datetime.now().date()
    daily = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        ds = d.isoformat()
        count = db.execute(
            "SELECT COUNT(*) c FROM attempts WHERE date(created_at)=?", (ds,)
        ).fetchone()['c']
        daily.append({'date': ds, 'count': count})

    weak = sorted([s for s in stats if s['attempted'] > 0], key=lambda x: x['rate'])

    exam_history = db.execute('''
        SELECT e.*, s.name as subject_name FROM exam_sessions e
        JOIN subjects s ON e.subject_id=s.id
        ORDER BY e.created_at DESC LIMIT 10
    ''').fetchall()

    db.close()
    return jsonify({
        'topic_stats': stats,
        'daily_counts': daily,
        'weak_topics': weak[:5],
        'exam_history': [dict(e) for e in exam_history]
    })


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, debug=True)

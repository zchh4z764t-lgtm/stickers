import sqlite3
import os

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'study.db')

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

def init_db():
    conn = get_db()
    conn.executescript('''
        CREATE TABLE IF NOT EXISTS subjects (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            code TEXT UNIQUE NOT NULL
        );

        CREATE TABLE IF NOT EXISTS topics (
            id INTEGER PRIMARY KEY,
            subject_id INTEGER REFERENCES subjects(id),
            name TEXT NOT NULL,
            chapter TEXT,
            description TEXT,
            key_formulas TEXT,
            difficulty INTEGER DEFAULT 3
        );

        CREATE TABLE IF NOT EXISTS questions (
            id INTEGER PRIMARY KEY,
            topic_id INTEGER REFERENCES topics(id),
            type TEXT NOT NULL,
            difficulty INTEGER DEFAULT 3,
            content TEXT NOT NULL,
            options TEXT,
            answer TEXT NOT NULL,
            solution TEXT,
            source TEXT,
            points INTEGER DEFAULT 5
        );

        CREATE TABLE IF NOT EXISTS attempts (
            id INTEGER PRIMARY KEY,
            question_id INTEGER REFERENCES questions(id),
            user_answer TEXT,
            is_correct INTEGER,
            time_spent INTEGER,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS exam_sessions (
            id INTEGER PRIMARY KEY,
            subject_id INTEGER REFERENCES subjects(id),
            total_score INTEGER,
            earned_score INTEGER,
            duration INTEGER,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS wrong_book (
            id INTEGER PRIMARY KEY,
            question_id INTEGER REFERENCES questions(id),
            attempt_id INTEGER REFERENCES attempts(id),
            mastered INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    ''')
    conn.commit()
    conn.close()

def query_db(sql, args=(), one=False):
    conn = get_db()
    cur = conn.execute(sql, args)
    rv = cur.fetchall()
    conn.close()
    return (rv[0] if rv else None) if one else rv

def execute_db(sql, args=()):
    conn = get_db()
    cur = conn.execute(sql, args)
    conn.commit()
    lastid = cur.lastrowid
    conn.close()
    return lastid

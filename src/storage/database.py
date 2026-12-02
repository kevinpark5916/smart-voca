#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# 2026-10-21 - SmartVoca - SQLite 연결과 테이블 생성 (DR-02, FR-07)
# 파일 위치: src/storage/database.py
import sqlite3
from pathlib import Path

# 각 항목은 하나의 SQL 문이다. 문 안에는 빈 줄을 넣지 않는다 (CLAUDE.md 규칙 4).
SCHEMA_STATEMENTS = (
    """CREATE TABLE IF NOT EXISTS word (
    id INTEGER PRIMARY KEY,
    word TEXT NOT NULL UNIQUE,
    pos TEXT NOT NULL,
    meaning TEXT NOT NULL,
    example TEXT NOT NULL,
    level INTEGER NOT NULL
)""",
    """CREATE TABLE IF NOT EXISTS study_session (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day_no INTEGER NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT
)""",
    """CREATE TABLE IF NOT EXISTS study_record (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL REFERENCES study_session(id),
    word_id INTEGER NOT NULL REFERENCES word(id),
    position INTEGER NOT NULL,
    kind TEXT NOT NULL,
    result TEXT,
    recorded_at TEXT
)""",
    """CREATE TABLE IF NOT EXISTS quiz_session (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    direction TEXT NOT NULL,
    question_type TEXT NOT NULL,
    total INTEGER NOT NULL
)""",
    """CREATE TABLE IF NOT EXISTS quiz_answer (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_session_id INTEGER NOT NULL REFERENCES quiz_session(id),
    word_id INTEGER NOT NULL REFERENCES word(id),
    direction TEXT NOT NULL,
    question_type TEXT NOT NULL,
    prompt TEXT NOT NULL,
    expected TEXT NOT NULL,
    user_answer TEXT NOT NULL,
    is_correct INTEGER NOT NULL,
    answered_at TEXT NOT NULL
)""",
    "CREATE INDEX IF NOT EXISTS idx_quiz_answer_word ON quiz_answer(word_id)",
    "CREATE INDEX IF NOT EXISTS idx_study_record_session ON study_record(session_id)",
)


def _migrate_to_v1(connection: sqlite3.Connection) -> None:
    """대소문자만 다른 중복 단어를 DB에서도 막는다 (VOCA-FR-001, 데이터 설계 DI-02).
    서비스 계층은 이미 대소문자를 무시하므로, 기존 데이터에 중복이 있으면 스키마를 바꾸지 않고 멈춘다."""
    duplicates = connection.execute(
        "SELECT lower(word) FROM word GROUP BY lower(word) HAVING COUNT(*) > 1"
    ).fetchall()
    if duplicates:
        names = ", ".join(row[0] for row in duplicates[:10])
        raise RuntimeError(f"대소문자만 다른 중복 단어가 있어 스키마를 바꿀 수 없습니다: {names}")
    connection.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_word_lower ON word(lower(word))")


def _migrate_to_v2(connection: sqlite3.Connection) -> None:
    """예문 한국어 해석 칸을 추가한다. 기존 단어는 빈 해석으로 시작한다 (2026-12-02)."""
    connection.execute("ALTER TABLE word ADD COLUMN example_ko TEXT NOT NULL DEFAULT ''")


# 스키마 버전 번호 -> 그 버전으로 올리는 함수. 번호는 1부터 연속으로 쓴다.
MIGRATIONS = {1: _migrate_to_v1, 2: _migrate_to_v2}
LATEST_SCHEMA_VERSION = max(MIGRATIONS)


class Database:
    """SQLite 연결을 열고 테이블을 만든다. 나머지 저장소 클래스가 이 연결을 공유한다."""

    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(path)
        self.connection.row_factory = sqlite3.Row
        self.connection.execute("PRAGMA foreign_keys = ON")
        self._create_schema()

    def _create_schema(self) -> None:
        """테이블과 인덱스가 없으면 만든다. 이미 있으면 그대로 둔다. 그 다음 스키마 버전을 맞춘다."""
        for statement in SCHEMA_STATEMENTS:
            self.connection.execute(statement)
        self.connection.commit()
        self._migrate()

    def schema_version(self) -> int:
        return self.connection.execute("PRAGMA user_version").fetchone()[0]

    def _migrate(self) -> None:
        """현재 버전 다음부터 최신 버전까지 하나씩 올린다. 각 단계는 트랜잭션 하나로 묶는다.
        중간에 실패하면 그 단계는 되돌아가고 user_version은 올라가지 않는다."""
        for version in range(self.schema_version() + 1, LATEST_SCHEMA_VERSION + 1):
            with self.connection:
                MIGRATIONS[version](self.connection)
                self.connection.execute(f"PRAGMA user_version = {int(version)}")

    def close(self) -> None:
        self.connection.close()

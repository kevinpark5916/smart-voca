#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# 2026-12-02 - SmartVoca - DB 스키마 버전 테스트: 새 DB, 기존 DB 승급, 중복이 있을 때 중단 (VOCA-NFR-003, DI-02)
# 파일 위치: tests/test_db_migration.py
import sqlite3

import pytest

from storage.database import LATEST_SCHEMA_VERSION, SCHEMA_STATEMENTS, Database


def make_legacy_db(path, words):
    """버전 0(마이그레이션 전) 상태의 DB를 만든다. 단어 목록은 (id, 영단어) 튜플."""
    connection = sqlite3.connect(path)
    for statement in SCHEMA_STATEMENTS:
        connection.execute(statement)
    for word_id, text in words:
        connection.execute(
            "INSERT INTO word (id, word, pos, meaning, example, level) VALUES (?, ?, 'n.', '뜻', 'ex', 1)",
            (word_id, text),
        )
    connection.commit()
    connection.close()


def test_new_database_gets_latest_version_and_case_insensitive_unique(tmp_path):
    database = Database(tmp_path / "new.db")
    assert database.schema_version() == LATEST_SCHEMA_VERSION
    database.connection.execute(
        "INSERT INTO word (id, word, pos, meaning, example, level) VALUES (1, 'Apple', 'n.', '사과', 'ex', 1)"
    )
    with pytest.raises(sqlite3.IntegrityError):
        database.connection.execute(
            "INSERT INTO word (id, word, pos, meaning, example, level) VALUES (2, 'apple', 'n.', '사과', 'ex', 1)"
        )
    database.close()


def test_legacy_database_is_upgraded_and_keeps_rows(tmp_path):
    path = tmp_path / "legacy.db"
    make_legacy_db(path, [(1, "run"), (2, "walk")])
    database = Database(path)
    assert database.schema_version() == LATEST_SCHEMA_VERSION
    assert database.connection.execute("SELECT COUNT(*) FROM word").fetchone()[0] == 2
    database.close()


def test_migration_stops_when_case_duplicates_exist(tmp_path):
    path = tmp_path / "dirty.db"
    make_legacy_db(path, [(1, "Apple"), (2, "apple")])
    with pytest.raises(RuntimeError, match="중복"):
        Database(path)
    connection = sqlite3.connect(path)
    version = connection.execute("PRAGMA user_version").fetchone()[0]
    rows = connection.execute("SELECT COUNT(*) FROM word").fetchone()[0]
    connection.close()
    assert version == 0  # 실패한 단계는 버전을 올리지 않는다
    assert rows == 2  # 데이터는 그대로다

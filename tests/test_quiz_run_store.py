#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# 2026-12-02 - SmartVoca - 웹 시험 메모리 정리 테스트: 완료된 시험은 최근 몇 개만 남기고, 진행 중인 시험은 지우지 않는다
# 파일 위치: tests/test_quiz_run_store.py
from dataclasses import dataclass

from web.api_quiz import KEEP_FINISHED_RUNS, store_run


@dataclass
class FakeRun:
    session_id: int
    is_finished: bool


def test_finished_runs_are_capped():
    runs: dict = {}
    for session_id in range(1, 40):
        store_run(runs, FakeRun(session_id, is_finished=True))
    assert len(runs) <= KEEP_FINISHED_RUNS
    assert 39 in runs  # 가장 최근 시험은 남아 있어야 한다 (틀린 단어 재시험에 필요)


def test_in_progress_runs_are_never_dropped():
    runs: dict = {}
    store_run(runs, FakeRun(1, is_finished=False))
    for session_id in range(2, 30):
        store_run(runs, FakeRun(session_id, is_finished=True))
    assert 1 in runs  # 아직 끝나지 않은 시험은 남는다


def test_recent_finished_run_stays_available_for_retry():
    runs: dict = {}
    for session_id in range(1, 25):
        store_run(runs, FakeRun(session_id, is_finished=True))
    newest = max(runs)
    assert runs[newest].is_finished

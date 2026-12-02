#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# 2026-10-21 - SmartVoca - 암기 흐름 조율 서비스: 세션 시작·이어 하기·답 기록 (FR-03, FR-04)
# 파일 위치: src/services/study_service.py
from dataclasses import dataclass
from datetime import datetime
from typing import Callable

from config.settings import Settings
from models.word import Word
from storage.study_repository import RESULT_REPEAT, StudyRepository
from storage.word_repository import WordRepository
from study.study_plan import build_day_plan


@dataclass(frozen=True)
class StudyCard:
    """화면에 보여 줄 카드 한 장."""

    record_id: int
    word: Word
    kind: str  # 'new' 또는 'review'
    result: str | None  # None이면 아직 답하지 않음


@dataclass(frozen=True)
class StudySession:
    """오늘(N일차) 암기 세션의 현재 상태."""

    session_id: int
    day_no: int
    cards: tuple[StudyCard, ...]

    @property
    def is_finished(self) -> bool:
        return all(card.result is not None for card in self.cards)

    @property
    def answered_count(self) -> int:
        return sum(1 for card in self.cards if card.result is not None)

    def next_pending_index(self) -> int | None:
        """아직 답하지 않은 첫 카드의 위치. 다 끝났으면 None."""
        for index, card in enumerate(self.cards):
            if card.result is None:
                return index
        return None

    def can_repeat(self, card: StudyCard) -> bool:
        """'오늘 한 번 더'를 쓸 수 있는지. 아직 답하지 않은 카드이고, 같은 단어를 이 세션에서 아직 한 번 더 보내지 않았을 때만 True."""
        if card.result is not None:
            return False
        return not any(
            other.word.id == card.word.id and other.result == RESULT_REPEAT for other in self.cards
        )


class StudyService:
    """암기 세션의 시작, 이어 하기, 답 기록을 한곳에서 처리한다."""

    def __init__(
        self,
        words: WordRepository,
        study: StudyRepository,
        settings_provider: Callable[[], Settings],
        wrong_word_provider: Callable[[], list[int]] | None = None,
    ):
        self._words = words
        self._study = study
        self._settings_provider = settings_provider
        # 자주 틀린 단어 id 목록 (오답률 높은 순). 복습 단어가 부족할 때 섞는다 (VOCA-FR-013)
        self._wrong_word_provider = wrong_word_provider

    def start_or_resume(self, now: datetime) -> StudySession | None:
        """끝나지 않은 세션이 있으면 이어 하고, 없으면 다음 일차를 새로 만든다.

        모든 단어를 다 외웠으면 None을 돌려준다.
        """
        unfinished = self._study.find_unfinished_session()
        if unfinished:
            session_id, day_no = unfinished
            return self.load(session_id, day_no)

        all_words = self._words.list_all()
        if not all_words:
            return None
        settings = self._settings_provider()
        day_no = self._study.last_day_no() + 1
        if (day_no - 1) * settings.daily_new_count >= len(all_words):
            return None

        previous_session_id = self._study.last_finished_session_id()
        review_ids = self._study.again_word_ids(previous_session_id) if previous_session_id else []
        wrong_ids = self._wrong_word_provider() if self._wrong_word_provider else []
        plan = build_day_plan(all_words, day_no, settings, review_ids, wrong_ids)
        session_id = self._study.create_session(
            day_no, [(item.word.id, item.kind) for item in plan], now
        )
        return self.load(session_id, day_no)

    def answer(self, session: StudySession, record_id: int, result: str, now: datetime) -> StudySession:
        """현재 카드에 답을 기록하고 갱신된 세션을 돌려준다. 마지막 카드면 세션을 끝낸다.

        '오늘 한 번 더'(repeat)는 응답을 기록한 뒤 같은 단어 카드를 세션 맨 끝에 복사해 둔다.
        복사본이 남아 있으므로 세션은 끝나지 않는다.
        """
        card = next((item for item in session.cards if item.record_id == record_id), None)
        if card is None:
            raise ValueError("세션에 없는 카드입니다")
        if result == RESULT_REPEAT and not session.can_repeat(card):
            raise ValueError("이 단어는 오늘 이미 한 번 더 보내서 사용할 수 없습니다")
        self._study.set_result(record_id, result, now)
        if result == RESULT_REPEAT:
            self._study.append_copy(session.session_id, card.word.id, card.kind)
        updated = self.load(session.session_id, session.day_no)
        if updated.is_finished:
            self._study.finish_session(session.session_id, now)
        return updated

    def discard(self, session: StudySession) -> None:
        """진행 중인 세션을 버린다. 끝난 세션은 학습 기록이므로 지우지 않는다."""
        if session.is_finished:
            raise ValueError("끝난 세션은 초기화할 수 없습니다")
        self._study.delete_session(session.session_id)

    def undo_last(self, session: StudySession) -> StudySession:
        """가장 마지막으로 답한 카드의 응답을 지운다. 끝난 세션이었으면 다시 연다.

        '오늘 한 번 더'였다면 그때 추가된 복사본 카드도 함께 지운다.
        화면에 보이는 세션은 항상 가장 최근 세션이므로, 이 함수는 현재 세션 안에서만 동작한다.
        """
        answered = [card for card in session.cards if card.result is not None]
        if not answered:
            return session
        last = answered[-1]
        if last.result == RESULT_REPEAT:
            self._study.delete_pending_copy(session.session_id, last.word.id, last.record_id)
        self._study.clear_result(last.record_id)
        self._study.reopen_session(session.session_id)
        return self.load(session.session_id, session.day_no)

    def load(self, session_id: int, day_no: int) -> StudySession:
        records = self._study.get_records(session_id)
        words_by_id = self._words.get_by_ids([record.word_id for record in records])
        cards = tuple(
            StudyCard(
                record_id=record.record_id,
                word=words_by_id[record.word_id],
                kind=record.kind,
                result=record.result,
            )
            for record in records
        )
        return StudySession(session_id=session_id, day_no=day_no, cards=cards)

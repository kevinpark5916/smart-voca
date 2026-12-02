# 2026-12-02 - SmartVoca - 예문 한국어 해석 칸: 마이그레이션, 빈 값으로 덮어쓰지 않기, CSV 왕복
# 파일 위치: tests/test_example_ko.py
from pathlib import Path

from models.word import Word
from storage.database import Database
from storage.word_csv import load_words_from_csv, save_words_to_csv
from storage.word_repository import WordRepository


def make_word(word_id: int, example_ko: str = "") -> Word:
    return Word(
        id=word_id,
        word="apple",
        pos="n.",
        meaning="사과",
        example="An apple a day.",
        level=1,
        example_ko=example_ko,
    )


def test_schema_is_upgraded_to_version_2(tmp_path):
    database = Database(tmp_path / "ko.db")
    assert database.schema_version() == 2
    database.close()


def test_blank_translation_does_not_erase_existing_one(tmp_path):
    database = Database(tmp_path / "ko.db")
    repository = WordRepository(database)
    repository.upsert_many([make_word(1, "하루에 사과 한 개.")])

    # CSV 재가져오기처럼 해석이 빈 값으로 들어와도 기존 해석은 남는다
    repository.upsert_many([make_word(1, "")])
    assert repository.get_by_id(1).example_ko == "하루에 사과 한 개."

    # 편집 화면에서 해석을 비워 두고 저장해도 기존 해석은 남는다
    repository.update_word(make_word(1, ""))
    assert repository.get_by_id(1).example_ko == "하루에 사과 한 개."

    # 새 값을 넣으면 바뀐다
    repository.update_word(make_word(1, "새 해석"))
    assert repository.get_by_id(1).example_ko == "새 해석"
    database.close()


def test_csv_round_trip_keeps_translation(tmp_path):
    path = Path(tmp_path) / "words.csv"
    save_words_to_csv(path, [make_word(1, "하루에 사과 한 개.")])
    words, errors = load_words_from_csv(path)
    assert errors == []
    assert words[0].example_ko == "하루에 사과 한 개."


def test_csv_without_translation_column_still_loads(tmp_path):
    path = Path(tmp_path) / "old.csv"
    path.write_text("id,word,pos,meaning,example,level\n1,apple,n.,사과,An apple a day.,1\n", encoding="utf-8")
    words, errors = load_words_from_csv(path)
    assert errors == []
    assert words[0].example_ko == ""

from kinetype.modules.keystrokes.typos import count_typos, max_typos_for


def test_count_typos_is_levenshtein() -> None:
    assert count_typos("the quick", "the quick") == 0
    assert count_typos("teh quick", "the quick") == 2


def test_count_typos_counts_insertions_and_deletions() -> None:
    assert count_typos("", "abc") == 3
    assert count_typos("abc", "") == 3
    assert count_typos("kitten", "sitting") == 3


def test_max_typos_for_fifty_characters_is_five() -> None:
    assert max_typos_for("x" * 50, 0.10) == 5


def test_max_typos_for_short_sentence_is_at_least_one() -> None:
    assert max_typos_for("hi", 0.10) == 1

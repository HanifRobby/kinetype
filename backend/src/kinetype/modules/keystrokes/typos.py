def count_typos(typed: str, expected: str) -> int:
    previous_row = list(range(len(expected) + 1))

    for typed_index, typed_char in enumerate(typed, start=1):
        current_row = [typed_index]
        for expected_index, expected_char in enumerate(expected, start=1):
            current_row.append(
                min(
                    previous_row[expected_index] + 1,
                    current_row[expected_index - 1] + 1,
                    previous_row[expected_index - 1] + (typed_char != expected_char),
                )
            )
        previous_row = current_row

    return previous_row[-1]


def max_typos_for(sentence: str, ratio: float) -> int:
    return max(1, round(len(sentence) * ratio))


TYPO_RATIO = 0.10

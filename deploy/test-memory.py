import json
import subprocess
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "backend" / "tests"))

from typing_factory import typed_events_for

sys.path.insert(0, str(Path(__file__).parents[1] / "backend" / "src"))

from kinetype.modules.identity.consent import CONSENT_VERSION

STORED_CHECKS = 2000
ACCOUNTS = ("memory", "memory_two", "memory_three")
BASE, INVITE_CODE, *PSQL = sys.argv[1:]

STORE_CHECKS = f"""
UPDATE samples SET created_at = now() - interval '9 days' WHERE purpose = 'enroll';
UPDATE attempts SET created_at = now() - interval '2 days';
WITH copies AS (
    INSERT INTO samples (user_id, sentence_id, purpose, typed_text, events, created_at)
    SELECT user_id, sentence_id, purpose, typed_text, events, now() - interval '2 days'
    FROM samples, generate_series(2, {STORED_CHECKS})
    WHERE purpose = 'challenge'
    RETURNING id, user_id
)
INSERT INTO attempts (user_id, sample_id, score, threshold, accepted, label, details, created_at)
SELECT user_id, copies.id, score, threshold, accepted, label, details, created_at
FROM attempts JOIN copies USING (user_id);
"""


def call(path, cookie="", body=None):
    headers = {"Cookie": cookie, "Content-Type": "application/json"}
    data = None if body is None else json.dumps(body).encode()
    request = urllib.request.Request(BASE + path, data, headers)
    try:
        with urllib.request.urlopen(request, timeout=90) as response:
            new_cookie = (response.headers["Set-Cookie"] or cookie).split(";")[0]
            return response.status, json.load(response), new_cookie
    except urllib.error.HTTPError as error:
        return error.code, json.load(error), cookie


def typed(step, seed, extra_keys=False):
    text = step["text"]
    events = typed_events_for(text, 120, seed)
    start = events[-1]["up"] + 10
    if extra_keys:
        events += [
            {"code": "X" * 32, "key": "Y" * 32, "down": down, "up": down + 1.23456}
            for index in range(3 * len(text) + 20 - len(events))
            for down in [start + index * 300.123]
        ]

    return {"sentence_id": step["sentence_id"], "typed_text": text, "events": events}


def check(cookie, seed, extra_keys=False):
    _, step, cookie = call("/api/someone-else", cookie)
    return call("/api/someone-else", cookie, typed(step, seed, extra_keys))


def signed_in(username):
    account = {
        "username": username,
        "password": "correct horse battery",
        "invite_code": INVITE_CODE,
        "consent_version": CONSENT_VERSION,
    }
    status, answer, cookie = call("/api/register", body=account)
    assert status == 201, answer

    for seed in range(5):
        _, step, cookie = call("/api/enroll/next", cookie)
        status, answer, cookie = call("/api/enroll", cookie, typed(step, seed))
        assert status == 200, answer

    status, answer, cookie = check(cookie, 5, extra_keys=True)
    assert status == 200 and answer["result"], answer
    return cookie


def signed_in_with_history():
    cookies = [signed_in(username) for username in ACCOUNTS]
    subprocess.run([*PSQL, "-v", "ON_ERROR_STOP=1"], input=STORE_CHECKS, text=True, check=True)
    return cookies


def main():
    cookies = signed_in_with_history()
    cookie = cookies[0]

    with ThreadPoolExecutor() as pool:
        exports = [pool.submit(call, "/api/export.json", cookie) for _ in range(3)]
        checks = [pool.submit(check, own, seed) for seed, own in enumerate(cookies, 10)]
        finished = [export.result() for export in exports]
        assert [job.result()[0] for job in checks] == [200] * 3

    statuses = [status for status, *_ in finished]
    assert 200 in statuses and set(statuses) <= {200, 429}, statuses
    assert all(
        len(data["attempts"]) >= STORED_CHECKS for status, data, _ in finished if status == 200
    )

    with ThreadPoolExecutor() as pool:
        replay = pool.submit(call, "/api/lab/replay", cookie, {})
        checks = [pool.submit(check, own, seed) for seed, own in enumerate(cookies, 20)]
        assert replay.result()[0] == 200
        assert [job.result()[0] for job in checks] == [200] * 3

    print(f"exports {statuses}, replay and checks answered with {STORED_CHECKS} stored checks")


main()

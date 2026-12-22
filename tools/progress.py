"""A tiny, file-backed progress store shared by local browsers."""
import json
import os
import threading
import time
from build import SPELLING, read

NUMBERS = ("first", "updated", "stage", "reviews", "due")


def clean(name, record):
    now = int(time.time() * 1000)
    if (not isinstance(name, str) or not SPELLING.fullmatch(name) or len(name) > 96
            or not isinstance(record, dict) or record.get("status") not in ("seen", "learning", "known")
            or not all(type(record.get(k)) is int and record[k] >= 0 for k in NUMBERS)
            or record["stage"] > 5 or record["reviews"] > 1_000_000
            or not 0 < record["first"] <= record["updated"] <= now + 86400000
            or record["due"] >= 9 * 10**14
            or (record["status"] == "learning" and not record["due"])):
        raise ValueError("invalid progress")
    return {k: record[k] for k in ("status",) + NUMBERS}


def merge(old, new):
    """Keep this rule consistent with mergeEntry in web/core.js."""
    if not old:
        return new
    score = lambda r: (r["status"] != "seen", r["updated"])
    chosen = max((old, new), key=score)
    return dict(chosen, first=min(old["first"], new["first"]), reviews=max(old["reviews"], new["reviews"]))


class Progress:
    def __init__(self, path, words):
        self.path, self.words = path, words
        self.lock = threading.Lock()
        path.parent.mkdir(parents=True, exist_ok=True)
        # Abort on corrupt storage instead of silently replacing it.
        self.records = {}
        if path.exists():
            data = json.loads(read(path))
            if data.get("format") != "lexicon-local" or data.get("version") != 2:
                raise ValueError("Unknown progress format. Please check " + str(path))
            self.records = {w: clean(w, r) for w, r in data["records"].items()}

    def snapshot(self):
        with self.lock:
            return {w: r for w, r in self.records.items() if w in self.words}

    def update(self, obj):
        if not isinstance(obj, dict) or len(obj) > 25000:
            raise ValueError("expected a word map")
        incoming = {w: clean(w, r) for w, r in obj.items() if w in self.words}
        with self.lock:
            new = self.records.copy()
            for name, r in incoming.items():
                new[name] = merge(new.get(name), r)
            if new != self.records:
                payload = {"format": "lexicon-local", "version": 2, "records": new}
                tmp = self.path.with_suffix(".tmp")
                with tmp.open("w", encoding="utf8") as f:
                    json.dump(payload, f, ensure_ascii=False, indent=2)
                    f.flush()
                    os.fsync(f.fileno())
                tmp.replace(self.path)
                self.records = new

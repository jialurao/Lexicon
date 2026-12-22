"""Build the portable HTML or prepare the same UI for serve.py. Standard library only."""
import argparse
import base64
import json
from itertools import zip_longest
from pathlib import Path
import re
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
CATEGORIES = {"academic": "学术", "institutions": "政经", "writing": "论述", "general": "通识"}
SCRIPTS = ("core.js", "storage.js", "settings.js", "view.js", "app.js")
SPELLING = re.compile(r"[a-zé]+(?:[ -][a-zé]+)*")


def read(path):
    return path.read_text(encoding="utf-8-sig")


def load(path):
    try:
        return json.loads(read(path))
    except json.JSONDecodeError as exc:
        raise ValueError(f"{path}: {exc}") from exc


def safe_json(obj):
    # Keep data inert even when a word note includes HTML or a literal closing tag.
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")


def b64(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")


def nonempty(x):
    return isinstance(x, str) and bool(x.strip()) and "~" not in x


def validate_group(group, category, ids, words):
    def require(ok, message):
        if not ok:
            raise ValueError(message)

    def row(x, n):
        return isinstance(x, list) and len(x) == n and all(map(nonempty, x))

    gid = group["id"]
    require(nonempty(gid) and gid not in ids, "缺少或重复的组 ID " + str(gid))
    ids.add(gid)
    require(group["category"] == category, "目录和 category 不匹配")
    require(nonempty(group["topic"]) and nonempty(group["pos"]), "缺少 topic 或 pos")
    require(isinstance(group.get("distinction", ""), str), "distinction 应为用法提示文字")
    members = group["words"]
    require(isinstance(members, list) and members, "空组请删除文件")
    names = [w["word"] for w in members]
    for w in members:
        name = w["word"]
        require(isinstance(name, str) and len(name) <= 96 and SPELLING.fullmatch(name),
                f"无效的词目 {name}")
        require(name not in words, f"重复词目 {name}")
        words.add(name)
        for key in ("ipa", "zh", "en", "phrase", "source"):
            require(nonempty(w.get(key)), f"{name} 缺少 {key} 或含未替换的占位符")
        require(isinstance(w.get("note", ""), str), f"{name} note 应为文字")
        require(isinstance(w["tags"], list) and all(map(nonempty, w["tags"])), f"{name} tags 有误")
        require(isinstance(w["parts"], list) and w["parts"] and all(row(p, 2) for p in w["parts"]),
                f"{name} 每个构词部分需要形式和释义")
        require(row(w["example"], 2), f"{name} 需要双语例句")
        require(row(w["contrast"], 2) and w["contrast"][0] != name and
                all(row(p, 2) for p in w.get("extraContrasts", [])), f"{name} 对照词有误")
        extra = w.get("additional", [])
        require(isinstance(extra, list) and all(row(p, 3) for p in extra), f"{name} 额外辨析需填词、区别、搭配")
        terms = names + [p[0] for p in extra]
        require(len(set(terms)) == len(terms) and len(terms) >= 3, f"{name} 需有至少两个不重复的辨析词")
        require(w.get("kind") in (None, "context", "opposite"), f"{name} kind 应为 context 或 opposite")
        require("audio" not in w, f"{name} 音频应放在 audio 中")


def read_groups(folder=ROOT / "data"):
    ids, words = set(), set()
    bins = {cat: [] for cat in CATEGORIES}
    for p in sorted(folder.glob("*/*.json")):
        try:
            g = load(p)
            cat = p.parent.name
            validate_group(g, CATEGORIES[cat], ids, words)
            bins[cat].append(g)
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"{p}: {exc}") from exc
    if not words:
        raise ValueError("词库为空")
    groups = [g for slots in zip_longest(*bins.values()) for g in slots if g is not None]
    first = load(folder / "first.json")
    if not isinstance(first, list) or not all(map(nonempty, first)):
        raise ValueError("first.json 应为词目数组")
    return groups, [w for w in first if w in words]


def attach_audio(groups, mode, strict=False):
    files, missing = {}, []
    for g in groups:
        for w in g["words"]:
            w["audio"] = {}
            filename = w["word"].replace(" ", "_") + ".mp3"
            for accent in ("us", "gb"):
                path = ROOT / "audio" / accent / filename
                route = "/audio/" + accent + "/" + quote(filename)
                if not path.is_file() or path.stat().st_size < 400:
                    missing.append(str(path.relative_to(ROOT)))
                    continue
                files[route] = path
                w["audio"][accent] = "data:audio/mpeg;base64," + b64(path) if mode == "file" else route
    if missing:
        msg = f"缺少 {len(missing)} 段音频，尝试使用设备朗读。示例 {missing[0]}"
        if strict:
            raise ValueError(msg)
        print(msg)
    return files


def build(mode="file", strict=False, check=False):
    groups, first = read_groups()
    audio = attach_audio(groups, "pc" if check else mode, strict)
    print(f"{sum(len(g['words']) for g in groups)} words / {len(groups)} groups / {len(audio)} recordings")
    if check:
        return "", audio
    licenses = ROOT / "licenses"
    credits = read(licenses / "NOTICE.txt") + "\n".join(
        "\n- " + p.name + " -\n" + read(p) for p in sorted(licenses.iterdir()) if p.name != "NOTICE.txt" and p.is_file())
    scripts = "\n\n".join(read(WEB / s) for s in SCRIPTS)
    inserts = {
        "ICON": b64(WEB / "icon.png"),
        "STYLE": read(WEB / "style.css").replace("@@FONT@@", b64(WEB / "vendor/icons.woff2")),
        "APP": scripts.replace("LEXICON_ICONS", safe_json(load(WEB / "vendor/icons.json"))),
        "QR": read(WEB / "vendor/qrcode.js") if mode == "lan" else "",
        "DATA": safe_json(dict(mode=mode, groups=groups, first=first)),
        "LICENSE": safe_json(credits),
    }
    html = re.sub(r"@@(\w+)@@", lambda m: inserts[m[1]], read(WEB / "index.html"))
    return html, audio


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true", help="validate without writing")
    cli.add_argument("--strict-audio", action="store_true", help="fail if either MP3 is missing")
    cli.add_argument("--out", type=Path, default=ROOT / "Lexicon.html")
    args = cli.parse_args()
    try:
        html, _ = build(strict=args.strict_audio, check=args.check)
        if not args.check:
            out = args.out
            if out.suffix.lower() != ".html" or out.resolve() == (WEB / "index.html").resolve():
                raise ValueError("请使用单独的 .html 输出文件")
            tmp = out.with_suffix(".html.tmp")
            tmp.write_bytes(html.encode("utf-8"))
            tmp.replace(out)
            print("Built", out)
    except (OSError, ValueError) as exc:
        cli.error(str(exc))


if __name__ == "__main__":
    main()

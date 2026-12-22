"""Find, import or remove vocabulary records. Validate before replacing a source file."""
import argparse
import json
from pathlib import Path
import shutil
from datetime import datetime
from build import ROOT, CATEGORIES, load, read_groups, validate_group

DATA = ROOT / "data"


def files():
    for path in sorted(DATA.glob("*/*.json")):
        yield path, load(path)


def find(key):
    for path, group in files():
        for word in group["words"]:
            if word["word"] == key:
                return path, group, word
    raise ValueError("找不到单词 " + key)


def change(file, group, apply):
    # Check the proposed catalog as a whole. Never modify audio or user progress.
    ids, words = set(), set()
    for path, g in files():
        if path != file:
            validate_group(g, CATEGORIES[path.parent.name], ids, words)
    if group:
        validate_group(group, CATEGORIES[file.parent.name], ids, words)
    if not words:
        raise ValueError("词库不能为空")
    print("更新后", len(words), "词", len(ids), "组")
    print(file.relative_to(ROOT))
    if not apply:
        print("仅预览。添加 --apply 后写入，完成后请重新构建。")
        return
    if file.exists():
        dest = ROOT / "local-data" / "history" / datetime.now().strftime("%Y%m%d-%H%M%S-%f")
        dest.mkdir(parents=True)
        shutil.copy2(file, dest / file.name)
        print("备份", dest / file.name)
    if group:
        temp = file.with_suffix(".tmp")
        temp.write_bytes((json.dumps(group, ensure_ascii=False, indent=2) + "\n").encode())
        temp.replace(file)
    else:
        file.unlink()
    print("已保存。请核对该组 distinction 中提到的单词，按需修改后再构建。")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    commands = p.add_subparsers(dest="action", required=True)
    commands.add_parser("stats")
    commands.add_parser("find").add_argument("word")
    delete = commands.add_parser("remove", help="remove a headword, preserve it as a comparison")
    delete.add_argument("word")
    delete.add_argument("--apply", action="store_true")
    add = commands.add_parser("add", help="import one JSON word object into an existing group")
    add.add_argument("group_id")
    add.add_argument("word_file", type=Path)
    add.add_argument("--apply", action="store_true")
    args = p.parse_args()
    try:
        groups, _ = read_groups()
        if args.action == "stats":
            for category in CATEGORIES.values():
                gs = [g for g in groups if g["category"] == category]
                print(category, len(gs), "组", sum(len(g["words"]) for g in gs), "词")
            print("合计", len(groups), "组", sum(len(g["words"]) for g in groups), "词")
        elif args.action == "find":
            path, group, entry = find(args.word.strip().lower())
            print(path.relative_to(ROOT), group["id"], group["topic"])
            print(json.dumps(entry, ensure_ascii=False, indent=2))
        elif args.action == "remove":
            path, group, w = find(args.word.strip().lower())
            group["words"].remove(w)
            # Keep the group's prose and the comparison list consistent after demotion.
            for member in group["words"]:
                extra = member.setdefault("additional", [])
                extra.append([w["word"], w["zh"], w["phrase"]])
            change(path, group if group["words"] else None, args.apply)
        else:
            entry = load(args.word_file)
            pair = next(((f, g) for f, g in files() if g["id"] == args.group_id), None)
            if not pair:
                raise ValueError("找不到该辨析组")
            path, group = pair
            for w in group["words"]:
                if "additional" in w:
                    w["additional"] = [a for a in w["additional"] if a[0] != entry["word"]]
            group["words"].append(entry)
            change(path, group, args.apply)
    except (ValueError, OSError, KeyError, TypeError) as exc:
        p.error(str(exc))


if __name__ == "__main__":
    main()

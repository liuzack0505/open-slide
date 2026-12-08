#!/usr/bin/env python3
import glob
import json
import mmap
import os
import re
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone

TEXT_LIMIT = 1500
OUTPUT_LINES = 15
OUTPUT_CHARS = 1200
HOME = os.path.expanduser("~")
TAIL_BYTES = 1024 * 1024
HEAD_BYTES = 256 * 1024
MAX_SESSIONS = 200
ABS_RE = re.compile(r"(?<![\w.~/:-])(~/[\w.@+-]+(?:/[\w.@+-]*)*|/[\w.@+-]+(?:/[\w.@+-]*)*)")
REL_RE = re.compile(r"(?<![\w.~/:$@-])((?:\.\.?/)?[\w.@+-]+(?:/[\w.@+-]+)+/?)")
CD_RE = re.compile(r"(?:^|[;&|(]\s*)cd\s+([^\s;&|)]+)")
SKIP_ROOTS = ("/dev", "/proc", "/sys", "/usr", "/bin", "/sbin", "/etc", "/lib", os.path.expanduser("~/.claude"))
WRITE_TOOLS = {"Write", "Edit", "MultiEdit", "NotebookEdit"}
READ_TOOLS = {"Read", "Glob", "Grep", "LS"}


def find_session(ref):
    if ref.endswith(".jsonl") and os.path.isfile(os.path.expanduser(ref)):
        return os.path.expanduser(ref)
    matches = glob.glob(os.path.join(HOME, f".claude/projects/*/{ref}.jsonl"))
    return matches[0] if matches else None


def session_id(path):
    return os.path.basename(path)[:-6]


def tail_lines(path):
    size = os.path.getsize(path)
    with open(path, "rb") as fh:
        fh.seek(max(0, size - TAIL_BYTES))
        return fh.read().splitlines()


def last_record(path, marker, key):
    # A rename can sit anywhere in a transcript of hundreds of MB; searching the
    # mapped file from its end finds the latest one without reading every line.
    # Text quoted inside a message is escaped (\"custom-title\"), so it never matches.
    with open(path, "rb") as fh:
        try:
            data = mmap.mmap(fh.fileno(), 0, access=mmap.ACCESS_READ)
        except ValueError:
            return None
        with data:
            end = len(data)
            while True:
                at = data.rfind(marker, 0, end)
                if at < 0:
                    return None
                start = data.rfind(b"\n", 0, at) + 1
                stop = data.find(b"\n", at)
                for record in parse_lines([data[start : stop if stop >= 0 else len(data)]]):
                    if record.get(key):
                        return record[key]
                end = start


def session_title(path):
    # The order `claude --resume` uses: Claude Code keeps the user's own name in
    # a file beside the session, and its auto title never replaces that name.
    try:
        with open(os.path.join(path[:-6], "custom-title.json"), encoding="utf-8") as fh:
            named = json.load(fh)
        if isinstance(named, dict) and named.get("customTitle"):
            return named["customTitle"]
    except (OSError, ValueError):
        pass
    return last_record(path, b'"custom-title"', "customTitle") or last_record(
        path, b'"ai-title"', "aiTitle"
    )


def parse_lines(lines):
    for line in lines:
        try:
            record = json.loads(line)
        except ValueError:
            continue
        if isinstance(record, dict):
            yield record


def records(path):
    with open(path, "rb") as fh:
        yield from parse_lines(fh)


def text_of(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            if isinstance(block, dict) and block.get("type") == "text":
                parts.append(block.get("text", ""))
            elif isinstance(block, str):
                parts.append(block)
        return "\n".join(parts)
    return ""


def user_prompt(record):
    if record.get("type") != "user":
        return None
    content = (record.get("message") or {}).get("content")
    if isinstance(content, list) and any(
        isinstance(b, dict) and b.get("type") == "tool_result" for b in content
    ):
        return None
    text = text_of(content).strip()
    return text if text and not text.startswith("<") else None


def clip(text, limit=TEXT_LIMIT):
    text = text.strip()
    return text if len(text) <= limit else text[:limit] + " …"


def one_line(text, limit=300):
    return clip(" ⏎ ".join(line.strip() for line in text.strip().splitlines()), limit)


def last_output_lines(text):
    lines = text.strip().splitlines()
    out = "\n".join(lines[-OUTPUT_LINES:])
    return out[-OUTPUT_CHARS:]


ISO_RE = re.compile(r"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6})\d*)?(Z|([+-])(\d\d):?(\d\d))?$")


def stamp(value):
    # Parsed by hand: datetime.fromisoformat arrived in Python 3.7, and the
    # worker promises any 3.x.
    m = ISO_RE.match(value or "")
    if not m:
        return None
    when = datetime.strptime(m.group(1), "%Y-%m-%dT%H:%M:%S")
    when = when.replace(microsecond=int((m.group(2) or "0").ljust(6, "0")))
    if not m.group(3):
        return when
    offset = 0
    if m.group(4):
        offset = (int(m.group(5)) * 60 + int(m.group(6))) * (1 if m.group(4) == "+" else -1)
    return when.replace(tzinfo=timezone(timedelta(minutes=offset)))


def hhmm(value):
    when = stamp(value)
    return when.strftime("%m-%d %H:%M") if when else "--"


class Digest:
    def __init__(self):
        self.timeline = []
        self.prompts = []
        self.written = Counter()
        self.read = Counter()
        self.places = Counter()
        self.runs = []
        self.failures = []
        self.pending = {}
        self.cwd = None
        self.first = None
        self.last = None

    def touch(self, path, counter, cwd):
        if not path or not isinstance(path, str):
            return
        path = os.path.expanduser(path)
        if not os.path.isabs(path):
            if not cwd:
                return
            path = os.path.join(cwd, path)
        path = os.path.normpath(path)
        if any(path == root or path.startswith(root + "/") for root in SKIP_ROOTS):
            return
        counter[path] += 1
        self.places[path] += 1

    def add(self, record, who):
        ts = record.get("timestamp")
        if ts:
            self.first = min(self.first or ts, ts)
            self.last = max(self.last or ts, ts)
        kind = record.get("type")
        message = record.get("message") or {}
        content = message.get("content")
        if kind == "user":
            self.cwd = self.cwd or record.get("cwd")
            if isinstance(content, list) and any(
                isinstance(b, dict) and b.get("type") == "tool_result" for b in content
            ):
                for block in content:
                    if isinstance(block, dict) and block.get("type") == "tool_result":
                        self.result(block, ts, who)
                return
            text = user_prompt(record)
            if text and who == "main":
                self.prompts.append((ts, clip(text, 300)))
                self.timeline.append((ts, f"[{hhmm(ts)}] USER: {clip(text)}"))
        elif kind == "assistant" and isinstance(content, list):
            for block in content:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text" and block.get("text", "").strip():
                    label = "CLAUDE" if who == "main" else f"AGENT {who}"
                    self.timeline.append((ts, f"[{hhmm(ts)}] {label}: {clip(block['text'])}"))
                elif block.get("type") == "tool_use":
                    self.tool(block, ts, record.get("cwd"))

    def tool(self, block, ts, cwd):
        name = block.get("name", "")
        args = block.get("input") or {}
        self.pending[block.get("id")] = (name, args, ts)
        if name in WRITE_TOOLS:
            self.touch(args.get("file_path") or args.get("notebook_path"), self.written, cwd)
            self.timeline.append(
                (ts, f"[{hhmm(ts)}] WROTE {args.get('file_path') or args.get('notebook_path')}")
            )
        elif name in READ_TOOLS:
            self.touch(args.get("file_path") or args.get("path"), self.read, cwd)
        elif name == "Bash":
            command = args.get("command", "")
            moved = CD_RE.findall(command)
            base = os.path.join(cwd, os.path.expanduser(moved[-1])) if moved and cwd else cwd
            for path in set(ABS_RE.findall(command)) | set(moved):
                self.touch(path, self.read, cwd)
            for path in set(REL_RE.findall(command)) - set(moved):
                self.touch(path, self.read, base)

    def result(self, block, ts, who):
        name, args, started = self.pending.pop(block.get("tool_use_id"), (None, {}, None))
        if name != "Bash":
            return
        command = args.get("command", "")
        output = text_of(block.get("content"))
        begin, end = stamp(started), stamp(ts)
        seconds = (end - begin).total_seconds() if begin and end else None
        if seconds is not None:
            self.runs.append((seconds, command, started))
        took = f" ({seconds / 60:.1f} min)" if seconds and seconds >= 60 else ""
        failed = block.get("is_error")
        if failed:
            self.failures.append((started, command, last_output_lines(output)))
        mark = "FAILED " if failed else ""
        entry = f"[{hhmm(started)}] {mark}$ {clip(command, 600)}{took}"
        if output.strip():
            entry += "\n    " + last_output_lines(output).replace("\n", "\n    ")
        self.timeline.append((started or ts, entry))


def continued_in(path):
    linked = [line for line in tail_lines(path) if b'"continued-in"' in line]
    for record in parse_lines(reversed(linked)):
        if record.get("continuedInSessionId"):
            return record["continuedInSessionId"]
    return None


def chain(path):
    # Claude Code links only forward, from the old session to the new one, so
    # the sessions before the picked one are found by scanning its neighbours.
    earlier = {}
    for other in glob.glob(os.path.join(os.path.dirname(path), "*.jsonl")):
        if other != path:
            nxt = continued_in(other)
            if nxt:
                earlier[nxt] = other
    first, seen = path, {path}
    while session_id(first) in earlier and earlier[session_id(first)] not in seen:
        first = earlier[session_id(first)]
        seen.add(first)
    order, current = [], first
    while current and current not in order:
        order.append(current)
        nxt = continued_in(current)
        current = find_session(nxt) if nxt else None
    return order


def folder_of(path, cache):
    if path not in cache:
        parent = os.path.dirname(path)
        cache[path] = path if os.path.isdir(path) else parent if os.path.isdir(parent) else None
    return cache[path]


def write(digest, sessions, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    lines = ["# Session digest", ""]
    for path in sessions:
        lines.append(f"- {session_id(path)}: {session_title(path) or 'untitled'} ({os.path.getsize(path) / 1e6:.1f} MB)")
    lines += [
        f"Start folder: {digest.cwd or 'unknown'}",
        f"Time: {digest.first or '?'} → {digest.last or '?'}",
        "",
        "## Folders touched (most first)",
    ]
    found, cache = Counter(), {}
    for path, n in digest.places.items():
        folder = folder_of(path, cache)
        if folder and folder.count("/") > 1 and folder != HOME:
            found[folder] += n
    folders = found.most_common()
    lines += [f"- {folder} ({n})" for folder, n in folders[:40]] or ["- none"]
    lines += ["", "## Files written (missing ones were moved or deleted since)"]
    written = [p for p, _ in digest.written.most_common(80)]
    lines += [f"- {p}{'' if os.path.exists(p) else ' (missing now)'}" for p in written] or ["- none"]
    lines += ["", "## Longest commands"]
    for seconds, command, started in sorted(digest.runs, reverse=True)[:15]:
        lines.append(f"- {seconds / 60:.1f} min at {hhmm(started)}: `{one_line(command)}`")
    lines += ["", "## Failed commands"]
    for started, command, output in digest.failures[-30:]:
        lines.append(f"- {hhmm(started)}: `{one_line(command)}` → {one_line(output)}")
    if not digest.failures:
        lines.append("- none")
    lines += ["", "## User prompts"]
    lines += [f"- [{hhmm(ts)}] {text}" for ts, text in digest.prompts]
    lines += ["", "## Timeline", ""]
    lines += [entry for _, entry in sorted(digest.timeline, key=lambda e: e[0] or "")]
    target = os.path.join(out_dir, "digest.md")
    with open(target, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    return target


def list_sessions():
    paths = glob.glob(os.path.join(HOME, ".claude/projects/*/*.jsonl"))
    newest = sorted(((os.stat(p), p) for p in paths), key=lambda e: e[0].st_mtime, reverse=True)
    rows = []
    for st, path in newest[:MAX_SESSIONS]:
        with open(path, "rb") as fh:
            head = fh.read(HEAD_BYTES).splitlines()
        cwd = next((r["cwd"] for r in parse_lines(head) if r.get("type") == "user" and r.get("cwd")), None)
        rows.append({
            "id": session_id(path),
            "title": session_title(path),
            "cwd": cwd,
            "size": st.st_size,
            "modified": datetime.fromtimestamp(st.st_mtime, timezone.utc).isoformat(),
        })
    json.dump(rows, sys.stdout)


def main():
    if sys.argv[1:] == ["--list"]:
        return list_sessions()
    if len(sys.argv) != 3:
        sys.exit("usage: digest.py <session id or .jsonl> <output folder> | digest.py --list")
    first = find_session(sys.argv[1])
    if not first:
        sys.exit(f"session not found: {sys.argv[1]}")
    sessions = chain(first)
    digest = Digest()
    for path in sessions:
        for record in records(path):
            digest.add(record, "main")
        helpers = os.path.join(path[:-6], "subagents")
        for helper in sorted(glob.glob(os.path.join(helpers, "*.jsonl"))):
            name = os.path.basename(helper)[:-6].replace("agent-", "")[:8]
            for record in records(helper):
                digest.add(record, name)
    print(write(digest, sessions, os.path.expanduser(sys.argv[2])))


if __name__ == "__main__":
    main()

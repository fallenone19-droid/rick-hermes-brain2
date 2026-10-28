#!/usr/bin/env python3
"""The provenance gate (Michael's rules of 2026-10-26): what may reach a real training run.

An example passes only when
  1. every part of it carries a source tag from the allowlist (local-open-model, michael-own, objective-test-result, permissive-dataset);
     the tags of Claude, Cursor, OpenAI, Gemini or Grok text are not on the list, so an example with such a part cannot pass;
  2. none of its text repeats an 8-word run from Rick's own repo prose (comments, docstrings, markdown, commit messages): Claude Code and Cursor wrote most of it;
  3. every tool result in it is DATA (a JSON object or list), never a sentence;
  4. nothing in it looks like a secret or a private path.
A real training run reads only a data folder this gate stamped (provenance.json holds the sha256 of sft.jsonl); build_data.py never stamps, so its output is dry-run only.

  python provenance.py blocklist --repo <dir> --out <file>     # hashes of every 8-word run of the repo's prose (hashes only, no text is stored)
"""
from __future__ import annotations

import argparse
import ast
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import tokenize

GATE = "rick-provenance-v1"
ALLOWED_SOURCES = {"local-open-model", "michael-own", "objective-test-result", "permissive-dataset"}
N = 8
HERE = os.path.dirname(os.path.abspath(__file__))
WORD = re.compile(r"[a-z0-9_]+")


def _unsafe(text: str) -> bool:
    sys.path.insert(0, HERE)
    from build_data import looks_unsafe  # the one secret / private-path scan the kit already has

    return looks_unsafe(text)


def gram_hashes(text: str) -> set[str]:
    w = WORD.findall(text.lower())
    return {hashlib.sha1(" ".join(w[i : i + N]).encode()).hexdigest()[:16] for i in range(len(w) - N + 1)}


PROSE_EXT = (".md", ".txt", ".py", ".ts", ".mts", ".tsx", ".js", ".mjs", ".ps1", ".sh", ".yml", ".yaml")


def _py_prose(src: str) -> str:
    out: list[str] = []
    try:
        for tok in tokenize.generate_tokens(io.StringIO(src).readline):
            if tok.type == tokenize.COMMENT:
                out.append(tok.string.lstrip("# "))
        for node in ast.walk(ast.parse(src)):
            if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
                d = ast.get_docstring(node)
                if d:
                    out.append(d)
    except Exception:
        pass
    return "\n".join(out)


def _c_prose(src: str) -> str:
    return "\n".join(re.findall(r"//\s?(.*)", src) + re.findall(r"/\*(.*?)\*/", src, re.S))


def _hash_prose(src: str) -> str:
    """Comments of shell, PowerShell and YAML files: # lines (also trailing) and PowerShell <# ... #> blocks."""
    return "\n".join(re.findall(r"<#(.*?)#>", src, re.S) + re.findall(r"(?:^|\s)#\s?(.*)", src))


def repo_prose(repo: str) -> list[str]:
    """Comments, docstrings, markdown/text files and commit messages of the repo, as separate texts."""
    try:
        files = subprocess.run(["git", "ls-files"], cwd=repo, capture_output=True, text=True, timeout=60).stdout.split("\n")
    except Exception:
        files = []
    if not [f for f in files if f]:
        files = [os.path.relpath(os.path.join(dp, f), repo) for dp, dn, fs in os.walk(repo) if ".git" not in dp.split(os.sep) for f in fs]
    texts: list[str] = []
    for rel in files:
        if not rel or not rel.endswith(PROSE_EXT):
            continue
        try:
            src = open(os.path.join(repo, rel), encoding="utf-8", errors="replace").read()
        except OSError:
            continue
        texts.append(src if rel.endswith((".md", ".txt")) else _py_prose(src) if rel.endswith(".py") else _hash_prose(src) if rel.endswith((".ps1", ".sh", ".yml", ".yaml")) else _c_prose(src))
    try:
        texts.append(subprocess.run(["git", "log", "--format=%B", "-n", "5000"], cwd=repo, capture_output=True, text=True, timeout=120).stdout)
    except Exception:
        pass
    return texts


def build_blocklist(repo: str) -> set[str]:
    out: set[str] = set()
    for t in repo_prose(repo):
        out |= gram_hashes(t)
    return out


def load_blocklist(path: str) -> set[str]:
    with open(path, encoding="utf-8") as fh:
        return {l.strip() for l in fh if l.strip()}


def _tags(ex: dict) -> list[str] | None:
    s = ex.get("sources")
    if isinstance(s, dict):
        s = list(s.values())
    return s if isinstance(s, list) and s else None


def check_example(ex: dict, blocklist: set[str]) -> tuple[bool, str]:
    tags = _tags(ex)
    if tags is None:
        return False, "no_source_tags"
    if any(not isinstance(t, str) or t not in ALLOWED_SOURCES for t in tags):   # a list or dict as a tag is dropped, not a crash
        return False, "source_not_allowed"
    msgs = ex.get("messages")
    if not isinstance(msgs, list) or not msgs:
        return False, "no_messages"
    # Every part needs its own allowed tag: a missing one is not "fine", it is unknown.
    src = ex.get("sources")
    if isinstance(src, dict):
        needed = ["prompt", "assistant"] + (["tool_results"] if any(isinstance(m, dict) and m.get("role") == "tool" for m in msgs) else [])
        if any(src.get(k) not in ALLOWED_SOURCES for k in needed):
            return False, "missing_part_tag"
    elif len(tags) != len(msgs):
        return False, "missing_part_tag"
    own: list[str] = []
    for m in msgs:
        if not isinstance(m, dict) or m.get("role") not in ("system", "user", "assistant", "tool") or not (m.get("content") is None or isinstance(m.get("content"), str)):
            return False, "bad_message"
        text = m.get("content") or ""
        if m.get("role") == "tool":
            try:
                if not isinstance(json.loads(text), (dict, list)):
                    return False, "tool_result_not_data"
            except Exception:
                return False, "tool_result_not_data"
        own.append(text)   # tool results go through the repo-text check too: a read_file result must not carry Rick's own prose into training
        parts = [text]
        if m.get("thinking"):
            parts.append(str(m["thinking"]))
        if m.get("tool_calls"):
            parts.append(json.dumps(m["tool_calls"]))
        own.extend(parts[1:])
        if any(_unsafe(t) for t in parts):   # a secret hides in thinking or tool-call arguments as easily as in content
            return False, "looks_like_secret_or_private_path"
    if blocklist and gram_hashes("\n".join(own)) & blocklist:
        return False, "repeats_repo_text"
    return True, "ok"


def gate(examples: list[dict], blocklist: set[str]) -> tuple[list[dict], dict]:
    kept: list[dict] = []
    dropped: dict[str, int] = {}
    for ex in examples:
        ok, why = check_example(ex, blocklist)
        if ok:
            kept.append(ex)
        else:
            dropped[why] = dropped.get(why, 0) + 1
    return kept, {"gate": GATE, "seen": len(examples), "kept": len(kept), "dropped": dropped, "blocklist_size": len(blocklist)}


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def stamp(data_dir: str, report: dict, blocklist_path: str | None = None) -> None:
    """The stamp is an INTEGRITY check (the folder is the one the gate wrote and has not been edited since), not a signature: anyone with file access could write one by hand.
    It records the sha256 of the blocklist the gate used so a later reader can tell which repo text was checked against."""
    extra = {"blocklist_sha256": sha256_file(blocklist_path)} if blocklist_path else {}
    with open(os.path.join(data_dir, "provenance.json"), "w", encoding="utf-8") as fh:
        json.dump({**report, **extra, "sft_sha256": sha256_file(os.path.join(data_dir, "sft.jsonl"))}, fh, indent=1)


def verify_stamp(data_dir: str) -> tuple[bool, str]:
    """A real run needs a stamp that matches the file as it is now (an edited or swapped sft.jsonl is refused)."""
    try:
        s = json.load(open(os.path.join(data_dir, "provenance.json"), encoding="utf-8"))
        if s.get("gate") != GATE or not s.get("blocklist_size") or len(str(s.get("blocklist_sha256", ""))) != 64:
            return False, "provenance.json is not from this gate or used no repo blocklist"
        if s.get("sft_sha256") != sha256_file(os.path.join(data_dir, "sft.jsonl")):
            return False, "sft.jsonl changed after the gate stamped it"
        return True, f"stamped: {s.get('kept')} examples kept, {sum(s.get('dropped', {}).values())} dropped"
    except Exception as exc:
        return False, f"no valid provenance.json ({type(exc).__name__}): build_data.py output is dry-run only"


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["blocklist"])
    ap.add_argument("--repo", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    bl = build_blocklist(a.repo)
    with open(a.out, "w", encoding="utf-8") as fh:
        fh.write("\n".join(sorted(bl)) + "\n")
    print(f"BLOCKLIST_OK grams={len(bl)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

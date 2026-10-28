#!/usr/bin/env python3
"""Build Rick's fine-tuning files from the scrubbed training dataset and the Inspector's history (read-only, no network).

  python build_data.py --hermes <dir> --out <dir> [--gold-weight 2]

Writes into --out:
  sft.jsonl          usable GOOD examples as chat messages (judged by the real work, plan long enough); gold (A) examples are repeated --gold-weight times
  prefs.jsonl        CONTRAST pairs (pairing: "contrast-same-job-type"): chosen = a usable good example's plan, rejected = a not-good plan of the same job type but a DIFFERENT task. They teach what a good answer looks like against a poor one, not a fix of the same attempt; the preference loss is off by default.
  critique_fix.jsonl the real fail-then-pass data as chat messages: for a pull request that failed the Inspector and later passed, the task plus the Inspector's critique of the failed try -> the plan that passed (SFT with --critique-fix)
  data-report.json   counts, and what was skipped and why
DRY-RUN ONLY: this reads Claude Code / Cursor work and the Inspector's critiques, which may not be trained on (data rule of 2026-10-26). It never writes provenance.json, so train_lora.py refuses its output for a real run.
The cases of the frozen TEST SET are held out of all three files, so a trained model is never scored on what it learned from.
Fails closed: any line whose text still looks like a secret or private path is NOT written (and is counted).
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import sys

MIN_PLAN_CHARS = 200
SYSTEM = "You are Rick, Michael's assistant. Write the plan or result for the task clearly and honestly, as a careful engineer would."

SECRET = [
    re.compile(r"\bsk-[A-Za-z0-9_-]{8,}"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}"),
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"),
    re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY"),
    re.compile(r"(?i)\b(?:api[_-]?key|secret|token|password|passwd|authorization)\s*[:=]\s*[\"']?[^\s\"',;]{6,}"),
    re.compile(r"(?i)bearer\s+[A-Za-z0-9._-]{12,}"),
    re.compile(r"(?i)discord(?:app)?\.com/api/(?:v\d+/)?webhooks/\S+"),
]
PRIVATE = [re.compile(r"/mnt/c/Users/(?!<user>)[^/\s]+"), re.compile(r"C:\\Users\\(?!<user>)[^\\\s]+"), re.compile(r"/home/(?!<user>)[^/\s]+")]


def looks_unsafe(text: str) -> bool:
    if any(p.search(text) for p in SECRET) or any(p.search(text) for p in PRIVATE):
        return True
    stripped = re.sub(r"[./\\][A-Za-z0-9_.-]+", " ", text)
    for m in re.finditer(r"[A-Za-z0-9+/_-]{24,}={0,2}", stripped):
        t = m.group(0)
        if (re.search(r"[A-Za-z]", t) and re.search(r"\d", t)) or len(t) >= 40:
            return True
    return False


def read_dir(path: str, unreadable: list[str]) -> list[dict]:
    rows: list[dict] = []
    for f in sorted(glob.glob(os.path.join(path, "*.json"))):
        try:
            with open(f, encoding="utf-8") as fh:
                rows.append(json.load(fh))
        except Exception:
            unreadable.append(os.path.relpath(f))
    return rows


def usable(e: dict) -> bool:
    return e.get("gradeBasis") == "work" and len(str(e.get("plan") or "")) >= MIN_PLAN_CHARS


def user_text(e: dict) -> str:
    parts = [f"Task: {e.get('task', '').strip()}", f"Kind of job: {e.get('area', 'other')}"]
    return "\n".join(parts)


def assistant_text(e: dict) -> str:
    out = [str(e.get("plan", "")).strip()]
    steps = [s for s in (e.get("keySteps") or []) if s]
    if steps:
        out.append("Key steps:\n" + "\n".join(f"- {s}" for s in steps))
    return "\n\n".join(out)


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--hermes", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--gold-weight", type=int, default=2)
    ap.add_argument("--exclude-eval", default="", help="the frozen test set (rick-evals/real-jobs/v1.json): its cases are HELD OUT of training. Default: that file under --hermes when it exists.")
    a = ap.parse_args(argv)
    unreadable: list[str] = []
    base = os.path.join(a.hermes, "rick-training-dataset")
    good = read_dir(os.path.join(base, "good"), unreadable)
    negative = read_dir(os.path.join(base, "negative"), unreadable)
    inspections: dict[int, dict] = {}
    for f in sorted(glob.glob(os.path.join(a.hermes, "rick-inspections", "pr-*.json"))):
        try:
            with open(f, encoding="utf-8") as fh:
                d = json.load(fh)
            inspections[int(re.sub(r"\D", "", os.path.basename(f)))] = d
        except Exception:
            unreadable.append(os.path.relpath(f))

    eval_path = a.exclude_eval or os.path.join(a.hermes, "rick-evals", "real-jobs", "v1.json")
    held_out: set[str] = set()
    if os.path.exists(eval_path):
        try:
            with open(eval_path, encoding="utf-8") as fh:
                held_out = {str(c.get("id")) for c in json.load(fh).get("cases", [])}
        except Exception as exc:  # a test set we cannot read could leak into training: fail closed
            print(f"BUILD_FAIL cannot read the test set {eval_path}: {exc}")
            return 1
    elif a.exclude_eval:
        print(f"BUILD_FAIL the test set {a.exclude_eval} does not exist")
        return 1
    good = [e for e in good if str(e.get("id")) not in held_out]
    negative = [e for e in negative if str(e.get("id")) not in held_out]
    skipped = {"not_usable": 0, "looks_unsafe": 0, "held_out_for_the_test_set": len(held_out)}
    unsafe_ids: set[str] = set()
    sft: list[dict] = []
    for e in good:
        if not usable(e):
            skipped["not_usable"] += 1
            continue
        rec = {"id": e.get("id"), "job_type": e.get("area") or "other", "gold": bool(e.get("gold")), "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user_text(e)}, {"role": "assistant", "content": assistant_text(e)}]}
        if looks_unsafe(json.dumps(rec)):
            unsafe_ids.add(str(e.get("id")))
            continue
        for _ in range(max(1, a.gold_weight) if rec["gold"] else 1):
            sft.append(rec)

    bad_by_type: dict[str, list[dict]] = {}
    for e in negative:
        if len(str(e.get("plan") or "")) >= MIN_PLAN_CHARS:
            bad_by_type.setdefault(e.get("area") or "other", []).append(e)
    prefs: list[dict] = []
    for e in good:
        if not usable(e):
            continue
        pool = bad_by_type.get(e.get("area") or "other", [])
        if not pool:
            continue
        rejected = pool[len(prefs) % len(pool)]
        rec = {"id": e.get("id"), "job_type": e.get("area") or "other", "pairing": "contrast-same-job-type", "prompt": user_text(e), "chosen": assistant_text(e), "rejected": assistant_text(rejected)}
        if looks_unsafe(json.dumps(rec)):
            unsafe_ids.add(str(e.get("id")))
            continue
        prefs.append(rec)

    fixes: list[dict] = []
    by_pr = {e.get("id"): e for e in good if usable(e)}
    for pr, d in inspections.items():
        seq = [x for x in list(d.get("history") or []) + ([d.get("latest")] if d.get("latest") else []) if x]
        failed = next((x for x in seq if str(x.get("verdict")).upper() == "FAIL"), None)
        passed_after = failed is not None and any(str(x.get("verdict")).upper() == "PASS" for x in seq[seq.index(failed) + 1:])
        final = by_pr.get(f"pr-{pr}")
        if not (failed and passed_after and final and failed.get("wrong")):
            continue
        critique = "\n".join(f"- {str(w).strip()}" for w in failed.get("wrong", [])[:8])
        # the real fail-then-pass data: an earlier try failed the Inspector for these reasons; the corrected plan is what passed
        rec = {"id": f"pr-{pr}", "job_type": final.get("area") or "other", "gold": bool(final.get("gold")), "kind": "critique-fix", "critique": [str(w) for w in failed.get("wrong", [])][:8], "messages": [{"role": "system", "content": SYSTEM}, {"role": "user", "content": f"{user_text(final)}\nA first try at this was checked and failed for these reasons:\n{critique}\nWrite the corrected plan."}, {"role": "assistant", "content": assistant_text(final)}]}
        if looks_unsafe(json.dumps(rec)):
            unsafe_ids.add(f"pr-{pr}")
            continue
        fixes.append(rec)

    if not os.path.isdir(base):
        print(f"BUILD_FAIL no training dataset at {base}: check --hermes (nothing was written)")
        return 2
    if not sft:
        print(f"BUILD_FAIL no usable example in {base} ({len(good)} good, {len(negative)} not good read): nothing to learn from (nothing was written)")
        return 2
    skipped["looks_unsafe"] = len(unsafe_ids)  # distinct examples refused, however many files they would have gone into
    os.makedirs(a.out, exist_ok=True)
    for name, rows in (("sft.jsonl", sft), ("prefs.jsonl", prefs), ("critique_fix.jsonl", fixes)):
        with open(os.path.join(a.out, name), "w", encoding="utf-8") as fh:
            for r in rows:
                fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    report = {"dry_run_only": True, "sft": len(sft), "prefs": len(prefs), "critique_fix": len(fixes), "good_in": len(good), "negative_in": len(negative), "skipped": skipped, "unreadable": unreadable}
    with open(os.path.join(a.out, "data-report.json"), "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)
    print("BUILD_DATA " + json.dumps(report))
    return 1 if unreadable else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

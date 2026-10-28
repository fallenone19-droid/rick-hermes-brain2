#!/usr/bin/env python3
"""Turn passing tool-use trajectories (the coding-sandbox and App Test Lab practice loops on the 3090) into a training folder, through the provenance gate.

  python tooluse_data.py --trajectories <a.jsonl> [<b.jsonl> ...] --blocklist <file from provenance.py blocklist> --out <dir>

Each input line is one trajectory: {"messages": [...], "sources": {"prompt": tag, "assistant": tag, "tool_results": tag, "code": tag}, "status": "pass", ...}.
Only status "pass" lines are read; the judge was the project's own tests or the emulator flows, never a model. Writes into --out:
  sft.jsonl        one example per trajectory (messages keep the assistant tool calls and the JSON tool results), only what the gate kept
  provenance.json  the gate's stamp (counts, what was dropped and why, the sha256 of sft.jsonl): a real training run refuses a folder without it
  tooluse-report.json
Fails closed: an empty blocklist, or nothing kept, is an error.
The input format is the one the 3090's practice loops write (out/track1/<day>.jsonl, out/track2/<day>.jsonl). The local workers' mini-swe-agent trajectory.json is NOT converted here:
it has no tool role and no source tags, so it is not training data under the 2026-10-26 rules.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import provenance  # noqa: E402

KEEP = ("role", "content", "thinking", "tool_calls", "tool_name")


def to_example(t: dict) -> dict:
    msgs = [{k: m[k] for k in KEEP if k in m} if isinstance(m, dict) else m for m in t["messages"]]   # a non-object stays as it is: the gate drops that example
    for m in msgs:
        if isinstance(m, dict):
            m.setdefault("content", "")
    key = hashlib.sha1(json.dumps([msgs, t.get("sources")], sort_keys=True).encode()).hexdigest()[:12]
    return {"id": f"tooluse-{key}", "type": "tool_use", "sources": t.get("sources"), "messages": msgs}


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--trajectories", nargs="+", required=True)
    ap.add_argument("--blocklist", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    bl = provenance.load_blocklist(a.blocklist)
    if not bl:
        print("TOOLUSE_FAIL the repo blocklist is empty: refusing to run the gate without it")
        return 2
    seen, rows, skipped = set(), [], 0
    for f in a.trajectories:
        for line in open(f, encoding="utf-8"):
            if not line.strip():
                continue
            t = json.loads(line)
            if t.get("status") != "pass" or not t.get("messages"):
                skipped += 1
                continue
            ex = to_example(t)
            if ex["id"] not in seen:
                seen.add(ex["id"])
                rows.append(ex)
    kept, report = provenance.gate(rows, bl)
    report["skipped_not_passing"] = skipped
    if not kept:
        print("TOOLUSE_FAIL nothing passed the gate: " + json.dumps(report["dropped"]))
        return 2
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.out, "sft.jsonl"), "w", encoding="utf-8") as fh:
        for ex in kept:
            fh.write(json.dumps(ex) + "\n")
    provenance.stamp(a.out, report, a.blocklist)
    with open(os.path.join(a.out, "tooluse-report.json"), "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=1)
    print(f"TOOLUSE_OK kept={report['kept']} of {report['seen']} dropped={report['dropped']}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

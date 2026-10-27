#!/srv/rick-ai/envs/factory/bin/python
"""Read-only status of rick-3090 for the Command Center and the phone app: what the card is doing, examples made today, GPU numbers, the last adapter and its scores.
Run as `rick_status.py --once` (the Command Center calls it over ssh and caches the answer). It reads files and nvidia-smi; it writes nothing."""
import glob, json, os, re, subprocess, sys, datetime
sys.path.insert(0, "/srv/rick-ai/factory/code")
import gpu_guard as g

ROOT = "/srv/rick-ai/factory"


def sh(cmd, t=6):
    try: return subprocess.run(cmd, capture_output=True, text=True, timeout=t).stdout.strip()
    except Exception: return ""


def gpu():
    out = sh(["nvidia-smi", "--query-gpu=temperature.gpu,power.draw,power.limit,utilization.gpu,memory.used,memory.total,temperature.memory", "--format=csv,noheader,nounits"])
    try: p = [x.strip() for x in out.split(",")]
    except Exception: return None
    num = lambda s: None if not s or "N/A" in s or "Not" in s else float(s)
    try: return {"temp_c": num(p[0]), "power_w": num(p[1]), "power_limit_w": num(p[2]), "util_pct": num(p[3]), "vram_used_mib": num(p[4]), "vram_total_mib": num(p[5]), "mem_temp_c": num(p[6]) if len(p) > 6 else None}
    except Exception: return None


def today_counts():
    day = datetime.datetime.now().astimezone().strftime("%Y-%m-%d"); c = {"examples": 0, "sft": 0, "critique_fix": 0, "pref": 0, "with_reasoning": 0}
    f = f"{ROOT}/out/records-{day}.jsonl"
    if os.path.exists(f):
        for line in open(f):
            try: r = json.loads(line)
            except Exception: continue
            if not r.get("created_at", "").startswith(day): continue
            c["examples"] += 1; c[r.get("kind", "other")] = c.get(r.get("kind", "other"), 0) + 1
            if r.get("reasoning"): c["with_reasoning"] += 1
    return c


def tool_use_today():
    day = datetime.datetime.now().astimezone().strftime("%Y-%m-%d"); a = p = 0
    f = f"{ROOT}/out/track1/stats.jsonl"
    if os.path.exists(f):
        for line in open(f):
            try: r = json.loads(line)
            except Exception: continue
            if r.get("dev") or not r.get("at", "").startswith(day): continue
            a += 1; p += r.get("status") == "pass"
    return {"attempts": a, "passed": p}


def last_event():
    f = f"{ROOT}/logs/activity.jsonl"
    try: return json.loads(open(f).read().strip().split("\n")[-1])
    except Exception: return None


def training():
    runs = []
    for v in glob.glob("/srv/rick-ai/outputs/rick-brain-v*/**/results-*/verdict.json", recursive=True) + glob.glob("/srv/rick-ai/outputs/rick-brain-v*/eval/results-*/verdict.json"):
        try:
            d = json.load(open(v)); name = os.path.basename(os.path.dirname(v))
            m = re.match(r"results-(.+)-(\d{8}-\d{4})$", name)
            runs.append({"name": m.group(1) if m else name, "at": os.path.getmtime(v), "verdict": d.get("verdict"), "kept": d.get("verdict") == "KEEP",
                         "case19": {k: d.get("19_case", {}).get(k) for k in ("base_mean", "adapter_mean", "difference", "pass")},
                         "code": {k: d.get("held_out_code", {}).get(k) for k in ("base_pass_rate", "adapter_pass_rate", "difference", "pass")}, "why": d.get("why", [])})
        except Exception: continue
    runs.sort(key=lambda r: -r["at"])
    last = runs[0] if runs else None
    if last: last["at"] = datetime.datetime.fromtimestamp(last["at"]).astimezone().isoformat(timespec="minutes")
    running = None
    for name, pri in (g.lease_claims() or []):
        if name.startswith("train-") or name.startswith("eval-"):
            prog = ""
            logs = sorted(glob.glob(f"/srv/rick-ai/outputs/rick-brain-v2/{name.split('-', 1)[1]}/train.log"))
            if logs:
                tail = sh(["tail", "-n", "40", logs[-1]]); m = re.findall(r"step (\d+)/(\d+)", tail)
                if m: prog = f"step {m[-1][0]} of {m[-1][1]}"
            running = {"name": name, "kind": "training" if name.startswith("train-") else "evaluating", "progress": prog}
    return {"last": last, "running": running, "next": "Next round: daily at about 11:47 (ET) when at least 3,000 new code examples with reasoning exist; one adapter at a time, kept only if it passes both tests."}


def snapshot():
    leases = g.lease_claims() or []; worker = g.worker_activity() or []
    factory_on = sh(["systemctl", "is-active", "rick-factory"]) == "active"
    vllm = bool(sh(["pgrep", "-f", "[v]llm serve"]))
    ev = last_event(); paused = bool(g.demand()) if hasattr(g, "demand") else False
    if any(n.startswith("train-") for n, _ in leases): doing = ("training", "Training an adapter")
    elif any(n.startswith("eval-") for n, _ in leases): doing = ("evaluating", "Testing an adapter against the base model")
    elif leases or vllm: doing = ("server_test", "A model-server test has the card")
    elif worker: doing = ("local_job", "Running a local worker job")
    elif factory_on: doing = ("factory", "Making training examples (the data factory)")
    else: doing = ("idle", "Idle")
    return {"at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"), "host": "rick-3090",
            "doing": {"kind": doing[0], "label": doing[1], "factory_waiting": bool(paused), "leases": [n for n, _ in leases], "last_event": ev},
            "today": {**today_counts(), "tool_use": tool_use_today()}, "gpu": gpu(), "training": training()}


if __name__ == "__main__":
    print(json.dumps(snapshot()))

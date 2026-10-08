#!/usr/bin/env python3
"""Cloud/structural smoke: Discord approval → wake-once launch receipts (CASE_E–I).

LIVE Windows PS5.1 / schtasks proof is acceptance on Michael's PC.
Cloud labels: STRUCTURAL_UNIT_ONLY.
"""
from __future__ import annotations

import importlib.util
import json
import os
import sys
import tempfile
from pathlib import Path


def load_handler():
    root = Path(__file__).resolve().parents[1]
    path = root / ".hermes" / "plugins" / "rick-human-gate-discord" / "handler.py"
    twin = root / "control-center" / "lib" / "rick-human-gate-discord" / "handler.py"
    assert path.is_file() and twin.is_file()
    assert path.read_bytes() == twin.read_bytes(), "handler twins not byte-identical"
    spec = importlib.util.spec_from_file_location("rick_hg_handler", path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main() -> int:
    h = load_handler()
    td = Path(tempfile.mkdtemp(prefix="rick-approval-wake-smoke-"))
    empty = td / "cwd"
    empty.mkdir()
    os.chdir(empty)

    os.environ["LOCALAPPDATA"] = str(td / "Local")
    os.environ.pop("HERMES_HOME", None)
    os.environ.pop("RICK_WINDOWS_RUNTIME", None)
    os.environ["RICK_CONTROLLER_WAKE_LAUNCHES"] = str(td / "launches")
    os.environ["RICK_CONTROLLER_WAKE_LOGS"] = str(td / "logs")
    os.environ["RICK_CONTROLLER_DEADLINE_ARMS"] = str(td / "arms")
    os.environ["RICK_CONTROLLER_DEADLINE_ARMS_EXCLUSIVE"] = "1"
    os.environ["RICK_CONTROLLER_WAKE_INBOX"] = str(td / "inbox")

    passed = 0

    # CASE_J: wake-once twins carry LAUNCH_ALIVE as first post-param action
    root = Path(__file__).resolve().parents[1]
    for rel in (
        "scripts/rick-controller-wake-once.ps1",
        "control-center/lib/rick-controller-wake-once.ps1",
    ):
        body = (root / rel).read_text(encoding="utf-8")
        assert "LAUNCH_ALIVE=YES" in body, f"missing LAUNCH_ALIVE in {rel}"
        # Must appear before ErrorActionPreference / LockDir setup (first action)
        idx_alive = body.index("LAUNCH_ALIVE=YES")
        idx_eap = body.index("$ErrorActionPreference")
        assert idx_alive < idx_eap, f"LAUNCH_ALIVE must precede ErrorActionPreference in {rel}"
    print("PASS CASE_J_wake_once_launch_alive_first_action")
    passed += 1

    # CASE_G: canonical hermes scripts path without HERMES_HOME
    canon = (
        Path(os.environ["LOCALAPPDATA"])
        / "hermes"
        / "scripts"
        / "rick-controller-wake-once.ps1"
    )
    canon.parent.mkdir(parents=True)
    canon.write_text("#Requires -Version 5.1\r\nWrite-Host ok\r\n", encoding="ascii")
    cands = h._wake_once_script_candidates()
    assert cands[0] == canon, f"canonical not first: {cands[0]}"
    assert h.resolve_canonical_wake_once_script() == canon
    print("PASS CASE_G_canonical_hermes_path_without_HERMES_HOME")
    passed += 1

    # CASE_H: approval cancels durable arm + requests schtasks neutralize
    arms = Path(os.environ["RICK_CONTROLLER_DEADLINE_ARMS"])
    arms.mkdir(parents=True)
    arm = {
        "schemaVersion": 1,
        "kind": "controller_deadline_arm_v1",
        "arm_id": "cda_smoke01",
        "gate_id": "dhg_aabbccddeeff0011",
        "status": "ARMED",
        "cancelled_at": None,
        "cancel_reason": None,
    }
    (arms / "cda_smoke01.json").write_text(json.dumps(arm, indent=2) + "\n")
    neu = h.neutralize_approval_deadline(gate_id="dhg_aabbccddeeff0011")
    assert neu["arms_cancelled"] == 1
    assert neu["cancel_reason"] == "CANCELLED_BY_APPROVAL_WAKE"
    assert neu["schtasks_neutralize_attempted"] is True
    assert neu["schtasks_task_name"] == "RickControllerWake_dhg_aabbccddeeff0011"
    arm2 = json.loads((arms / "cda_smoke01.json").read_text())
    assert arm2["status"] == "CANCELLED"
    assert arm2["cancel_reason"] == "CANCELLED_BY_APPROVAL_WAKE"
    print("PASS CASE_H_approval_deadline_neutralization")
    passed += 1

    # CASE_E: launch attempted with valid script path + receipt (PID may be absent on Cloud)
    rec = h.trigger_controller_wake_once(
        wake_reason="HUMAN_GATE_APPROVED",
        gate_id="dhg_aabbccddeeff0011",
        wake_event_id="cwe_smoke_e",
    )
    assert rec["launch_attempted"] is True
    assert rec["script_path"] == str(canon)
    assert rec["kind"] == "controller_wake_launch_v1"
    assert rec["authority"] == "NOTIFICATION_ONLY_NOT_AUTHORITY"
    assert rec["launch_redirect"] == "FILE"
    assert rec["detached_process"] is False
    assert rec.get("launch_stdout_log"), "stdout log path required"
    assert rec.get("launch_stderr_log"), "stderr log path required"
    stdout_log = Path(rec["launch_stdout_log"])
    assert stdout_log.is_file(), "stdout launch log missing"
    stdout_text = stdout_log.read_text(encoding="utf-8", errors="replace")
    assert "PARENT_LAUNCH_REDIRECT=START" in stdout_text
    # creationflags must omit DETACHED_PROCESS bit 0x8 when set
    flags = rec.get("creationflags")
    if flags is not None and int(flags) != 0:
        assert (int(flags) & 0x00000008) == 0, f"DETACHED_PROCESS set: {flags}"
    receipts = list(Path(os.environ["RICK_CONTROLLER_WAKE_LAUNCHES"]).glob("cwl_*.json"))
    assert receipts, "durable launch receipt missing"
    print(
        "PASS CASE_E_launch_attempted_receipt "
        f"succeeded={rec['launch_succeeded']} pid={rec['pid']} "
        f"redirect={rec['launch_redirect']} err={rec.get('error_type')}"
    )
    passed += 1

    # CASE_K: handler source refuses DEVNULL stdout/stderr + DETACHED_PROCESS combo
    handler_src = (
        root / ".hermes" / "plugins" / "rick-human-gate-discord" / "handler.py"
    ).read_text(encoding="utf-8")
    assert "def _open_wake_launch_redirects" in handler_src
    assert 'receipt["launch_redirect"] = "FILE"' in handler_src
    assert "RICK_WAKE_LAUNCH_ID" in handler_src
    assert "Do NOT set DETACHED_PROCESS" in handler_src
    # The Popen kwargs must not assign stdout/stderr to DEVNULL
    assert '"stdout": subprocess.DEVNULL' not in handler_src
    assert '"stderr": subprocess.DEVNULL' not in handler_src
    # Creationflags assignment must not OR in 0x00000008
    assert "0x00000200 | 0x00000008 | 0x08000000" not in handler_src
    print("PASS CASE_K_handler_file_redirect_no_detached_devnull")
    passed += 1

    # CASE_F: process launch throws / fails — APPROVED not rolled back (N/A here);
    # receipt retains error
    # Isolate: remove script → WAKE_ONCE_SCRIPT_NOT_FOUND
    canon.unlink()
    rec_f = h.trigger_controller_wake_once(
        wake_reason="HUMAN_GATE_APPROVED",
        gate_id="dhg_aabbccddeeff0011",
        wake_event_id="cwe_smoke_f",
    )
    assert rec_f["launch_attempted"] is True
    assert rec_f["launch_succeeded"] is False
    assert rec_f["error_type"] == "WAKE_ONCE_SCRIPT_NOT_FOUND"
    assert rec_f["error_message"]
    print("PASS CASE_F_launch_failure_receipt_retained")
    passed += 1

    # CASE_I: duplicate enqueue nudge is idempotent (same event id; second launch receipt ok)
    canon.write_text("#Requires -Version 5.1\r\nWrite-Host ok\r\n", encoding="ascii")
    inbox = Path(os.environ["RICK_CONTROLLER_WAKE_INBOX"])
    inbox.mkdir(parents=True)
    event = {
        "schemaVersion": 1,
        "kind": "controller_wake_event_v1",
        "event_id": "cwe_dup_smoke",
        "wake_reason": "HUMAN_GATE_APPROVED",
        "gate_id": "dhg_aabbccddeeff0011",
        "task_id": "task_smoke",
        "created_at": "2026-10-07T00:00:00.000Z",
        "source": "discord_human_gate_handler",
        "authority": "NOTIFICATION_ONLY_NOT_AUTHORITY",
    }
    (inbox / "cwe_dup_smoke.json").write_text(json.dumps(event, indent=2) + "\n")
    e1 = h.enqueue_controller_wake(
        wake_reason="HUMAN_GATE_APPROVED",
        gate_id="dhg_aabbccddeeff0011",
        task_id="task_smoke",
        trigger_consumer=True,
    )
    e2 = h.enqueue_controller_wake(
        wake_reason="HUMAN_GATE_APPROVED",
        gate_id="dhg_aabbccddeeff0011",
        task_id="task_smoke",
        trigger_consumer=True,
    )
    assert e1 == "cwe_dup_smoke" and e2 == "cwe_dup_smoke"
    print("PASS CASE_I_duplicate_wake_enqueue_idempotent")
    passed += 1

    print(f"APPROVAL_WAKE_LAUNCH_SMOKE=PASS count={passed}")
    print("CLOUD_LABEL=STRUCTURAL_UNIT_ONLY")
    print("HOURLY_UNATTENDED_POLLING=OFF")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:  # noqa: BLE001
        print("APPROVAL_WAKE_LAUNCH_SMOKE=FAIL")
        print(f"DETAIL={type(exc).__name__}:{exc}")
        raise

"""
ACK-first Discord MESSAGE_COMPONENT handler for Rick human-gate custom_ids.

Order (required):
  1) recognize rick_hg: namespace
  2) defer/ACK Discord interaction (NO authority)
  3) parse custom_id
  4) load durable gate JSON
  5) validate channel / message / gate / approver / status / bind fields
  6) record bounded decision only
  7) finalize Discord UI message

Never opens Business Operations Gate / Decision D / merge execution.
"""

from __future__ import annotations

import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Optional

CUSTOM_ID_RE = re.compile(
    r"^rick_hg:(dhg_[a-f0-9]+):(APPROVE|ALLOW|DENY|DETAILS)$",
    re.IGNORECASE,
)
VERIFIED_CHANNEL_ID = "1555002829209600060"
# Must match TS HUMAN_GATE_CHANNEL_NAME including leading '#'
HUMAN_GATE_CHANNEL_NAME = "#ricks-approvals"
HANDLER_SOURCE_FILE = "handler.py"
HANDLER_MARKER = "RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1"
# Claimed-omitted path is internal gate-field validation only — NOT remote live proof.
PROOF_LAYER_INTERNAL = "PYTHON_GATE_INTERNAL_BIND_VALIDATION"
# Merge tooling must never be imported/called from this handler.
_FORBIDDEN_MERGE_IMPORT_MARKERS = (
    "executeAuthorizedMerge",
    "authorized-merge",
    "git merge",
)


def _runtime_proof_targets() -> list[Path]:
    targets: list[Path] = []
    hermes_home = os.environ.get("HERMES_HOME")
    if hermes_home:
        targets.append(
            Path(hermes_home)
            / "runtime-proofs"
            / "rick-human-gate-discord"
            / "LATEST.json"
        )
    else:
        local = os.environ.get("LOCALAPPDATA")
        if local:
            targets.append(
                Path(local)
                / "hermes"
                / "runtime-proofs"
                / "rick-human-gate-discord"
                / "LATEST.json"
            )
        else:
            targets.append(
                Path(".")
                / "hermes"
                / "runtime-proofs"
                / "rick-human-gate-discord"
                / "LATEST.json"
            )
    targets.append(
        Path.cwd()
        / ".hermes"
        / "runtime-proofs"
        / "rick-human-gate-discord"
        / "LATEST.json"
    )
    seen: set[str] = set()
    out: list[Path] = []
    for t in targets:
        key = str(t)
        if key not in seen:
            seen.add(key)
            out.append(t)
    return out


def _activation_request_candidates() -> list[Path]:
    """Durable one-shot activation request — survives a gateway process restart."""
    names: list[Path] = []
    for proof in _runtime_proof_targets():
        names.append(proof.parent / "ACTIVATION_REQUEST.json")
    seen: set[str] = set()
    out: list[Path] = []
    for n in names:
        key = str(n)
        if key not in seen:
            seen.add(key)
            out.append(n)
    return out


def load_activation_request() -> tuple[dict | None, Path | None]:
    for path in _activation_request_candidates():
        try:
            if not path.is_file():
                continue
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if not isinstance(data, dict):
            continue
        if data.get("consumed") is True:
            continue
        nonce = str(data.get("activation_nonce") or "").strip()
        if not nonce:
            continue
        return data, path
    return None, None


def consume_activation_request(path: Path | None) -> None:
    if path is None:
        return
    try:
        if path.is_file():
            path.unlink()
    except OSError:
        pass


def write_plugin_runtime_proof_after_listener() -> None:
    """Stamp proof AFTER successful add_listener/listen.

    Nonce comes from the durable ACTIVATION_REQUEST.json so a restarted
    gateway process that does not inherit the activator's environment can
    still bind the same one-shot nonce. Env vars may corroborate; they
    must not disagree with the request file.
    """
    request, request_path = load_activation_request()
    env_nonce = (
        os.environ.get("RICK_ACTIVATION_NONCE")
        or os.environ.get("RICK_RESTART_EPOCH")
        or ""
    ).strip()
    env_commit = (os.environ.get("RICK_INSTALLED_COMMIT") or "").strip()

    if request is not None:
        activation_nonce = str(request.get("activation_nonce") or "").strip()
        restart_epoch = str(request.get("restart_epoch") or activation_nonce).strip()
        installed = str(request.get("expected_installed_commit") or "").strip() or "unknown"
        if env_nonce and env_nonce != activation_nonce:
            return
        if env_commit and installed != "unknown" and env_commit != installed:
            return
    elif env_nonce:
        activation_nonce = env_nonce
        restart_epoch = (os.environ.get("RICK_RESTART_EPOCH") or env_nonce).strip()
        installed = env_commit or "unknown"
        request_path = None
    else:
        return

    proof = {
        "PLUGIN_MANIFEST_PARSED": "PASS",
        "PLUGIN_MODULE_IMPORTED": "PASS",
        "PLUGIN_REGISTER_ENTRYPOINT_EXECUTED": "PASS",
        "PLUGIN_HANDLER_FACTORY_REGISTERED": "PASS",
        "RICK_HANDLER_PRESENT_IN_RUNNING_GATEWAY": "PASS",
        "SESSION_ID": activation_nonce,
        "ACTIVATION_NONCE": activation_nonce,
        "RESTART_EPOCH": restart_epoch,
        "INSTALLED_COMMIT": installed,
        "GATEWAY_PID": os.getpid(),
        "GENERATED_AT": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3]
        + "Z",
    }
    payload = json.dumps(proof, indent=2) + "\n"
    wrote = False
    for dest in _runtime_proof_targets():
        try:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(payload, encoding="utf-8")
            wrote = True
        except OSError:
            pass
    if wrote and request is not None:
        consume_activation_request(request_path)


def _normalize_channel_name(name: str) -> str:
    n = (name or "").strip()
    if not n:
        return n
    if not n.startswith("#"):
        n = "#" + n
    return n.lower()


def gate_store_dirs() -> list[Path]:
    """Trusted-root only — never accept arbitrary env dirs by basename alone."""
    dirs: list[Path] = []
    trusted: list[Path] = []
    local = os.environ.get("LOCALAPPDATA") or ""
    if local:
        trusted.append(Path(local) / "hermes" / "rick-discord-human-gates")
    home = os.environ.get("HOME") or ""
    if home and not local:
        trusted.append(Path(home) / ".hermes" / "rick-discord-human-gates")
    cwd = Path.cwd()
    trusted.append(cwd / ".hermes" / "development" / "slice-b-live-e2e-gates")
    trusted.append(cwd / ".hermes" / "development" / "discord-human-gates")

    env = os.environ.get("RICK_DISCORD_HUMAN_GATE_DIR")
    if env:
        p = Path(env).resolve()
        leaf = p.name
        allowed_leaves = {
            "slice-b-live-e2e-gates",
            "discord-human-gates",
            "rick-discord-human-gates",
        }
        if leaf in allowed_leaves:
            for root in trusted:
                try:
                    p.relative_to(root.resolve())
                    dirs.append(p)
                    break
                except ValueError:
                    if p == root.resolve():
                        dirs.append(p)
                        break
    for t in trusted:
        dirs.append(t)
    # de-dupe preserve order
    seen: set[str] = set()
    out: list[Path] = []
    for d in dirs:
        key = str(d)
        if key not in seen:
            seen.add(key)
            out.append(d)
    return out


def find_gate_path(gate_id: str) -> Optional[Path]:
    for d in gate_store_dirs():
        p = d / f"{gate_id}.json"
        if p.is_file():
            return p
    return None


def load_gate(gate_id: str) -> Optional[dict[str, Any]]:
    p = find_gate_path(gate_id)
    if not p:
        return None
    # utf-8-sig tolerates PS5.1 BOM gate JSON
    raw = p.read_text(encoding="utf-8-sig")
    return json.loads(raw)


def save_gate(gate: dict[str, Any]) -> None:
    gate_id = gate["gate_id"]
    p = find_gate_path(gate_id)
    if not p:
        d = gate_store_dirs()[0]
        d.mkdir(parents=True, exist_ok=True)
        p = d / f"{gate_id}.json"
    fd, tmp = tempfile.mkstemp(prefix=p.name + ".", dir=str(p.parent))
    os.close(fd)
    tmp_path = Path(tmp)
    try:
        tmp_path.write_text(json.dumps(gate, indent=2) + "\n", encoding="utf-8")
        tmp_path.replace(p)
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass


def wake_inbox_dirs() -> list[Path]:
    """Trusted wake inbox roots — notification only, not authority."""
    dirs: list[Path] = []
    env = os.environ.get("RICK_CONTROLLER_WAKE_INBOX")
    if env:
        dirs.append(Path(env))
    cwd = Path.cwd()
    dirs.append(cwd / ".hermes" / "development" / "controller-wake-inbox")
    hermes = os.environ.get("HERMES_HOME")
    if hermes:
        dirs.append(Path(hermes) / "rick-controller-wake-inbox")
    local = os.environ.get("LOCALAPPDATA") or ""
    if local:
        dirs.append(Path(local) / "hermes" / "rick-controller-wake-inbox")
    seen: set[str] = set()
    out: list[Path] = []
    for d in dirs:
        key = str(d)
        if key not in seen:
            seen.add(key)
            out.append(d)
    return out


def _wake_once_script_candidates() -> list[Path]:
    """Locate rick-controller-wake-once.ps1 on Windows runtime / Hermes / LocalAppData."""
    cands: list[Path] = []
    local = os.environ.get("LOCALAPPDATA") or ""
    win_rt = os.environ.get("RICK_WINDOWS_RUNTIME") or ""
    if win_rt:
        cands.append(Path(win_rt) / "scripts" / "rick-controller-wake-once.ps1")
        cands.append(
            Path(win_rt) / "control-center" / "lib" / "rick-controller-wake-once.ps1"
        )
    if local:
        cands.append(
            Path(local)
            / "Rick"
            / "scripts"
            / "rick-controller-wake-once.ps1"
        )
        desktop = Path(local).parent / "OneDrive" / "Desktop" / "rick-hermes-brain"
        cands.append(desktop / "scripts" / "rick-controller-wake-once.ps1")
        cands.append(
            desktop / "control-center" / "lib" / "rick-controller-wake-once.ps1"
        )
        # Default Desktop path used by sync-hermes
        cands.append(
            Path(r"C:\Users\falle\OneDrive\Desktop\rick-hermes-brain")
            / "scripts"
            / "rick-controller-wake-once.ps1"
        )
        cands.append(
            Path(r"C:\Users\falle\OneDrive\Desktop\rick-hermes-brain")
            / "control-center"
            / "lib"
            / "rick-controller-wake-once.ps1"
        )
    hermes = os.environ.get("HERMES_HOME")
    if hermes:
        cands.append(Path(hermes) / "scripts" / "rick-controller-wake-once.ps1")
    cands.append(Path.cwd() / "scripts" / "rick-controller-wake-once.ps1")
    cands.append(
        Path.cwd() / "control-center" / "lib" / "rick-controller-wake-once.ps1"
    )
    seen: set[str] = set()
    out: list[Path] = []
    for p in cands:
        key = str(p)
        if key not in seen:
            seen.add(key)
            out.append(p)
    return out


def trigger_controller_wake_once(
    *,
    wake_reason: str,
    gate_id: Optional[str] = None,
    mode: str = "park-continue",
) -> bool:
    """Spawn the durable one-shot wake consumer. NOT authority — tick only.

    Best-effort detached spawn. Failures must not roll back durable APPROVED.
    CONTROLLER_WAKE_CONSUMER_MODEL=EVENT_DRIVEN_FILE_WAKE_PLUS_ONESHOT_DEADLINE
    HOURLY_UNATTENDED_POLLING=OFF
    """
    import subprocess
    import sys

    script: Optional[Path] = None
    for cand in _wake_once_script_candidates():
        try:
            if cand.is_file():
                script = cand
                break
        except OSError:
            continue
    if script is None:
        return False

    args = [
        "powershell.exe",
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        str(script),
        "-Mode",
        mode,
        "-Reason",
        wake_reason,
    ]
    if gate_id:
        args.extend(["-GateId", gate_id])

    try:
        kwargs: dict[str, Any] = {
            "args": args,
            "stdin": subprocess.DEVNULL,
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
            "close_fds": True,
        }
        # Detached on Windows so Discord ACK path is never blocked.
        if sys.platform == "win32":
            # CREATE_NEW_PROCESS_GROUP | DETACHED_PROCESS | CREATE_NO_WINDOW
            kwargs["creationflags"] = 0x00000200 | 0x00000008 | 0x08000000
            kwargs["start_new_session"] = True
        else:
            kwargs["start_new_session"] = True
        subprocess.Popen(**kwargs)
        return True
    except Exception:
        return False


def enqueue_controller_wake(
    *,
    wake_reason: str,
    gate_id: Optional[str],
    task_id: Optional[str] = None,
    trigger_consumer: bool = True,
) -> Optional[str]:
    """Write durable wake notification after APPROVED_NOT_EXECUTED.

    Notification only — never merge / never authority. Idempotent per
    gate_id+wake_reason while an unprocessed twin exists.
    After persist, optionally trigger the one-shot controller wake consumer.
    """
    import hashlib
    import secrets

    if wake_reason == "HUMAN_GATE_APPROVED" and not gate_id:
        return None
    # Dedupe scan
    existing_id: Optional[str] = None
    for d in wake_inbox_dirs():
        if not d.is_dir():
            continue
        try:
            for child in d.glob("cwe_*.json"):
                try:
                    data = json.loads(child.read_text(encoding="utf-8-sig"))
                except (OSError, json.JSONDecodeError):
                    continue
                if (
                    data.get("kind") == "controller_wake_event_v1"
                    and data.get("wake_reason") == wake_reason
                    and data.get("gate_id") == gate_id
                ):
                    existing_id = str(data.get("event_id") or "")
                    break
            if existing_id:
                break
        except OSError:
            continue

    if existing_id:
        if trigger_consumer:
            try:
                trigger_controller_wake_once(
                    wake_reason=wake_reason, gate_id=gate_id
                )
            except Exception:
                pass
        return existing_id

    stamp = secrets.token_hex(4)
    digest = hashlib.sha256(
        f"{gate_id or 'none'}|{wake_reason}|{stamp}".encode("utf-8")
    ).hexdigest()[:16]
    event_id = f"cwe_{digest}"
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    event = {
        "schemaVersion": 1,
        "kind": "controller_wake_event_v1",
        "event_id": event_id,
        "wake_reason": wake_reason,
        "gate_id": gate_id,
        "task_id": task_id,
        "created_at": now,
        "source": "discord_human_gate_handler",
        "authority": "NOTIFICATION_ONLY_NOT_AUTHORITY",
        "forbidden_payload": {
            "shell_command": None,
            "merge_instruction": None,
            "arbitrary_action": None,
        },
        "walls": {
            "businessOperationsGate": "CLOSED",
            "liveAuthorityDecisionD": "NOT_AUTHORIZED",
            "authorityExpansion": "NO",
            "hourlyUnattendedPolling": "OFF",
        },
    }
    payload = json.dumps(event, indent=2) + "\n"
    for d in wake_inbox_dirs():
        try:
            d.mkdir(parents=True, exist_ok=True)
            dest = d / f"{event_id}.json"
            fd, tmp = tempfile.mkstemp(prefix=f"{event_id}.", dir=str(d))
            os.close(fd)
            tmp_path = Path(tmp)
            try:
                tmp_path.write_text(payload, encoding="utf-8")
                tmp_path.replace(dest)
            finally:
                if tmp_path.exists():
                    try:
                        tmp_path.unlink()
                    except OSError:
                        pass
        except OSError:
            continue
    if trigger_consumer:
        try:
            trigger_controller_wake_once(wake_reason=wake_reason, gate_id=gate_id)
        except Exception:
            pass
    return event_id


def apply_decision(gate: dict[str, Any], action: str, actor: str) -> tuple[dict[str, Any], str]:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    status = gate.get("status")
    if action == "DETAILS":
        return gate, "DETAILS_NO_AUTHORITY"
    if action == "DENY":
        if status in ("CONSUMED", "STALE", "CANCELLED"):
            return gate, f"GATE_STATUS_{status}"
        gate["status"] = "DENIED"
        gate["denied_at"] = now
        gate["approved_by"] = actor
        gate["approved_at"] = None
        save_gate(gate)
        try:
            enqueue_controller_wake(
                wake_reason="HUMAN_GATE_DENIED",
                gate_id=str(gate.get("gate_id") or "") or None,
                task_id=str(gate.get("task_id") or "") or None,
            )
        except Exception:
            pass
        return gate, "DENIED"
    # APPROVE / ALLOW — record only; never execute merge
    if status == "APPROVED":
        # Idempotent gate write, but still nudge the wake consumer (safe duplicate).
        try:
            enqueue_controller_wake(
                wake_reason="HUMAN_GATE_APPROVED",
                gate_id=str(gate.get("gate_id") or "") or None,
                task_id=str(gate.get("task_id") or "") or None,
                trigger_consumer=True,
            )
        except Exception:
            try:
                trigger_controller_wake_once(
                    wake_reason="HUMAN_GATE_APPROVED",
                    gate_id=str(gate.get("gate_id") or "") or None,
                )
            except Exception:
                pass
        return gate, "APPROVE_IDEMPOTENT"
    if status != "PENDING":
        return gate, f"GATE_STATUS_{status}"
    gate["status"] = "APPROVED"
    gate["approved_by"] = actor
    gate["approved_at"] = now
    # Explicit walls on the durable record
    gate["live_authority_executed"] = False
    gate["merge_authorized"] = False
    save_gate(gate)
    try:
        enqueue_controller_wake(
            wake_reason="HUMAN_GATE_APPROVED",
            gate_id=str(gate.get("gate_id") or "") or None,
            task_id=str(gate.get("task_id") or "") or None,
            trigger_consumer=True,
        )
    except Exception:
        pass
    return gate, "APPROVED_NOT_EXECUTED"


def authorized_approver(user_id: str) -> bool:
    """Match TS isAuthorizedApproverIdentity: RICK_* defaults + DISCORD_* union."""
    from_rick = [
        s.strip()
        for s in (
            os.environ.get("RICK_HUMAN_GATE_APPROVER_IDS") or "MICHAEL,michael,owner"
        ).split(",")
        if s.strip()
    ]
    from_discord = [
        s.strip()
        for s in (os.environ.get("DISCORD_ALLOWED_USERS") or "").split(",")
        if s.strip()
    ]
    allowed = from_rick + from_discord
    uid = (user_id or "").strip()
    if not uid:
        return False
    return any(a.lower() == uid.lower() for a in allowed)


def _parse_expiry(raw: Any) -> tuple[Optional[datetime], Optional[str]]:
    """Return (dt, error). Missing/empty → (None, None). Bad parse → (None, reason)."""
    if raw is None or raw == "":
        return None, None
    s = str(raw).strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(s), None
    except ValueError:
        return None, "GATE_EXPIRES_AT_INVALID"


def validate_and_decide(
    gate_id: str,
    action: str,
    channel_id: str,
    message_id: str,
    user_id: str,
    claimed: Optional[dict[str, Any]] = None,
) -> tuple[bool, str, Optional[dict[str, Any]]]:
    gate = load_gate(gate_id)
    if not gate:
        return False, "GATE_NOT_FOUND", None
    if str(gate.get("gate_id")) != gate_id:
        return False, "WRONG_GATE_ID", gate

    # Fail closed: do NOT default missing gate channel to VERIFIED_CHANNEL_ID
    gate_channel = gate.get("human_gate_channel_id")
    if gate_channel is None or str(gate_channel).strip() == "":
        return False, "CHANNEL_ID_MISSING", gate
    expected_channel = str(gate_channel).strip()
    # When present, still require match to verified channel bind
    if expected_channel != VERIFIED_CHANNEL_ID:
        return False, "WRONG_CHANNEL", gate
    if str(channel_id) != expected_channel:
        return False, "WRONG_CHANNEL", gate

    gate_channel_name = gate.get("human_gate_channel_name")
    if gate_channel_name is None or str(gate_channel_name).strip() == "":
        return False, "CHANNEL_NAME_MISSING", gate
    ch_name = _normalize_channel_name(str(gate_channel_name))
    expected_name = _normalize_channel_name(HUMAN_GATE_CHANNEL_NAME)
    if ch_name != expected_name:
        return False, "CHANNEL_NAME_MISMATCH", gate

    if not gate.get("discord_message_id"):
        return False, "GATE_MESSAGE_NOT_BOUND", gate
    if str(message_id) != str(gate.get("discord_message_id")):
        return False, "WRONG_MESSAGE_ID", gate

    if not authorized_approver(user_id):
        return False, "UNAUTHORIZED_APPROVER", gate

    if gate.get("status") == "CONSUMED":
        return False, "APPROVAL_USED", gate
    if gate.get("status") == "STALE":
        return False, "GATE_STALE", gate
    if gate.get("status") == "DENIED" and action == "APPROVE":
        return False, "GATE_DENIED", gate

    # Class 6: fail-closed expiry — malformed expires_at rejects
    exp, exp_err = _parse_expiry(gate.get("expires_at"))
    if exp_err:
        return False, exp_err, gate
    if exp is not None:
        now = datetime.now(timezone.utc)
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if now > exp:
            return False, "GATE_EXPIRED", gate

    # Required bind fields — PR_MERGE gates need head/diff/supervisor/pr.
    # ROADMAP_TRANSITION gates need advance_from/advance_to only (never merge binds).
    gate_type = str(gate.get("gate_type") or "")
    requested = str(gate.get("requested_action") or "")
    is_roadmap_transition = (
        gate_type == "ROADMAP_TRANSITION"
        or requested == "ADVANCE_ROADMAP"
    )
    if is_roadmap_transition:
        for req_key, reason in (
            ("advance_from", "ADVANCE_FROM_MISSING"),
            ("advance_to", "ADVANCE_TO_MISSING"),
        ):
            if gate.get(req_key) in (None, ""):
                return False, reason, gate
        # Explicit: transition gates must never carry merge execution authority
        if requested == "MERGE_APPROVED_PR":
            return False, "MERGE_ACTION_FORBIDDEN_ON_TRANSITION", gate
    else:
        for req_key, reason in (
            ("bound_head", "WRONG_HEAD"),
            ("bound_diff_sha256", "WRONG_COMPLETE_SHA"),
            ("supervisor_review_id", "SUPERVISOR_REVIEW_MISMATCH"),
            ("pr_number", "WRONG_PR"),
        ):
            if gate.get(req_key) in (None, ""):
                return False, reason, gate

    # PYTHON_GATE_INTERNAL_BIND_VALIDATION:
    # When claimed is omitted (None), skip cross-claimed checks — do NOT invent
    # claimed from gate and call it live/remote validation. Gate bind fields
    # above are still required (internal consistency only).
    # When claimed is provided, compare claimed ↔ gate fields.
    _ = PROOF_LAYER_INTERNAL  # document proof layer for auditors/tests
    if claimed is not None:
        claimed_map = dict(claimed)
        if is_roadmap_transition:
            checks = (
                ("action", "requested_action", "ACTION_MISMATCH"),
                ("scope", "scope", "SCOPE_MISMATCH"),
                ("stage_id", "stage_id", "STAGE_MISMATCH"),
                ("run_id", "run_id", "RUN_MISMATCH"),
                ("advance_from", "advance_from", "ADVANCE_FROM_MISMATCH"),
                ("advance_to", "advance_to", "ADVANCE_TO_MISMATCH"),
            )
        else:
            checks = (
                ("pr_number", "pr_number", "WRONG_PR"),
                ("remote_head", "bound_head", "WRONG_HEAD"),
                ("complete_diff_sha256", "bound_diff_sha256", "WRONG_COMPLETE_SHA"),
                ("supervisor_review_id", "supervisor_review_id", "SUPERVISOR_REVIEW_MISMATCH"),
                ("scope", "scope", "SCOPE_MISMATCH"),
                ("stage_id", "stage_id", "STAGE_MISMATCH"),
                ("run_id", "run_id", "RUN_MISMATCH"),
                ("branch", "branch", "BRANCH_MISMATCH"),
            )
        for claim_key, gate_key, reason in checks:
            if (
                claim_key in claimed_map
                and claimed_map[claim_key] is not None
                and claimed_map[claim_key] != ""
            ):
                left = claimed_map[claim_key]
                right = gate.get(gate_key)
                if str(left).strip().lower() != str(right or "").strip().lower():
                    return False, reason, gate

    scope = str(gate.get("scope") or "")
    if "TEST_ONLY" in scope:
        # Fail closed: TEST_ONLY walls must be explicit JSON booleans on the gate
        for field in ("non_production", "merge_forbidden", "authorizes_real_actions"):
            if field not in gate:
                return False, "TEST_ONLY_FIELD_MISSING", gate
            if gate.get(field) is None:
                return False, "TEST_ONLY_FIELD_NULL", gate
            if not isinstance(gate.get(field), bool):
                # Reject string "true"/"YES"/numbers — True/False only
                return False, "TEST_ONLY_FIELD_WRONG_TYPE", gate
        if gate.get("non_production") is not True:
            return False, "TEST_ONLY_WALLS_FAIL", gate
        if gate.get("merge_forbidden") is not True:
            return False, "TEST_ONLY_WALLS_FAIL", gate
        if gate.get("authorizes_real_actions") is not False:
            return False, "TEST_ONLY_WALLS_FAIL", gate
    elif gate.get("merge_forbidden") is True:
        if gate.get("authorizes_real_actions") is True:
            return False, "TEST_ONLY_WALLS_FAIL", gate

    updated, reason = apply_decision(
        gate, action.upper().replace("ALLOW", "APPROVE"), user_id
    )
    ok = reason in (
        "DETAILS_NO_AUTHORITY",
        "DENIED",
        "APPROVED_NOT_EXECUTED",
        "APPROVE_IDEMPOTENT",
    )
    return ok, reason, updated


async def _ack_interaction(interaction: Any) -> tuple[bool, str]:
    """Prefer component deferUpdate; fallback defer(ephemeral). ACK grants no authority."""
    resp = getattr(interaction, "response", None)
    if resp is None:
        return False, "NO_RESPONSE"
    # Prefer deferUpdate (type 6) for message components when available
    if hasattr(resp, "defer_update"):
        try:
            await resp.defer_update()
            return True, "deferUpdate"
        except Exception:
            pass
    if hasattr(resp, "defer"):
        try:
            # discord.py: defer(ephemeral=True) for reply-style ACK
            await resp.defer(ephemeral=True)
            return True, "deferReply"
        except TypeError:
            try:
                await resp.defer()
                return True, "deferReply"
            except Exception:
                return False, "DEFER_FAILED"
        except Exception:
            return False, "DEFER_FAILED"
    return False, "NO_DEFER_API"


def build_discord_handler_factory() -> Callable:
    def factory(native: Any, adapter: Any = None) -> None:
        """Register on discord.py commands.Bot WITHOUT overwriting core listeners.

        Residual-12: idempotent — repeated factory(native) must NOT add another
        Rick on_interaction listener. Marker is set ONLY after successful
        add_listener/listen registration.
        """
        if native is None:
            return

        # Exactly-once guard: durable in-process marker on the native gateway
        existing = getattr(native, "_rick_human_gate_handler", None)
        if existing == HANDLER_MARKER:
            return

        async def on_rick_human_gate_interaction(interaction: Any) -> None:
            try:
                data = getattr(interaction, "data", None) or {}
                custom_id = ""
                if isinstance(data, dict):
                    custom_id = str(data.get("custom_id") or "")
                else:
                    custom_id = str(getattr(data, "custom_id", "") or "")
                if not custom_id.lower().startswith("rick_hg:"):
                    return  # not our namespace — leave to Hermes core

                ack_ok, ack_method = await _ack_interaction(interaction)
                if not ack_ok:
                    try:
                        if hasattr(interaction, "response") and hasattr(
                            interaction.response, "send_message"
                        ):
                            if not getattr(interaction.response, "is_done", lambda: False)():
                                await interaction.response.send_message(
                                    "Rick human-gate: INTERACTION_ACK_FAILED (no authority).",
                                    ephemeral=True,
                                )
                    except Exception:
                        pass
                    return

                m = CUSTOM_ID_RE.match(custom_id.strip())
                if not m:
                    try:
                        await interaction.followup.send(
                            "Rick human-gate: unrecognized custom_id (no authority).",
                            ephemeral=True,
                        )
                    except Exception:
                        pass
                    return

                gate_id, action = m.group(1), m.group(2).upper()
                if action == "ALLOW":
                    action = "APPROVE"
                channel_id = str(
                    getattr(getattr(interaction, "channel", None), "id", "")
                    or getattr(interaction, "channel_id", "")
                    or ""
                )
                message = getattr(interaction, "message", None)
                message_id = str(getattr(message, "id", "") or "")
                user = getattr(interaction, "user", None)
                user_id = str(getattr(user, "id", "") or "")

                # PYTHON_GATE_INTERNAL_BIND_VALIDATION: claimed=None skips
                # cross-claimed remote proof; gate bind fields still required.
                ok, reason, _gate = validate_and_decide(
                    gate_id, action, channel_id, message_id, user_id, claimed=None
                )
                text = (
                    f"Rick human-gate: {reason}\n"
                    f"ACK_METHOD={ack_method}\n"
                    f"ACK_NO_AUTHORITY=YES\n"
                    f"LIVE_AUTHORITY_EXECUTED=NO\n"
                    f"MERGE_AUTHORIZED=NO\n"
                    f"ok={ok}"
                )
                try:
                    await interaction.followup.send(text, ephemeral=True)
                except Exception:
                    pass
            except Exception:
                # Never crash the Hermes gateway event loop
                return

        # Class 7: require add_listener/listen — refuse event() overwrite of core
        registered = False
        if hasattr(native, "add_listener"):
            native.add_listener(on_rick_human_gate_interaction, "on_interaction")
            registered = True
        elif hasattr(native, "listen"):
            native.listen("on_interaction")(on_rick_human_gate_interaction)
            registered = True
        else:
            raise RuntimeError(
                "HANDLER_LISTENER_API_MISSING: refuse event() overwrite of core "
                "on_interaction — need add_listener or listen"
            )

        if not registered:
            raise RuntimeError("HANDLER_LISTENER_REGISTRATION_FAILED")

        # Marker ONLY after successful listener registration
        setattr(native, "_rick_human_gate_handler", HANDLER_MARKER)

        # Strongest runtime proof: listener actually installed
        write_plugin_runtime_proof_after_listener()

    factory._rick_human_gate_handler = HANDLER_MARKER  # type: ignore[attr-defined]
    factory._handler_source_file = HANDLER_SOURCE_FILE  # type: ignore[attr-defined]
    return factory

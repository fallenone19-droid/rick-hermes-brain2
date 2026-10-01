"""
ACK-first Discord MESSAGE_COMPONENT handler for Rick human-gate custom_ids.

Order (required):
  1) recognize rick_hg: namespace
  2) defer/ACK Discord interaction (NO authority)
  3) parse custom_id
  4) load durable gate JSON
  5) validate channel / message / gate / approver / status
  6) record bounded decision only
  7) finalize Discord UI message

Never opens Business Operations Gate / Decision D / merge execution.
"""

from __future__ import annotations

import json
import os
import re
import tempfile
from pathlib import Path
from typing import Any, Callable, Optional

CUSTOM_ID_RE = re.compile(
    r"^rick_hg:(dhg_[a-f0-9]+):(APPROVE|ALLOW|DENY|DETAILS)$",
    re.IGNORECASE,
)
VERIFIED_CHANNEL_ID = "1555002829209600060"
HANDLER_SOURCE_FILE = "handler.py"
HANDLER_MARKER = "RICK_HUMAN_GATE_DISCORD_COMPONENT_HANDLER_V1"


def gate_store_dirs() -> list[Path]:
    dirs: list[Path] = []
    env = os.environ.get("RICK_DISCORD_HUMAN_GATE_DIR")
    if env:
        dirs.append(Path(env))
    local = os.environ.get("LOCALAPPDATA") or os.environ.get("HOME") or ""
    if local:
        if os.environ.get("LOCALAPPDATA"):
            dirs.append(Path(local) / "hermes" / "rick-discord-human-gates")
        else:
            dirs.append(Path(local) / ".hermes" / "rick-discord-human-gates")
    # Repo-relative fallbacks when running near a checkout
    cwd = Path.cwd()
    dirs.append(cwd / ".hermes" / "development" / "slice-b-live-e2e-gates")
    dirs.append(cwd / ".hermes" / "development" / "discord-human-gates")
    return dirs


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
    raw = p.read_text(encoding="utf-8-sig")
    return json.loads(raw)


def save_gate(gate: dict[str, Any]) -> None:
    gate_id = gate["gate_id"]
    p = find_gate_path(gate_id)
    if not p:
        # Prefer primary env/store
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


def authorized_approver(user_id: str) -> bool:
    allowed: list[str] = []
    for key in ("RICK_HUMAN_GATE_APPROVER_IDS", "DISCORD_ALLOWED_USERS"):
        raw = os.environ.get(key) or ""
        allowed.extend([s.strip() for s in raw.split(",") if s.strip()])
    if not allowed:
        # Fail closed for live Discord snowflakes unless allowlist present;
        # MICHAEL aliases retained for fixture/cloud tests.
        allowed = ["MICHAEL", "michael", "owner"]
    uid = (user_id or "").strip()
    if not uid:
        return False
    return any(a.lower() == uid.lower() for a in allowed)


def apply_decision(gate: dict[str, Any], action: str, actor: str) -> tuple[dict[str, Any], str]:
    from datetime import datetime, timezone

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
        return gate, "DENIED"
    # APPROVE / ALLOW
    if status == "APPROVED":
        return gate, "APPROVE_IDEMPOTENT"
    if status != "PENDING":
        return gate, f"GATE_STATUS_{status}"
    gate["status"] = "APPROVED"
    gate["approved_by"] = actor
    gate["approved_at"] = now
    save_gate(gate)
    return gate, "APPROVED_NOT_EXECUTED"


def validate_and_decide(
    gate_id: str,
    action: str,
    channel_id: str,
    message_id: str,
    user_id: str,
) -> tuple[bool, str, Optional[dict[str, Any]]]:
    gate = load_gate(gate_id)
    if not gate:
        return False, "GATE_NOT_FOUND", None
    expected_channel = str(gate.get("human_gate_channel_id") or VERIFIED_CHANNEL_ID)
    if str(channel_id) != expected_channel:
        return False, "WRONG_CHANNEL", gate
    if not gate.get("discord_message_id"):
        return False, "GATE_MESSAGE_NOT_BOUND", gate
    if str(message_id) != str(gate.get("discord_message_id")):
        return False, "WRONG_MESSAGE_ID", gate
    if str(gate.get("gate_id")) != gate_id:
        return False, "WRONG_GATE_ID", gate
    if not authorized_approver(user_id):
        return False, "UNAUTHORIZED_APPROVER", gate
    if gate.get("status") == "CONSUMED":
        return False, "APPROVAL_USED", gate
    if gate.get("status") == "STALE":
        return False, "GATE_STALE", gate
    if gate.get("status") == "DENIED" and action == "APPROVE":
        return False, "GATE_DENIED", gate

    # TEST-ONLY gates must never execute real merge
    scope = str(gate.get("scope") or "")
    if "TEST_ONLY" in scope or gate.get("merge_forbidden") is True:
        # still allow recording APPROVE/DENY/DETAILS on durable gate
        pass

    updated, reason = apply_decision(gate, action.upper().replace("ALLOW", "APPROVE"), user_id)
    ok = reason in (
        "DETAILS_NO_AUTHORITY",
        "DENIED",
        "APPROVED_NOT_EXECUTED",
        "APPROVE_IDEMPOTENT",
    )
    return ok, reason, updated


def build_discord_handler_factory() -> Callable:
    def factory(native: Any, adapter: Any = None) -> None:
        """Register on discord.py commands.Bot (native)."""
        if native is None:
            return

        @native.event
        async def on_interaction(interaction: Any) -> None:
            try:
                data = getattr(interaction, "data", None) or {}
                custom_id = ""
                if isinstance(data, dict):
                    custom_id = str(data.get("custom_id") or "")
                else:
                    custom_id = str(getattr(data, "custom_id", "") or "")
                if not custom_id.lower().startswith("rick_hg:"):
                    return  # not our namespace — leave to Hermes core

                # 1) ACK first — grants NO authority
                ack_ok = False
                try:
                    if hasattr(interaction, "response") and hasattr(
                        interaction.response, "defer"
                    ):
                        await interaction.response.defer(ephemeral=True)
                        ack_ok = True
                except Exception:
                    ack_ok = False
                if not ack_ok:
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

                ok, reason, _gate = validate_and_decide(
                    gate_id, action, channel_id, message_id, user_id
                )
                # Explicit walls in every response
                text = (
                    f"Rick human-gate: {reason}\n"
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

        # Marker attribute for packaging / runtime probes
        setattr(native, "_rick_human_gate_handler", HANDLER_MARKER)

    factory._rick_human_gate_handler = HANDLER_MARKER  # type: ignore[attr-defined]
    factory._handler_source_file = HANDLER_SOURCE_FILE  # type: ignore[attr-defined]
    return factory

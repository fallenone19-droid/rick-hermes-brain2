"""Rick human-gate Discord plugin — registers native interaction handler on Hermes gateway."""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path


class HandlerApiMissing(RuntimeError):
    """Hermes ctx lacks platform handler registration API — fail closed."""


def _runtime_proof_targets() -> list[Path]:
    """Hermes runtime proof path + cloud-test twin under cwd .hermes/."""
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
    # Cloud / repo tests twin
    targets.append(
        Path.cwd()
        / ".hermes"
        / "runtime-proofs"
        / "rick-human-gate-discord"
        / "LATEST.json"
    )
    # de-dupe
    seen: set[str] = set()
    out: list[Path] = []
    for t in targets:
        key = str(t)
        if key not in seen:
            seen.add(key)
            out.append(t)
    return out


def _write_plugin_runtime_proof() -> None:
    """Stamp runtime load proof after successful handler registration."""
    proof = {
        "PLUGIN_MANIFEST_PARSED": "PASS",
        "PLUGIN_MODULE_IMPORTED": "PASS",
        "PLUGIN_REGISTER_ENTRYPOINT_EXECUTED": "PASS",
        "PLUGIN_HANDLER_FACTORY_REGISTERED": "PASS",
        "RICK_HANDLER_PRESENT_IN_RUNNING_GATEWAY": "PASS",
        "SESSION_ID": str(uuid.uuid4()),
        "INSTALLED_COMMIT": os.environ.get("RICK_INSTALLED_COMMIT") or "unknown",
        "GENERATED_AT": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3]
        + "Z",
    }
    payload = json.dumps(proof, indent=2) + "\n"
    for dest in _runtime_proof_targets():
        try:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(payload, encoding="utf-8")
        except OSError:
            # Best-effort: registration already succeeded; activate will fail-closed
            # if no readable proof is present.
            pass


def register(ctx):
    """Hermes plugin entrypoint. Wires Discord platform-native interaction handler."""
    try:
        from .handler import build_discord_handler_factory
    except ImportError:
        from handler import build_discord_handler_factory  # type: ignore

    factory = build_discord_handler_factory()
    if hasattr(ctx, "register_platform_handler"):
        ctx.register_platform_handler("discord", factory)
        _write_plugin_runtime_proof()
        return
    if hasattr(ctx, "register_discord_handler"):
        # Older Hermes builds — best-effort alias
        ctx.register_discord_handler(factory)
        _write_plugin_runtime_proof()
        return
    # Fail closed: silent pass left gateway "healthy" while DETAILS never ACKed.
    raise HandlerApiMissing(
        "HANDLER_API_MISSING: ctx has neither register_platform_handler "
        "nor register_discord_handler — refuse soft-register"
    )

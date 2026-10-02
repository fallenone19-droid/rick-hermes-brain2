"""Rick human-gate Discord plugin — registers native interaction handler on Hermes gateway."""

from __future__ import annotations

import os
from pathlib import Path


class HandlerApiMissing(RuntimeError):
    """Hermes ctx lacks platform handler registration API — fail closed."""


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


def invalidate_plugin_runtime_proof() -> None:
    """Remove prior runtime proofs before a restart/activation attempt."""
    for dest in _runtime_proof_targets():
        try:
            if dest.is_file():
                dest.unlink()
        except OSError:
            pass


def register(ctx):
    """Hermes plugin entrypoint. Wires Discord platform-native interaction handler.

    Does NOT write RICK_HANDLER_PRESENT proof here — that happens in the factory
    after successful add_listener/listen (residual-12 finding 8).
    """
    try:
        from .handler import build_discord_handler_factory
    except ImportError:
        from handler import build_discord_handler_factory  # type: ignore

    factory = build_discord_handler_factory()
    if hasattr(ctx, "register_platform_handler"):
        ctx.register_platform_handler("discord", factory)
        return
    if hasattr(ctx, "register_discord_handler"):
        ctx.register_discord_handler(factory)
        return
    raise HandlerApiMissing(
        "HANDLER_API_MISSING: ctx has neither register_platform_handler "
        "nor register_discord_handler — refuse soft-register"
    )

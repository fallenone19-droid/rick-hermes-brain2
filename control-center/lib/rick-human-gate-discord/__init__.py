"""Rick human-gate Discord plugin — registers native interaction handler on Hermes gateway."""

from __future__ import annotations


class HandlerApiMissing(RuntimeError):
    """Hermes ctx lacks platform handler registration API — fail closed."""


def register(ctx):
    """Hermes plugin entrypoint. Wires Discord platform-native interaction handler."""
    try:
        from .handler import build_discord_handler_factory
    except ImportError:
        from handler import build_discord_handler_factory  # type: ignore

    factory = build_discord_handler_factory()
    if hasattr(ctx, "register_platform_handler"):
        ctx.register_platform_handler("discord", factory)
        return
    if hasattr(ctx, "register_discord_handler"):
        # Older Hermes builds — best-effort alias
        ctx.register_discord_handler(factory)
        return
    # Fail closed: silent pass left gateway "healthy" while DETAILS never ACKed.
    raise HandlerApiMissing(
        "HANDLER_API_MISSING: ctx has neither register_platform_handler "
        "nor register_discord_handler — refuse soft-register"
    )

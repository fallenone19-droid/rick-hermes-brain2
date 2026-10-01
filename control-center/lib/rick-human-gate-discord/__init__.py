"""Rick human-gate Discord plugin — registers native interaction handler on Hermes gateway."""

from __future__ import annotations


def register(ctx):
    """Hermes plugin entrypoint. Wires Discord platform-native interaction handler."""
    try:
        from .handler import build_discord_handler_factory
    except ImportError:
        from handler import build_discord_handler_factory  # type: ignore

    factory = build_discord_handler_factory()
    if hasattr(ctx, "register_platform_handler"):
        ctx.register_platform_handler("discord", factory)
    elif hasattr(ctx, "register_discord_handler"):
        # Older Hermes builds — best-effort alias
        ctx.register_discord_handler(factory)
    else:
        # Fail soft at register time; packaging smoke asserts source presence.
        # Runtime without the API cannot ACK — documented as HANDLER_API_MISSING.
        pass

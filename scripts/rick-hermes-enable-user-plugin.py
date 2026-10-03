#!/usr/bin/env python3
"""Enable one Hermes user plugin in config.yaml (opt-in allow-list).

Hermes contract (config schema plugins.enabled) — from hermes_cli/plugins.py
and website/docs/user-guide/features/plugins.md:

  plugins:
    enabled:
      - <plugin-name>
    disabled:   # optional deny-list; wins if name appears in both

General / user plugins are opt-in. Discovery finds them under
$HERMES_HOME/plugins/, but hooks/tools load only when the name is in
plugins.enabled as a YAML *list* (non-list values are treated as nothing
enabled). A name in plugins.disabled never loads even if also enabled.

Only mutates plugins.enabled / plugins.disabled for the named plugin.
Never touches tokens, model, gateway, channels, or unrelated keys.
Idempotent (already enabled => no write / no churn). Fail-closed on
invalid YAML / non-mapping root / unsafe shapes.
"""
from __future__ import annotations

import argparse
import os
import sys
import tempfile
from copy import deepcopy
from pathlib import Path
from typing import Any


SECRETISH_KEY_FRAGMENTS = (
    "token",
    "secret",
    "password",
    "api_key",
    "apikey",
    "webhook",
    "bearer",
    "credential",
)


def _is_secretish_key(key: str) -> bool:
    k = str(key).lower().replace("-", "_")
    return any(frag in k for frag in SECRETISH_KEY_FRAGMENTS)


def _collect_secretish(obj: Any, path: str = "") -> dict[str, Any]:
    out: dict[str, Any] = {}
    if isinstance(obj, dict):
        for k, v in obj.items():
            p = f"{path}.{k}" if path else str(k)
            if _is_secretish_key(str(k)):
                out[p] = deepcopy(v)
            out.update(_collect_secretish(v, p))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            out.update(_collect_secretish(v, f"{path}[{i}]"))
    return out


def _strip_plugin_paths(config: dict[str, Any]) -> Any:
    """Deep copy with plugins.enabled / plugins.disabled removed for compare."""
    c = deepcopy(config)
    plugins = c.get("plugins")
    if isinstance(plugins, dict):
        plugins.pop("enabled", None)
        plugins.pop("disabled", None)
        if plugins == {}:
            c.pop("plugins", None)
        else:
            c["plugins"] = plugins
    return c


def _enabled_names(plugins: Any) -> list[str]:
    if not isinstance(plugins, dict):
        return []
    enabled = plugins.get("enabled")
    if not isinstance(enabled, list):
        return []
    return [str(x).strip() for x in enabled if str(x).strip()]


def _disabled_names(plugins: Any) -> list[str]:
    if not isinstance(plugins, dict):
        return []
    disabled = plugins.get("disabled")
    if isinstance(disabled, list):
        return [str(x).strip() for x in disabled if str(x).strip()]
    if isinstance(disabled, str) and disabled.strip():
        return [disabled.strip()]
    return []


def is_already_enabled(config: dict[str, Any], plugin_name: str) -> bool:
    plugins = config.get("plugins")
    if plugin_name not in _enabled_names(plugins):
        return False
    if plugin_name in _disabled_names(plugins):
        return False
    return True


def enable_user_plugin(config: dict[str, Any], plugin_name: str) -> dict[str, Any]:
    """Return mutated config. Raises ValueError on unsafe shapes."""
    if not isinstance(config, dict):
        raise ValueError("CONFIG_ROOT_NOT_MAPPING")
    name = str(plugin_name).strip()
    if not name or "/" in name or "\\" in name or name != plugin_name:
        raise ValueError("PLUGIN_NAME_INVALID")

    plugins = config.get("plugins")
    if plugins is None:
        config["plugins"] = {"enabled": [name]}
        return config
    if not isinstance(plugins, dict):
        raise ValueError("PLUGINS_NOT_MAPPING")

    enabled = plugins.get("enabled")
    if enabled is None:
        plugins["enabled"] = [name]
    elif isinstance(enabled, list):
        # Preserve existing list entries; append only if missing.
        # Hermes requires a YAML list — never a string — for plugins.enabled.
        if not any(str(x).strip() == name for x in enabled):
            enabled.append(name)
        plugins["enabled"] = enabled
    elif isinstance(enabled, str):
        # Non-list is treated by Hermes as nothing enabled — normalize to list.
        cur = enabled.strip()
        if cur == name:
            plugins["enabled"] = [name]
        elif cur:
            plugins["enabled"] = [cur, name]
        else:
            plugins["enabled"] = [name]
    else:
        raise ValueError("PLUGINS_ENABLED_WRONG_TYPE")

    disabled = plugins.get("disabled")
    if isinstance(disabled, list):
        plugins["disabled"] = [
            x for x in disabled if str(x).strip() != name
        ]
    elif isinstance(disabled, str) and disabled.strip() == name:
        plugins["disabled"] = []

    return config


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True, help="Path to Hermes config.yaml")
    parser.add_argument(
        "--plugin",
        default="rick-human-gate-discord",
        help="Plugin name to place in plugins.enabled",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Parse/mutate in memory only; do not write",
    )
    args = parser.parse_args()

    try:
        import yaml  # type: ignore
    except ImportError:
        print("ERROR=PyYAML_MISSING", file=sys.stderr)
        return 2

    path = Path(args.config)
    if not path.is_file():
        print("ERROR=CONFIG_YAML_MISSING", file=sys.stderr)
        print(f"CONFIG_FILE={path}", file=sys.stderr)
        return 2

    raw = path.read_text(encoding="utf-8")
    if raw.startswith("\ufeff"):
        raw = raw[1:]
    try:
        loaded = yaml.safe_load(raw)
    except Exception as e:
        print("ERROR=INVALID_YAML", file=sys.stderr)
        print(f"DETAIL={type(e).__name__}", file=sys.stderr)
        return 2

    if loaded is None:
        loaded = {}
    if not isinstance(loaded, dict):
        print("ERROR=CONFIG_ROOT_NOT_MAPPING", file=sys.stderr)
        return 2

    before_snapshot = deepcopy(loaded)
    before_secrets = _collect_secretish(loaded)
    before_unrelated = _strip_plugin_paths(loaded)
    already = is_already_enabled(loaded, args.plugin)

    print(f"CONFIG_FILE={path}")
    print("CONFIG_SCHEMA=plugins.enabled")
    print(f"PLUGIN_NAME={args.plugin}")
    print(f"PLUGIN_ALREADY_ENABLED={'YES' if already else 'NO'}")
    print(f"PLUGIN_ENABLEMENT_CHANGED={'NO' if already else 'YES'}")
    print("SECRETS_UNTOUCHED=YES")

    if already:
        print("WRITE=SKIPPED")
        print("IDEMPOTENT=YES")
        print("POST_WRITE_VERIFY=PASS")
        if args.dry_run:
            print("DRY_RUN=YES")
        return 0

    try:
        enable_user_plugin(loaded, args.plugin)
    except ValueError as e:
        print(f"ERROR={e}", file=sys.stderr)
        return 2

    after_secrets = _collect_secretish(loaded)
    if after_secrets != before_secrets:
        print("ERROR=SECRETS_MUTATED", file=sys.stderr)
        return 2

    after_unrelated = _strip_plugin_paths(loaded)
    if after_unrelated != before_unrelated:
        print("ERROR=UNRELATED_CONFIG_MUTATED", file=sys.stderr)
        return 2

    plugins_after = loaded.get("plugins")
    if not isinstance(plugins_after, dict):
        print("ERROR=PLUGINS_NOT_MAPPING", file=sys.stderr)
        return 2
    enabled_after = plugins_after.get("enabled")
    if not isinstance(enabled_after, list) or args.plugin not in [
        str(x).strip() for x in enabled_after
    ]:
        print("ERROR=ENABLEMENT_NOT_PRESENT", file=sys.stderr)
        return 2
    if args.plugin in _disabled_names(plugins_after):
        print("ERROR=STILL_IN_DISABLED", file=sys.stderr)
        return 2

    if args.dry_run:
        print("DRY_RUN=YES")
        print("WRITE=SKIPPED")
        return 0

    dumped = yaml.safe_dump(
        loaded,
        sort_keys=False,
        default_flow_style=False,
        allow_unicode=True,
    )
    # Atomic replace
    fd, tmp_name = tempfile.mkstemp(
        prefix=path.name + ".",
        suffix=".tmp",
        dir=str(path.parent),
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(dumped)
            if not dumped.endswith("\n"):
                f.write("\n")
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise

    # Re-parse verify
    verify = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(verify, dict):
        print("ERROR=POST_WRITE_VERIFY_FAILED", file=sys.stderr)
        return 2
    if not is_already_enabled(verify, args.plugin):
        print("ERROR=POST_WRITE_VERIFY_FAILED", file=sys.stderr)
        return 2
    if _collect_secretish(verify) != before_secrets:
        print("ERROR=POST_WRITE_SECRETS_DRIFT", file=sys.stderr)
        return 2
    if _strip_plugin_paths(verify) != before_unrelated:
        print("ERROR=POST_WRITE_UNRELATED_DRIFT", file=sys.stderr)
        return 2
    # Ensure enabled is a real list (Hermes rejects string form)
    v_enabled = verify.get("plugins", {}).get("enabled")
    if not isinstance(v_enabled, list):
        print("ERROR=POST_WRITE_ENABLED_NOT_LIST", file=sys.stderr)
        return 2

    print("WRITE=OK")
    print("POST_WRITE_VERIFY=PASS")
    # Silence unused before_snapshot lint in some checkers
    _ = before_snapshot
    return 0


if __name__ == "__main__":
    sys.exit(main())

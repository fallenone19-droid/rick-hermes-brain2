"""List installed Python packages whose metadata names a copyleft / non-commercial license. Run with the venv's python.
Prints one JSON list. Metadata only: bundled native libraries are covered by the notes in rick/toolkit/ASSETS.json."""
import importlib.metadata as m
import json
import re

BAD = re.compile(r"GPL|AGPL|LGPL|Lesser|General Public|Non-?Commercial|Community|SSPL|BUSL|Elastic", re.I)
flagged = []
for d in m.distributions():
    md = d.metadata
    raw = md.get("License") or ""
    blob = " ".join([md.get("License-Expression") or "", raw[:200]] + [c for c in (md.get_all("Classifier") or []) if c.startswith("License ::")])
    if BAD.search(blob):
        flagged.append({"name": md["Name"], "version": md["Version"], "license": (md.get("License-Expression") or raw[:60]).replace("\n", " ")})
print(json.dumps(sorted(flagged, key=lambda x: x["name"])))

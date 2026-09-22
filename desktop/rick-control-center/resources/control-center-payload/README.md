# Packaged Control Center payload

Generated at package/test time by:

```bash
npm run pack-control-center-payload
```

Contains the **current** Control Center application code from the build
commit (server.js, lib/, public/, migrations/) plus
`CONTROL_CENTER_PAYLOAD_MANIFEST.json`.

Excluded: `data/`, `.env`, secrets, tests, `node_modules`, logs, Git metadata.

On desktop startup the app deploys this payload to:

`/home/omni/rick-canonical-runtime/control-center`

preserving database, secrets, and logs. Normal installed use does **not**
require `/home/omni/rick-hermes-brain2` or PowerShell.

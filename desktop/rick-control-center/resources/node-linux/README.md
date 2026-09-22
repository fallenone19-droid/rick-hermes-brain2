# Private Linux Node runtime (packaged resource)

Do **not** commit Node tarballs.

At package time run:

```bash
npm run fetch-node-runtime
```

This downloads the official Node.js `v22.23.2` linux-x64 tarball from nodejs.org
and verifies the published SHA-256 before writing `node-v22.23.2-linux-x64.tar.xz`
here.

The Windows app provisions this into WSL at:

`/home/omni/.local/share/rick-control-center/runtime/node/`

Never use Windows `hermes\node\node.exe` against WSL SQLite paths.

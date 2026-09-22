# Release verification keys

## PRODUCTION_SIGNING

**NOT_CONFIGURED**

This directory is reserved for the **public** verification key used by Rick
Control Center to verify owner-approved release manifests (ed25519).

- Private signing keys must **never** be committed here or elsewhere in the repo.
- Until a production public key is provisioned by the owner, the desktop updater
  **fails closed** and will not download/install updates.
- Unit tests inject ephemeral keypairs at runtime; they do not use production keys.

### Expected production layout (future)

| File | Purpose |
|------|---------|
| `PRODUCTION_SIGNING.status` | `CONFIGURED` when live |
| `rick-desktop-release-v1.pem` | Public ed25519 key (SPKI PEM) |

`signature.publicKeyId` in release manifests must match the key file basename
(without `.pem`).

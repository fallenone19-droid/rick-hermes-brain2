# Decision: Michael can override one failed Inspector verdict with a password

- **Asked** (Claude Code to Michael, 2026-12-20 session): pull request 1250 failed inspection (grade F) on a design Michael had chosen. Claude Code reported that the code had no way to override a failed inspection.
- **Answered** by Michael in that chat, 2026-12-20: "Ok I wanna add an override function we built it we can make one but requires a password". After the first version failed inspection because its record could be forged, he was asked whether to rebuild it with signed records and answered: "Rebuild it signed". Recorded here by Claude Code because the chat is not in this repository.
- **What it means for the code:** with his password Michael can let one exact patch of one pull request past a failed inspection for 24 hours. The Supervisor and his Discord approval still follow. The record is signed; the doctor checks it against the public key on origin/main (`rick/inspector-override-public-key.json`). Code: `src/lib/rick-inspector/override.ts`. Lesson: L-054.
- **Not decided here:** the public key. It is pinned by a second pull request after Michael runs `set-password` himself.
- **To change it:** Michael says so. Removing the public key file from main turns the override off.

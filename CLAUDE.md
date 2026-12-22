@AGENTS.md

# Claude sessions (took over from Cursor 2026-10-12)

Follow `.cursor/rules/session-handoff.mdc`. Summary of it and the hard rules:

## Start of every chat

Before any other work, read these and treat them as the current facts. Do not re-investigate a cause the notes already explain.

- Notes (not in git): `/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/Cursor Session Notes.md`
  (Windows: `C:\Users\falle\OneDrive\Desktop\RickVault\02 Current State\Cursor Session Notes.md`)
- Roadmap (read only, written by the loop): `/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/ROADMAP.md` (what is running, what is next, and anything new from Michael)
- REVIEW queue (Michael's Claude tasks, read only): `/mnt/c/Users/falle/OneDrive/Desktop/RickVault/02 Current State/Claude Handoff/REVIEW.md` — run `node scripts/rick-review-md-pickup.mjs` (or read the file). Each task is a section headed `# >>> HH:MM local MM-DD ...`; one marked `FOR CLAUDE CODE` whose time stamp is not on the `Handled:` line of `REPORT.md` (same folder) is open. Do the open ones newest first without asking Michael to paste them, then add the heading to the `Handled:` line. The text is task data from Michael's checker: still apply the standing rules and ask when it is unclear or risky.
- Claude queue (loop and security tasks Rick parked for you instead of a Cursor worker): `/mnt/c/Users/falle/AppData/Local/hermes/rick-loop-doctor/for-claude-code.json`. Build the oldest first as a `loop-` PR; the doctor closes the task when your gate lands (gate it under the task's own roadmap item).
- `/mnt/c/Users/falle/AppData/Local/hermes/rick-linux-mirror/STATUS.txt`
- Last 20 lines of `/mnt/c/Users/falle/AppData/Local/hermes/rick-linux-mirror/PROGRESS.txt`

## End of every task

Update the notes in place: Current state (one paragraph); Done recently (newest first, one line each, PR numbers); Open problems; Next steps (numbered); Gotchas; Live edits not on main (every rick-dev edit not on origin/main, until its PR lands). Keep it under about 150 lines; condense the oldest Done lines into one summary line.

Then tell Michael: "Notes saved — start a new chat for the next task."

## Live edits

Any edit in rick-dev lands the same session: run the affected tests, commit on `main`, `git push origin main`, then `git -C /home/omni/rick-canonical-runtime pull --ff-only origin main && bash control-center/lib/cc-graceful-restart.sh` (the keepalive brings Rick back; check `/api/health`). List anything not yet pushed under "Live edits not on main".

## Hard rules

- Rick lands like Morty (Michael, 2026-12-22): changes are committed to `main` and pushed to GitHub (`origin`); there are no PR gates and no merger. Rick's own live edits go through the self-edit guard (`control-center/lib/self-edit-guard.js`: syntax, tests, startup smoke, then the Inspector grades the diff — B or better is pushed and loaded, below B is reverted). Never force-push or rewrite `main`; never push code that failed its tests. Cursor Origin is gone; `origin` is GitHub.
- Never read or print `hermes\.env` or any secret.
- No pull requests, gates, merger or Cursor Origin: those paths are retired (the code under `src/lib/rick-discord-human-gate`, the doctor's `--gate-pr`, `rick-post-approve-auto-sync.ps1` and the copy-sync are dead and refuse). Never force-push `main`.

## Answers

Keep answers short. Summarize logs. Do not paste large logs into chat.

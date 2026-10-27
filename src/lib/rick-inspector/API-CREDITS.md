# Inspector on API credits

Off by default. The Inspector signs in with the Claude login unless you switch this on.

## Switch it on
1. In the Console, create a key in the workspace where the monthly API credits were applied.
2. Paste it on the last line of `INSPECTOR_API_KEY.txt` in the Hermes folder. Lines starting with `#` are notes. Never paste it anywhere else.
3. In `RICK_INSPECTOR_API.json` set `"enabled": true`.
4. Check with `npx tsx scripts/rick-inspector-credits.mts`. Add `--test-call` to make one cheap call with the key alone (no login) and see that it works. Neither prints the key.
5. Set `cycleStartsOn` (1 to 28) to the day your credits renew.

## What it costs
Each inspection costs about $0.70 on average (range $0.30 to $13). `monthlyBudgetUsd` is 100, so roughly 150 inspections a month. At `switchBackAtPercent` (90 by default) of the cycle's spend the Inspector goes back to the login until the credits renew. Every call's cost is in `rick-inspections/api-spend.jsonl`.

## What could go wrong
- The key belongs to a workspace without the credits: calls are billed normally. Check the Console balance after the first day.
- A rejected key or no credits left: that grading is repeated at once on the Max plan login, and the key stays off until you replace the slot file (rejected) or the credits renew (no credits). Every grading adds a row to `rick-inspections/signins.jsonl` saying which sign-in it used (a doctor-log line for each row is a later change).
- The spend file cannot be read or written: the login is used, and one line says why in `rick-inspections/api-credits.log`.

## Files it keeps (in `rick-inspections/` of the Hermes folder)
- `api-spend.jsonl`: one row per call made with the key (time, cost). Missing = nothing spent. A damaged line or an unwritable folder means the login is used.
- `api-key-state.json`: written when the key is rejected or the credits run out. Missing = the key is fine. Unreadable = the key stays off until you delete the file.
- `signins.jsonl` and `signins.seen`: one row per grading (which sign-in, why). `signins.seen` is for the later doctor line. Missing is harmless: the next grading creates them.
- `api-credits.log`: one line each time the login is used because of a problem with the key, the slot or the spend file.

## Switching off, and the 70% and 100% points
- Off: set `"enabled": false` in `RICK_INSPECTOR_API.json` (or delete the key line in the slot file). The Inspector signs in with the Max plan login again at the next grading.
- `warnAtPercent` (70): when this share of the credit cycle's budget is used, the status script says so (`npx tsx scripts/rick-inspector-credits.mts`).
- `switchBackAtPercent` (default 90; set 100 to use the whole credit amount): at this share the Inspector uses the login until the credits renew. `monthlyBudgetUsd` (100) is the budget these percentages are of.

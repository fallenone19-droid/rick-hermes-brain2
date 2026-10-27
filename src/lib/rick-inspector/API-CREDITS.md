# Inspector on API credits

Off by default. The Inspector signs in with the Claude login unless you switch this on.

## Switch it on
1. In the Console, create a key in the workspace where the monthly API credits were applied.
2. Paste it on the last line of `INSPECTOR_API_KEY.txt` in the Hermes folder. Lines starting with `#` are notes. Never paste it anywhere else.
3. In `RICK_INSPECTOR_API.json` set `"enabled": true`.
4. Check with `npx tsx scripts/rick-inspector-credits.mts`. It never prints the key.

## What it costs
Each inspection costs about $0.70 on average (range $0.30 to $13). `monthlyBudgetUsd` is 100, so roughly 150 inspections a month. At `switchBackAtPercent` (90) of the month's spend the Inspector goes back to the login until next month. Every call's cost is in `rick-inspections/api-spend.jsonl`.

## What could go wrong
- The key belongs to a workspace without the credits: calls are billed normally. Check the Console balance after the first day.
- A rejected key: inspections wait until the key is fixed or `enabled` is set back to false. It does not fall back by itself.
- The spend file cannot be read or written: the login is used, and one line says why in `rick-inspections/api-credits.log`.

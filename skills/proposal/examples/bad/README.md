# Bad examples: proposal
## PR 591 (grade C)
- The approval packet was built from placeholders ("[Owner name, fill before send]", `owner-*-placeholder@example.invalid`, "123 Example Street") yet was titled "Batch 001 for Michael's approval": there was nothing real to approve. The CAN-SPAM self-check set `physicalAddress`, `optOutHonored` and `realSender` from "is the field non-empty", so the placeholder sender passed all of them and a test asserted that they passed. Lines 3, 4.
- Good and to keep: prices matched `websites.md` 2B exactly; draft-only; Michael approves each send.

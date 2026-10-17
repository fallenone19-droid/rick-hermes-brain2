# Bad examples: customer-service-bot
## PR 612 (grade C)
- The gate only COUNTED things (FAQ entries at least 3, fields at least 3, rules at least 2) and never read content; no test fed it a bad config. Routing was keyword intent only: a gas smell was not escalated even though a fixture called it an emergency. The deliverable was a library plus JSON: nothing a client could open. It also added a constants-only Control Center twin the task did not need. Lines 1, 2, 5, 6.
## PR 683 (B) leftovers
- Gate never shown failing; widget behaviour untested; a thin escalation list; committed `dist/` with timestamps and a 1:1 duplicate of the widget app. Lines 2, 4, 5.

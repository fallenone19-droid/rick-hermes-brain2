# Jobs panel on /chat, PR 1253: states

Taken by `node ui-states/job-board-1253/take-states.mjs` (a real Control Center, real Chrome, a temporary folder of receipts per state), each at 1920x1080, 1366x768 and 390x844.

- `state-empty-*.png`: no receipts. "Jobs (0)", "No jobs yet. Say "build me a ..." to start one."
- `state-mixed-*.png`: six receipts and one unreadable receipt file. Rick's finished job has "Send to Inspector"; his job that failed three inspections has "Send to Inspector again"; Morty's jobs are dimmed, carry his name and have no button; the job at the Inspector and the one sent back have no button. The unreadable file is skipped and the rest still show. A long job name is cut with "..." and the full name is in its tooltip.
- `state-long-*.png`: 14 receipts with a long unbroken word in each line. The panel shows 12 and scrolls up and down inside its own box (220px), so it never pushes the chat off the screen; the long word wraps.
- `mockup-approved.png`: the picture Michael approved in chat on 2026-12-20 ("Yes, use it").

The phone pictures are 500px wide files: Chrome will not make a window narrower than 500px, so `scripts/rick-ui-check.mjs` shows the page in a real 390px frame and the band on the right is empty window, not sideways scroll.

Not pictured: the moment after the button is pressed ("Sent to the Inspector...") and the Inspector's verdict arriving in the chat. Those are covered by `test/job-board-script.test.js`, which runs the real `public/job-board.js` through the click. Not checked: a real keyboard, a screen reader.

# Morty's page (/morty-chat), PR 1254: states

Taken by `node ui-states/morty-chat-1254/take-states.mjs`: a real Control Center, a stand-in for Morty's server, and real Chrome. For the answered and Morty-down states a driver script types a question and clicks the real "Ask Morty" button, so the pictures show what `public/morty-chat.js` put on the page. Each state is taken at 1920x1080, 1366x768 and 390x844.

- `state-empty-*.png`: the page as it opens.
- `state-answered-*.png`: a long answer with many lines, a 228-character word with no spaces, and the text `<b>not html</b>`. It is shown as text, wraps inside the card, and scrolls up and down inside its box past 60% of the screen height.
- `state-morty-down-*.png`: Morty's token file is missing. The status line says "Morty is not running (his token file is not there). Start him, then ask again." and the answer box stays hidden.

The phone pictures are 500px wide files: Chrome will not make a window narrower than 500px, so the page is shown in a real 390px frame on the left and the band on the right is the empty rest of the window. It is not sideways scroll: `RESULTS.json` has the page's own measured width in each picture (390 in a 390 window; 1350 in 1350; 1904 in 1904).

`RESULTS.json` also holds, per picture: the status line, whether the answer box has any child element (0: text only), whether it stays inside its card, the button off while waiting and on again after, the tab order (link, text box, button; all native, tabindex 0), and text contrast against the nearest solid background (lowest is 8.11 for the grey notes; 4.5 is the usual minimum). The script exits with an error if any of these is wrong.

Not checked here: pressing Tab and Enter on a real keyboard, and a screen reader.

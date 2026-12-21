# The Sandbox button on the chat box: state screenshots

Taken by `take-states.mjs` in a real Chrome against a real Control Center on a temporary data folder, with a real
sandbox over a stand-in home folder. Nothing here touches the real home folder or the real sandbox.

Run it again: `node ui-states/chat-sandbox-1250/take-states.mjs` (from `control-center`). It prints `STATES_OK 12 screenshots`
or the list of what is wrong, and rewrites `RESULTS.json`.

## The four states

| State | How the script gets there | What the page shows |
|---|---|---|
| `off` | the page as it loads | the button reads "Sandbox: off"; no status line |
| `on` | one click on the real button | "Sandbox: on" in the warning colour; the line "Sandbox is on. Nothing Rick does changes the real PC." |
| `holding` | the sandbox holds two changed files, then one click | the same line plus "The sandbox holds 2 changed files." and the buttons "Keep changes" and "Throw away" |
| `kept` | as `holding`, then a click on "Keep changes" and a yes | "Copied 2 changes onto the real PC."; the two buttons are gone; the stand-in real file now has the sandbox text |

In the first three states the script also reads the stand-in real file after the screenshot: it still holds its
original text. Only `kept` changes it.

## The three sizes

1920x1080, 1366x768 and 390x844. Chrome will not make a window narrower than 500 pixels, so the phone picture is
500 pixels wide with the page in a real 390-pixel frame on the left; the dark band on the right is the checking
page, not the app. On the phone the chat box is below the first screen, so the script scrolls it into view first.

## What was measured (RESULTS.json)

- No sideways scroll at any size: the page is exactly as wide as its window (1904, 1350 and 390 pixels).
- The Sandbox button is on screen and inside its row of buttons at every size.
- Text contrast of the button, the status line, "Keep changes" and Send: lowest 13.33 (4.5 is the bar).
- The status line holds text only, no markup.
- Keyboard order in the chat box: Keep changes, Throw away (both skipped while hidden), the message box, Attach,
  Sandbox, Send, New Chat.

## Not checked here

A screen reader, and a person pressing the button in a signed-in browser.

SKILL: THE EDGES AND THE END
Most bugs are at the edges. For every control, decide what happens in these cases and write the guard as the FIRST line of the handler:
- Empty or blank input: do nothing (use value.trim()).
- First and last position: the control that would go past the edge is not shown, or does nothing. An item in the last column has no "move right".
- After the end (last card answered, game won, list finished): set a finished flag. Every handler starts with `if (finished) return;` so nothing changes any more: no score, no counter, no text. Hiding or disabling the buttons is fine as well, but it is not enough on its own: the guard in the handler is what makes it true.
- The same button pressed twice, or a second action before the first is complete: decide and guard it.
- Zero, one and many items: the counts and the wording are right for each.

Example of the end guard:
  let index = 0, score = 0, finished = false;
  function answer(knew) {
    if (finished) return;            // first line: after the end nothing changes
    if (knew) score += 1;
    index += 1;
    if (index >= cards.length) finished = true;
    render();
  }

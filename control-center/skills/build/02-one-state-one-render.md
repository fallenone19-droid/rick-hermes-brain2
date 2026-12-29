SKILL: ONE PLACE FOR THE DATA, ONE FUNCTION THAT DRAWS
- Keep everything the page knows in plain variables at the top (the list, the position, the score, the applied coupon, the sort order, a finished flag).
- Write ONE render() that redraws everything on screen from those variables: lists, counts, totals, which buttons exist.
- Every click or key handler does two things only: change the variables, then call render(). Never change a count, a total or a label by hand inside a handler.
- Anything that stays on after it is set (a coupon, a filter, a sort, a chosen tab) is a variable too. render() applies it every time, so it is still applied after the next change.
- Never keep a worked-out value in a variable (a total, a discount amount, a count, a score text). Keep only what the user did (the quantities, the coupon code that was accepted) and work the rest out inside render() every time. A stored total goes stale the moment something else changes.
- Call render() once when the page loads, so the starting screen is right.

Example of the pattern:
  let items = []; let coupon = null;
  function total() { const sub = items.reduce((s, i) => s + i.price * i.qty, 0); return coupon ? sub * (1 - coupon.rate) : sub; }
  function render() { listEl.innerHTML = items.map(rowHtml).join(""); countEl.textContent = items.length; totalEl.textContent = total().toFixed(2); }
  addBtn.onclick = () => { const name = input.value.trim(); if (!name) return; items.push({ name, price: 1, qty: 1 }); input.value = ""; render(); };
  render();

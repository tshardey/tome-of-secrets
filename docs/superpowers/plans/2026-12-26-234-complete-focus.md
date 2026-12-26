# #234 — Focus after marking complete, one held-key guard, flaky purchase test

**Goal:** fix three items of #234, left over from the reviews of PR #237. Nothing else from the backlog.

## 1. Marking a curriculum prompt complete loses focus

**Confirmed** in Jest and in Chrome. The list re-renders and the ✓ button becomes a badge, so focus
drops to `<body>`. Only prompt lists have the button. Bingo cells and book club rows are completed by
finishing the linked book, so there is nothing to fix there.

- `handleMarkPromptComplete()` notes whether that prompt's ✓ button has focus and, after the
  re-render, calls `focus()` on the prompt's book selector (from PR #237: first button, no scroll,
  held key ignored).
- Focus lands on Link Book with no book linked, on "Tags & series" with one, and on Unlink in a build
  without a library catalogue, where the only other control is Delete.
- If the ✓ button did not have focus, nothing is focused.

## 2. `returnFocus()` stacks key listeners

**Confirmed:** three focus returns to one button left three guards. Each call made a new closure. The
guard becomes one shared function, which `addEventListener` adds to a button only once.

## 3. Flaky `purchase.spec.js:59`

**Rounding during the slide-up, not a short input.** The CSS height is always 44px. With the sheet
part-way up, Playwright's `boundingBox()` is sometimes off by 2^-14 px either way (43.99994 or
44.00006), one float32 step at those coordinates. It is exactly 44 once the sheet stops, so the test
now waits for the animation to finish. No tolerance is needed.

**Tests:** Jest for items 1 and 2; Playwright in `book-selector-dropdown.spec.js` for item 1 with Enter
and Space held, on phone and desktop; the purchase test repeated for item 3.

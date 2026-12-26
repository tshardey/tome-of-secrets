# #234 — Link Book focus, one dropdown at a time, flaky popover test

**Goal:** fix three items of #234, all left over from the review of PR #236. Nothing else from the backlog.

## 1. Picking a book for a curriculum prompt loses focus

**Confirmed** for prompt lists, bingo cells and book clubs. Linking emits `EXTERNAL_CURRICULUM_CHANGED` /
`BOOKS_CHANGED`, and `renderCurriculums()` replaces the whole list. A shelf or online pick adds the
book first, so the list is replaced before `onSelect` even runs.

- `renderCurriculums()` notes which selector has focus (its controls or its open dropdown) and focuses
  the same prompt's new one. This covers both call sites, every kind of pick, and Unlink.
- The selector gains `hasFocus()` and `focus()`; `focus()` is the line PR #236 added to `render()`
  (first button, `preventScroll`), now shared.
- After a pick the prompt shows the book with "Tags & series" and "Unlink"; focus lands on the first.
  A book club's Link Book button is still there after a pick, so focus returns to it.
- If no selector has focus, nothing is focused.

## 2. Two dropdowns open at once

**Confirmed.** The button stops its click from propagating, so another open dropdown's outside-click
handler never sees it. `bookSelector.js` keeps one module-level "close the open dropdown" function,
called before a new one opens. It is the normal `closeDropdown()`, so listeners and the observer go
too; the new search box takes focus afterwards.

## 3. Flaky `library-link-popover.spec.js:133`

**Not rounding and not an overflow.** The popover opens exactly 4px above the button. The hovered
`.rpg-btn` then lifts 1px (animated `translateY(-1px)`), so the gap shrinks to 3px. The test allowed
0.5px and failed when it measured late in the animation. The tolerance now covers the 1px lift.

**Tests:** Jest for both fixes (every curriculum type and body/drawer mode pair, listener cleanup,
focus not stolen); Playwright in `book-selector-dropdown.spec.js` for keyboard, mouse and touch.

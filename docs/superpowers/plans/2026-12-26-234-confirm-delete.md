# #234 — Ask before deleting a curriculum or category

**Goal:** deleting a curriculum or category asks first, with the existing `confirmDialog`. Single prompts and
club books are still deleted straight away.

## Wording

Title: `Delete curriculum “Name”?` or `Delete category “Name”?`; without a name, `Delete this unnamed category?`.
Buttons: Cancel, and `Delete curriculum` or `Delete category`.

| Case | Body starts with |
|---|---|
| Prompt list | This also deletes its 3 categories and 34 prompts. |
| Book club | This also deletes its list of 2 books. |
| Bingo board | This also deletes its board of 24 prompts. |
| Category | This also deletes its 3 prompts. |
| Nothing inside | It is empty. |

- Then, if any books are linked, "Linked books stay in your Library." (true: neither delete touches the book itself),
  and always "This can't be undone."
- An empty one asks too: one rule, and the name itself is still lost.
- Names are shown as text (`textContent`), cut to 80 characters so the buttons stay on screen.
- The counts are read when Delete is clicked, after a name field being left has saved.

## Focus

- When the dialog closes, find the same delete button again (the list may have re-rendered) and focus it.
  On cancel that is all. On confirm, the code from #239 then moves on to the neighbour.
- If the item is gone by then, delete nothing and focus the "Your Curriculums" heading.
- Whether to scroll to the neighbour depends on how Confirm was pressed, not Delete.

## `confirmDialog` changes (also used by the Library tidy panel)

- Return focus with `returnFocus()`: no scrolling, and a key held on Cancel can't press Delete again.
- Ignore the second press of a double click, on opening and on closing: it lands on a button that has just
  opened, or been uncovered, under the pointer. Uncovered, that could be a prompt's ✕, which doesn't ask.
- Lock page scroll while open, as sheets do, so Space or a swipe can't move the page behind it.
- CSS: break long words, scroll a dialog taller than the screen, and 44px buttons.

**Tests:** Jest for wording and logic; Playwright on phone and desktop for focus, held keys, double clicks and a
library load that re-renders the list while the dialog is open.

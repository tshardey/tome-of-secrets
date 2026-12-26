# #234 — Focus after the other curriculum actions, and while the library loads

**Goal:** fix the last two focus items of #234. Nothing else from the backlog.

## 1. Curriculum deletes, adds and Randomize Board lose focus

**Cause:** each one replaces the list's HTML, so the control just used is gone and focus drops to
`<body>`. None of the deletes asks for confirmation, so there is no dialog to work around.

| Action | Focus goes to |
|---|---|
| Delete a prompt or club book | the next row, else the previous one, else the category header (club: the club's header) |
| Delete a category | the next category's header, else the previous one's, else the curriculum's header |
| Delete a curriculum | the next curriculum's header, else the previous one's, else the "Your Curriculums" heading |
| Add a category or prompts | the same text field, empty; after a tap, the same button |
| Randomize Board | the same button |

- **Rows and headers, not the buttons in them.** The first button in a row can be Unlink, and the
  "headings" are text fields beside a Delete button: focusing one would open the phone keyboard. The row
  or header takes focus itself (`tabindex="-1"`, set when needed), is read out by name, and does nothing
  on Enter or Space. Tab goes on to its first control.
- **After a tap, not the text field**, because that would open the on-screen keyboard again.
- **The Add Prompts row of a prompt list stays open** after adding. It used to close, and a hidden field
  can't take focus.
- Focus moves only if it was on the control used. A held Enter or Space is ignored by the new control:
  `returnFocus()` moves from `bookSelector.js` to `ui/returnFocus.js` so both can use it.
- No scrolling, except by the least needed when a delete from the keyboard focuses a row or header that is
  out of view.

## 2. The book dropdown loses focus when its list redraws

**Cause:** `renderList()` replaces the options' HTML. It runs when the library loads or fails, on Retry,
and when online results arrive.

- If an option or button in the list had focus, focus the same one afterwards, matched by its id. A shelf
  record counts as the same book when it moves between "Your books" and "On our shelf".
- If it is gone, focus the search field (after a tap, the list itself, so no keyboard opens). Choosing an
  online result goes to the first book type.
- Keep the focused option at the same height on screen, since shelf books are inserted above it.
  Otherwise the scroll position stays as it was. The search field is never redrawn, so its text and caret
  are safe.
- Focus outside the list is left alone.

**Tests:** Jest for the logic; Playwright on phone and desktop with a mocked Supabase client (library
loads, fails, Retry), never a real project.

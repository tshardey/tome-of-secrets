# #182 — Trap keyboard focus inside open drawers

**Goal:** while any `DrawerManager` drawer is open (quest edit, book edit, ability/leveling and
quest info drawers, table overlay), keyboard focus stays inside it, and assistive tech is told it
is modal.

## Approach

- **Keydown-based trap, not `inert`.** `inert` on the background needs bookkeeping on every
  ancestor's siblings and would also disable toasts and popovers that render on `<body>`.
- **One trap, shared with `Sheet`.** `Sheet.js` already had a keydown trap (per the issue's
  follow-up comment). Move it into `assets/js/ui/focusTrap.js` (`tabbablesIn`, `trapTab`) and use
  it from both `Sheet` and `DrawerManager`, so there is no second trap to drift.
- **In `DrawerManager` only**, so every drawer gets it without per-controller changes.

## Behaviour

| Concern | Plan |
|---|---|
| Focus in on open | After `onBeforeOpen` and showing the drawer, focus its first tabbable control (the × close button in every current drawer); the drawer itself (`tabindex="-1"`) if it has none. |
| Tab / Shift+Tab | A bubble-phase `keydown` listener on `document` wraps last → first and first → last; focus that strayed outside is pulled back in. Moves between controls inside the drawer are left to the browser. |
| Focus restore on close | Remember `document.activeElement` at open; on close (button, backdrop, Escape, tab change, opening another drawer) focus it again if it is still connected **and** focus was inside the drawer or dropped to `<body>`. A tab-bar click that closed the drawer keeps its own focus. |
| ARIA | On first resolve set `role="dialog"`, `aria-modal="true"`; on each open set `aria-labelledby` to the first `h1–h3` (giving it `<drawer-id>-title` if it has no id), because the table overlay re-renders its heading in `onBeforeOpen`. Skipped when the drawer has its own `aria-label`. |
| `destroy()` | Removes the trap listener alongside the Escape and tab-change listeners. |
| Hidden controls | `tabbablesIn` skips `[hidden]`/`[inert]` and, in browsers, anything `checkVisibility()` says is not rendered (drawers hide sections with inline `display: none`), so the wrap ends are real. |

## Nested popovers, toasts and dialogs

- **Popovers inside the drawer** (book selector with `appendTo: 'container'`, the book-edit drawer's
  link-quest dropdown) are DOM children of the drawer, so they are in the cycle automatically.
- **Toasts** render in `#toast-container` on `<body>`. The trap treats it as a second region after
  the drawer, so a toast's × stays reachable with Tab and Shift+Tab.
- **Sheets and confirm dialogs** opened over a drawer are `aria-modal` and trap Tab in the capture
  phase. The drawer's trap ignores events already `defaultPrevented` and yields whenever focus is
  inside another `[aria-modal="true"]`.
- The Library card 🔗 popover is opened from a card, not from a drawer, so it is unaffected.

## Tests

- Jest (`tests/DrawerManager.test.js`): Tab wraps at the end, Shift+Tab at the start, focus in on
  open, focus back on close and Escape, no focus steal, popover inside the drawer reachable, toasts
  in the cycle, yields to a modal on top, no trap after `destroy()`. Existing `sheet.test.js`
  covers the extracted trap from the Sheet side.
- Playwright (`tests/e2e/drawer-focus-trap.spec.js`): keyboard-only on the quest edit and book edit
  drawers.

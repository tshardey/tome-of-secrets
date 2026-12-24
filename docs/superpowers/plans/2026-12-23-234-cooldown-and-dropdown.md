# #234 — Per-use cooldowns in the save, book selector dropdown on screen

**Goal:** fix the two "🐞 Possible bugs to validate" items of #234. Nothing else from the backlog.

## 1. Per-use cooldowns are dropped on load

**Confirmed, latent.** `consumeEffectCooldown(key, 'per-use')` stores `{ used: true }`, but
`validateEffectCooldownState` skipped every entry without a month and year, so `loadState` lost it.
No catalogue entry in `assets/data/*.json` has a `per-use` cooldown, so players do not hit this today.

- The validator keeps an entry with `used === true` and no period as exactly `{ used: true }`.
  Dated entries keep their shapes; everything else is still dropped.
- End of Month still clears per-use entries (`cooldownsSurvivingMonthEnd` unchanged).
- **No schema bump.** `{ used: true }` has been the documented shape since v13 and needs no
  migration. A bump would only fence out older builds that strip the entry, and with no per-use
  effect in the catalogue no save can hold one.
- Test: real `saveState` / `loadState` round trip, twice, plus shape and malformed-entry cases.

## 2. Book selector dropdown opens off-screen

**Confirmed in both modes**, at phone and desktop widths: it was placed left-aligned below the
button with no viewport check, and grows when library or online results land.

| Concern | Plan |
|---|---|
| Placement | `position: fixed` in both modes, from `computeAnchoredPosition`. |
| Drawers (#182, PR #235) | Still a DOM child of the container, so the focus trap includes it. A fixed box is not clipped by the drawer's scroll container (the drawer has no transform once it has slid in; `animationend` repositions). |
| Late results | `renderList()` repositions: every content change goes through it. |
| No jumping sides | New `placementHeight` option: the side is chosen for a full-height list. |
| Little room (phone keyboard) | Height is capped and the list scrolls; new `minHeight` option lets it cover the button rather than shrink to nothing. |
| Alignment | New `align: 'left'` option keeps today's left alignment when it fits. |
| Scroll, resize, keyboard | `scroll` (capture), `resize`, `visualViewport` listeners, removed in `closeDropdown()`. |

The new options default to the current behaviour, so the Library 🔗 popover (#193) is unchanged.

**Tests:** Playwright `book-selector-dropdown.spec.js` (both modes × phone and desktop: bottom right
corner, late results, short viewport, resize and scroll, Tab in the drawer); Jest for the new options
and for listener cleanup.

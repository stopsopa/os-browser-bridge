# Context: automation library

Living context of the automation library, for people and AI. Only current facts and decisions, no history.
When something changes, rewrite the entry. Reference of existing methods: [automation/AUTOMATION.md](automation/AUTOMATION.md).

## Goal

Library of functions doing different actions on web pages (click, fill, scroll, wait, read ...), from which scripts are
put together step by step. AI helps in places where fixed selectors are not enough.

Each action gets its own demo page, on which the function is developed and tested before it is used on real websites.

## Environment

- Server is running at http://0.0.0.0:4364/ and serves files from `server/public`. Scripts connect to `127.0.0.1:4364`.
- Demo pages of the library live in `server/public/automation/`, so they open at http://127.0.0.1:4364/automation/.
- Extension is connected in Brave. `node id.ts` prints id of the control tab as `export ID=...`.
- AI may run code in the browser through the bridge for this work. It closes tabs it opened.

## Decisions

- `Page` (`automation/prototype001/lib/page.ts`) is the base for new actions: one object per tab, methods return data or throw.
- Waiting polls from node.js, not inside the page, because navigation kills code running in the page.
- `click` requires exactly one matching element, so a wrong selector fails instead of clicking something else.
- AI returns data and our code acts on it. Functions written by AI run only after approval by the operator: HTML of
  a website is untrusted and the tab is logged in.
- Elements used by tests on demo pages have unique `data-testid`.
- One function (or a tight group) per file in `automation/lib/`, file named after it. No barrel file, import directly.

## Facts

- Code runs in the MAIN world of the page. `world` sent to `/eval` is ignored by the extension.
- `innerText` is empty for elements not rendered (`content-visibility`), `textContent` is not.
- Brave reports wrong `openerTabId`, so `Page.open` finds the new tab by a unique title.
- `waitForSelector` from `automation/lib/waitFor.ts` doesn't wait, it returns `false` at once.
- `element.click()` is not a trusted event, some pages may ignore it.

## Current state

- Working and tested live: everything in `Page`, `decide`, `generateFunction`, scraper of himalayas.app.
- `recover` tested only with a made up cookie dialog.
- `server/public/automation/` is empty, no demo pages yet.

## Open questions

- Which actions come first. Proposed: `fill`, `select`, `check`, `scrollUntilEnd`, `waitForGone`, `clickAndWait`.
- Where the library should live when it is no longer a prototype, e.g. `automation/lib/`.
- `automation/prototype002_playwright/` is an empty directory, its role is not decided here.

## Next steps

1. Pair for each action: demo page in `server/public/automation/` + function + `node:test` test running it through the bridge.
2. Move `Page` out of `prototype001` once the first actions are stable.

## testing library
[]()
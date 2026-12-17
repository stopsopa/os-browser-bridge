# Conversation Context

## Overview

`automation/prototype001/`: toolkit for scraping websites through OS Browser Bridge in the user's own browser, with Claude API used where fixed selectors are not enough. First site: himalayas.app job list.

Goal grew into a general library of page actions with demo pages. Its living context is `CONTEXT.md` in the project root (user wants it extended from now on), reference of methods is `automation/AUTOMATION.md`.

## Facts

- himalayas.app returns Cloudflare 403 to curl; it has to be read through the browser.
- Its robots.txt disallows crawlers on urls with `page=` and `q=`.
- Offers on the list use `content-visibility`: `innerText` is empty off screen, use `textContent`.
- "Applied" (`[data-job-state]`) is visible only when logged in, `waitForStable` guards against reading it too early.
- `openerTabId` from `/allTabs` is wrong in Brave, don't use it to recognise a new tab. `Page.open` uses a unique title of an empty tab.

## Decisions

- AI returns data (selector, state) and our code acts on it. Generated functions run only after operator's approval, because page HTML is untrusted and the tab is logged in.
- `job` is the clean title, without logo text. `salary_text` was added to the requested format, because numbers alone lose currency and period.

## Current State

- Scraper verified live on both pages of the default search: 23 offers.
- `recover()` verified with a made up cookie dialog. `decide()` and `generateFunction()` verified live with `example_ai.ts`.
- User allows AI to run things in the browser through the bridge for this work.
- README main command works; the old AI snippet could not run alone and was replaced by `example_ai.ts`. Unconfirmed if that was what failed for the user.
- Proposed, not built: run logs in `var/prototype001/runs/`, and screenshot + console/network capture through `chrome.debugger` in the extension.

## Open Questions

- User's message was cut at "company_link?: if not the ...": what to do when the company link is missing. Now the field is left out.

# preamble

when working in automation do only precisely what asked by adding (unless cleanup mentioned), never remove code when not asked

# Automation library - reference

Everything we have for driving a browser tab from node.js through OS Browser Bridge.
Background and decisions: [CONTEXT.md](../CONTEXT.md).

```
script -> Page / execute -> POST /eval -> server -> extension -> code runs in the tab -> result back
```

## Which script to start from

| Script | Shows | Needs |
| --- | --- | --- |
| [prototype001/example_ai.ts](prototype001/example_ai.ts) | **start here**: open, wait, click, AI decision, AI function, close | `${ID}`, Claude API key, interactive terminal |
| [prototype001/himalayas.ts](prototype001/himalayas.ts) | complete scraper: paging, parsing, error handling, JSON file | `${ID}`, AI only when offers don't show up |
| [example.ts](example.ts) | older functions from `lib/` used directly, without `Page` | id of a tab, which it navigates away |
| [mot/mot.ts](mot/mot.ts) | production loop, private tab, Telegram. See [MOT.md](mot/MOT.md) | private data in `.env` |

```bash
NODE_OPTIONS= node id.ts     # prints: export ID="browserId_xxx_tabId_yyy", paste it
NODE_OPTIONS= node --env-file .env automation/prototype001/example_ai.ts "${ID}"
```

Shortest script without AI:

```ts
import { Page } from "./prototype001/lib/page.ts";

const page = await Page.open(process.argv[2], "http://127.0.0.1:4364/regular_page.html");
try {
  await page.waitFor(() => (document.querySelector(".tip") ? true : null));
  const text = await page.run(() => document.querySelector(".tip")?.textContent);
  console.log(text);
} finally {
  await page.close();
}
```

## Debugging: html dumps (main technique)

When a script misbehaves (selector not found, wrong data, timeout) first see what really is on the page at that point. Don't guess, don't open a browser: dump the html and read it.

1. Put `getHtml(tabId, "some_name")` in the script at the point you want to inspect. Second argument is required name, unique in the script, only letters, digits and `_`.
2. Run the script with env var `DUMP_<name>` set. Html returned by that call is saved to `var/dumps/<name>.html`.
3. Read the file after the command finishes.

```bash
node --env-file .env automation/example003_scrape.ts                           # normal run, nothing is saved
DUMP_early=1 node --env-file .env automation/example003_scrape.ts              # var/dumps/early.html
DUMP_early=1 DUMP_idle=1 node --env-file .env automation/example003_scrape.ts  # var/dumps/early.html and var/dumps/idle.html
```

- without `DUMP_<name>` the call only returns html, so `getHtml` calls can stay in the script for the next time
- any number of `DUMP_*` vars can be combined in one run, one file per name
- the same name used twice in one run throws (also when the call is in a loop): give every call its own name
- `var/dumps` is cleared by `runAutomation()` at the start of every run, so files there are always from the last run. `runAutomation(timeoutSec, logic, { noVarDumpsClean: true })` keeps old files
- for one element only: `getHtml(tabId, "name", "#selector")`
- env var with empty value or `0` counts as not set
- `var/` is gitignored

Implementation: [lib/dumps.ts](lib/dumps.ts), [lib/getHtml.ts](lib/getHtml.ts).

## Rules for functions executed in the page

Apply to `run`, `waitFor`, `waitForStable`, `execute`:

- function is sent as source text: it can't see variables nor imports of the script, pass values as arguments
- arguments and result have to be JSON serialisable (no DOM nodes, no functions)
- it runs in the page's own JS context (MAIN world). Option `world` of `execute` is accepted but the extension ignores it
- `console.log` inside goes to the console of the page, not to the terminal
- `undefined` arguments break the call, use `null`

## `Page` - prototype001/lib/page.ts

One tab. Preferred API for new scripts.

| Method | What it does | Returns / throws |
| --- | --- | --- |
| `Page.open(controlTabId, url)` | opens url in a new regular tab (with the user's sessions) and waits for load | `Page`. Throws when pop-ups are blocked |
| `new Page(tabId)` | takes over a tab which is already open | `Page` |
| `page.run(fn, args?, timeoutMs = 10000)` | runs function in the page | its result |
| `page.waitFor(fn, args?, { timeoutMs = 20000, intervalMs = 500 }?)` | repeats fn until it returns something else than `null` / `undefined`. **`false` ends waiting** | the value, throws on timeout |
| `page.waitForStable(fn, args?, { timeoutMs = 20000, intervalMs = 1000, times = 3 }?)` | repeats fn until it returns the same `times` times in a row, for content filled in late | the value, throws on timeout |
| `page.waitForLoad(timeoutMs = 30000)` | waits for `readyState` `complete` | throws on timeout |
| `page.goto(url)` | full navigation, waits for the new document | |
| `page.click(selector)` | `element.click()` | throws unless exactly one element matches |
| `page.html(selector = "body")` | HTML without scripts, styles, svg and form values, meant for AI | string, throws when nothing matches |
| `page.close()` | closes the tab | |

`listTabs()` from the same file: all tabs of all connected browsers (`GET /allTabs`).

`click` sends only a synthetic click (`isTrusted: false`) and doesn't wait for its effect: call `waitFor` after it.

## AI - prototype001/lib/ai.ts

Needs `ANTHROPIC_API_KEY` and `CLAUDE_API_MODEL`. Sends `page.html(selector)` to Claude API, up to 400 000 characters.

| Function | What it does |
| --- | --- |
| `decide<T>(page, task, schema, selector = "body")` | AI answers with JSON matching the schema, the script acts on it. First choice |
| `generateFunction(page, task, selector = "body")` | AI writes a function, it runs in the page after Enter in the terminal. Throws when there is no interactive terminal |
| `recover(page, expected)` | tells what is on the page when expected elements are missing: `results`, `no_results`, `login_required`, `bot_check`, `dialog`, `other`. Dismisses a dialog, asks the operator to handle login and bot check |

## Helpers

| Function | File | What it does |
| --- | --- | --- |
| `parseSalary(text)` | prototype001/lib/salary.ts | `"$185K – $261K per year"` -> `[185000, 261000]`, `undefined` without numbers |
| `JobOffer`, `Salary` | prototype001/types.ts | output format of job scrapers |

## Lower level - lib/

`Page` is built on it. Used directly by `mot/mot.ts` and `example.ts`.

| Function | File | What it does |
| --- | --- | --- |
| `execute(tabId, fnOrCode, ...args, { timeoutMs }?)` | execute.ts | runs function or code string in a tab. Last argument with key `world` or `timeoutMs` is taken as options |
| `closeTab(tabId)` | closeTab.ts | closes a tab |
| `openUrl(tabId, url, { incognito = false, timeoutMs = 20000, onTab }?)` | openUrl.ts | navigates `tabId` to url, or with `incognito: true` opens url in new private tab; waits for load, returns id of the tab with the page. `onTab(newTabId)` is called as soon as private tab exists, pass `ownTab` there |
| `findTab(landingPage)` | findTab.ts | id of open tab with landingPage (protocol + host + pathname); prints instructions and exits 1 when missing |
| `tabReady(tabId, timeoutMs = 5000)` | tabReady.ts | waits for load. Right after a click it may still see the old page |
| `waitForIdle(tabId, { quietMs = 2000, timeoutMs = 30000, intervalMs = 500 }?)` | waitForIdle.ts | waits until page is loaded and quiet for `quietMs`: no fetch / XHR in flight, css, fonts and images loaded, DOM and number of requests not changing. Heuristic, page which never gets quiet ends with timeout |
| `waitForSelector(tabId, selector, { gone = false, visible = false, timeoutMs = 10000, intervalMs = 500 }?)` | waitForSelector.ts | waits until element matching selector exists, with `visible: true` until it is also visible. With `gone: true` the opposite: until it is removed from the DOM, with `visible: true` until it is no longer visible (hidden or removed). Polls from node.js, survives navigation. Returns `{ selector, count, visible, tag, text }`, for `gone` `{ selector, count }`; throws on timeout or invalid selector |
| `getHtml(tabId, name, selector = null)` | getHtml.ts | html of the current DOM: whole document with doctype, or `outerHTML` of element matching selector. Call `waitForIdle` first. `name` is required and unique in the script, `DUMP_<name>=1` saves the html to `var/dumps/<name>.html`, see "Debugging: html dumps" |
| `createWaitForFn({ intervalMs, timeoutMs })` | waitFor.ts | creates `waitFor(tabId, fn, ...args)`. It polls inside the page, so navigation breaks it |
| `createWaitForSelector({ intervalMs, timeoutMs })` | waitFor.ts | **doesn't wait**: returns `false` on the first check. Use `page.waitFor` |
| `delay(ms = 1000)` | delay.ts | pause |
| `waitForOperator(message?)` | waitForOperator.ts | waits for any key |
| `encode(fn, ...args)`, `decode(code)` | encFn.ts | function with arguments to code string; `decode` evaluates code in node.js, only for trusted input |
| `getBridgeServerUrl()` | getBridgeServerUrl.ts | server address, default `127.0.0.1:4364` |
| `getLandingPage()` | getLandingPage.ts | url of landing page built from `BRIDGE_TAB_PROTOCOL`, `BRIDGE_TAB_HOST`, `BRIDGE_TAB_PATHNAME`; throws when any is missing |
| `getConfig()` | getConfig.ts | `{ landingPage, bridgeOrigin }`: results of `getLandingPage()` and `getBridgeServerUrl()` in one call |
| `runAutomation(timeoutSec, async ({ ownTab }) => { ... }, { noVarDumpsClean = false }?)` | runAutomation.ts | wraps whole script: clears `var/dumps` at the start (unless `noVarDumpsClean: true`), runs logic, logs its error, always closes tabs registered with `ownTab(tabId)`, also on SIGINT, SIGTERM, uncaught errors and timeout. `timeoutSec` is required: number of seconds or `null` for no timeout |
| `bridgeFetch(url, init?)` | bridgeFetch.ts | `fetch` to the bridge server on a new connection each time (no keep-alive), so a pause longer than about 5s (breakpoint, delay) doesn't end with `fetch failed` / `ECONNRESET`. Used by `execute`, `closeTab`, `findTabs` |
| `sendTelegramMessage(text)` | telegram.ts | sends MarkdownV2 message |

Required env variables are read with `getTrimmedThrow(name)` from `envprocessor`: throws when missing or empty.

## Not available yet

- actions: fill input, select, checkbox, hover, keyboard, scroll, file upload, drag and drop
- iframes and shadow DOM, native `alert` / `confirm` dialogs
- real (trusted) mouse and keyboard events, screenshots, console and network capture: need a change in the extension

# html test pages

in server/public/automation/
create test files for 

always place somewhere just after opening body tag <a href="..">up</a>
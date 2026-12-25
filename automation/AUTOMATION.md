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

## Typing into forms

`typeText(tabId, selector, value, { method })` from [lib/typeText.ts](lib/typeText.ts). No method works on every page: code in the page can only set the value and send synthetic events, and pages differ in what they listen to. Start with the default, change the method when verification fails.

| Method | What it does | Use for |
| --- | --- | --- |
| `setter` (default) | native value setter of the prototype, `input`, `change` | plain pages, React and other frameworks tracking the value |
| `value` | `element.value = ...`, `input` | plain pages listening to `input` only |
| `pointer` | focus, pointer and mouse down, value, `input`, mouse and pointer up, `change` | fields which have to be pressed first |
| `keys` | per character: `keydown`, add character, `input`, `keyup`. New line in the text is sent as Enter key | masks, counters, anything handling every key |
| `paste` | `paste` event with the text, then value and `input` | pages with own paste handling (code split to boxes) |

It works the same for `<input>` and `<textarea>`, text for a textarea can have new lines (`\n`). Every typing test page has both, the textarea (`#area`) with the same challenge as the input, and the results are the same for both.

Which method works on which test page, result of `example012_type_matrix.ts` (every page is built to be difficult for the others):

| Page | Challenge | setter | value | pointer | keys | paste |
| --- | --- | --- | --- | --- | --- | --- |
| example007_type_value.html | value is taken only on `change` | ok | - | ok | - | - |
| example008_type_keys.html | mask handling every key on `keydown` | - | - | - | ok | - |
| example009_type_pointer.html | field has to be pressed with pointer first | - | - | ok | - | - |
| example010_type_setter.html | value tracking like React | ok | - | - | - | - |
| example011_type_paste.html | code in 6 boxes filled by paste | - | - | - | - | ok |

Always verify after typing, value of the field alone is not a proof (on example010 the field shows the text while the page never noticed it):

1. `getFormValues(tabId, formSelector)` from [lib/getFormValues.ts](lib/getFormValues.ts): `FormData` of the form, what the browser would really submit. This is the way to read values of a form
2. `getHtml(tabId, name, selector)` of the place where the page shows its reaction (validation message, enabled button, preview): what javascript of the page registered

Html is not a way to read typed values: typing changes the `value` property of the field, not its `value` attribute, so the text is not in the html at all. Html tells only how the page reacted.

Limits: all events are synthetic (`isTrusted: false`), page which checks that can't be filled. Only inputs and textareas, no `contenteditable`.

New lines of a textarea come back as `\n` from `typeText` and from `getFormValues`. In html of a page printing its state as json they are the two characters `\n`, compare with `JSON.stringify(text)`.

Examples: `example007` - `example011` one method each, `example012_type_matrix.ts` all methods on all pages. They are tests too: every one asserts (`node:assert`) the field, the form and the reaction of the page and exits with 1 when something is off.

Examples are flat: every `exampleNNN_*.ts` is a standalone script calling functions from `lib/` directly, with its own test page `server/public/automation/exampleNNN_*.html`. No code shared between examples, reusable logic goes to `lib/`.

## Choosing options of dropdowns

`selectOption(tabId, selector, choice, { method, by })` from [lib/selectOption.ts](lib/selectOption.ts), for native `<select>`. It changes the selection and sends the events the browser would send for a real user, without them the page doesn't notice.

| Method | What it does | Use for |
| --- | --- | --- |
| `change` (default) | selects, `input`, `change` | almost every page, frameworks included |
| `pointer` | focus, pointer and mouse down, selects, `input`, `change`, mouse and pointer up, `click` | dropdowns which have to be opened by the user first |

| `by` | `choice` is | Example |
| --- | --- | --- |
| `value` (default) | `value` attribute of the option | `selectOption(tabId, "#country", "pl")` |
| `label` | text the user sees | `selectOption(tabId, "#country", "Poland", { by: "label" })` |
| `index` | position from 0 | `selectOption(tabId, "#country", 2, { by: "index" })` |

- `<select multiple>`: give a list, it becomes the whole new selection, `[]` unselects everything
- options loaded late (dependent dropdowns): wait first, `waitForSelector(tabId, '#city option[value="krk"]')`
- disabled select or option and option which doesn't exist throw, the message lists available options
- verify the same way as typing: `getFormValues` for the form, `getHtml` of the place where the page reacts
- custom dropdowns built from divs are not `<select>`, this function doesn't handle them: use `click`, see "Clicking"

Examples (tests): `example013_select_change.ts` dependent dropdowns, `example014_select_pointer.ts` limit of `change` and `pointer` working, `example015_select_multiple.ts` list of options.

## Checkboxes and radio buttons

`setChecked(tabId, selector, checked, { method })` from [lib/setChecked.ts](lib/setChecked.ts). It sets the wanted state, it doesn't toggle: asking for the state the element already has does nothing.

| Method | What it does | Use for |
| --- | --- | --- |
| `click` (default) | `element.click()`: the browser flips the state and sends `click`, `input`, `change` | plain pages and frameworks (React listens to `click` here) |
| `pointer` | pointer and mouse down / up, then `element.click()` | pages which have to see the element pressed first |
| `setter` | native `checked` setter, `input`, `change`, no click event | checkbox where a click does more than we want (inside clickable row). Not noticed by frameworks listening to `click` |

- radio of a group is pointed by name and value: `setChecked(tabId, '[name="delivery"][value="courier"]', true)`
- a radio can only be ticked, unticking throws: tick another radio of the group
- disabled element throws, the same when the page refuses the change
- in `getFormValues` unticked checkbox is missing, ticked one has its value (`"on"` without `value` attribute)
- state of an element can be checked with css: `waitForSelector(tabId, "#all:indeterminate")`, `'[name="delivery"]:checked'`, `"#submit:enabled"`

Examples (tests): `example016_check_click.ts` checkboxes depending on each other, `example017_radio_click.ts` radio groups with a field shown by a choice, `example018_check_pointer.ts` limit of `click` and `pointer` working, `example019_check_setter.ts` where `setter` is right and where it is wrong.

## Clicking

`click(tabId, selector, { method })` from [lib/click.ts](lib/click.ts). A real click is a sequence of events (pointerdown, mousedown, pointerup, mouseup, click) and pages differ in which of them they listen to, so there are methods sending different parts of it.

| Method | What it sends | Use for |
| --- | --- | --- |
| `full` (default) | pointerdown, mousedown, focus, pointerup, mouseup, click | everything listening to any pointer or mouse event |
| `native` | `element.click()` | plain buttons and links. No coordinates, doesn't exist on svg |
| `event` | click | pages listening to click only |
| `mouse` | mousedown, mouseup, click | widgets opening on mousedown |
| `pointer` | pointerdown, pointerup, click | widgets opening on pointerdown |
| `enter` | keydown and keyup of Enter, click | elements activated from keyboard. Element handling both Enter and click is activated twice |

Which method works on which element of the test pages, result of `example025_click_matrix.ts`:

| Page and element | Challenge | full | native | event | mouse | pointer | enter |
| --- | --- | --- | --- | --- | --- | --- | --- |
| example020_click_native.html `#button` | plain button | ok | ok | ok | ok | ok | ok |
| example020_click_native.html `#link` | link followed by the browser | ok | ok | ok | ok | ok | ok |
| example020_click_native.html `#icon` | svg, has no `click()` | ok | - | ok | ok | ok | ok |
| example021_click_event.html `#rating` | needs coordinates of the click | ok | - | ok | ok | ok | ok |
| example022_click_mouse.html `#trigger` | custom dropdown opening on mousedown | ok | - | - | ok | - | - |
| example023_click_pointer.html `#trigger` | menu opening on pointerdown | ok | - | - | - | ok | - |
| example024_click_enter.html `#keys_only` | reacts only to Enter key | - | - | - | - | - | ok |
| example024_click_enter.html `#both` | reacts to Enter and to click | ok | ok | ok | ok | ok | - |

- `full` is the default because it is the only one working on everything except keyboard only elements
- pointer and mouse events carry coordinates of the centre of the element
- click doesn't wait for anything: follow it with `waitForSelector` for what should show up or go away
- custom dropdowns built from divs (not `<select>`): `click` what opens it, `waitForSelector(..., { visible: true })` for the option, `click` the option, see `example022_click_mouse.ts`
- disabled element throws

Examples (tests): `example020` - `example024` one method each, `example025_click_matrix.ts` all methods on all elements.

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
| `typeText(tabId, selector, value, { method = "setter", clear = true }?)` | typeText.ts | types text into input / textarea. Methods: `setter`, `value`, `pointer`, `keys`, `paste`, see "Typing into forms". Returns `{ method, value }` |
| `click(tabId, selector, { method = "full" }?)` | click.ts | clicks an element. Methods: `full`, `native`, `event`, `mouse`, `pointer`, `enter`, see "Clicking". Returns `{ method, tag }` |
| `setChecked(tabId, selector, checked, { method = "click" }?)` | setChecked.ts | ticks / unticks a checkbox, ticks a radio. Methods: `click`, `pointer`, `setter`, see "Checkboxes and radio buttons". Returns `{ method, checked, changed }` |
| `selectOption(tabId, selector, choice, { method = "change", by = "value" }?)` | selectOption.ts | chooses option(s) of native `<select>` by `value`, `label` or `index`, list for `multiple`. Methods: `change`, `pointer`, see "Choosing options of dropdowns". Returns `{ method, by, values, labels }` |
| `getFormValues(tabId, formSelector = "form")` | getFormValues.ts | `FormData` of the form as `{ name: [values] }`: what the browser would submit. Use to verify `typeText` |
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

- actions: hover, keyboard, scroll, file upload, drag and drop (fill input: see "Typing into forms")
- iframes and shadow DOM, native `alert` / `confirm` dialogs
- real (trusted) mouse and keyboard events, screenshots, console and network capture: need a change in the extension

# html test pages

in server/public/automation/
create test files for 

always place somewhere just after opening body tag <a href="..">up</a>
# preamble

when working in automation do only precisely what asked by adding (unless cleanup mentioned), never remove code when not asked

# Automation library - reference

Everything we have for driving a browser tab from node.js through OS Browser Bridge.
Background and decisions: [CONTEXT.md](../CONTEXT.md).

```
script -> function from lib/ -> execute() -> POST /eval -> server -> extension -> code runs in the tab -> result back
```

Contents:

1. [Start here: examples](#start-here-examples)
2. [Skeleton of a script](#skeleton-of-a-script)
3. [Running all examples (tests of the library)](#running-all-examples-tests-of-the-library)
4. [Debugging: html dumps (main technique)](#debugging-html-dumps-main-technique)
5. [Tabs: getting one, navigating, closing](#tabs-getting-one-navigating-closing)
6. [Waiting](#waiting)
7. [Reading the page](#reading-the-page)
8. [Actions and how to verify them](#actions-and-how-to-verify-them)
9. [Clicking](#clicking)
10. [Typing into forms](#typing-into-forms)
11. [Choosing options of dropdowns](#choosing-options-of-dropdowns)
12. [Checkboxes and radio buttons](#checkboxes-and-radio-buttons)
13. [Uploading files](#uploading-files)
14. [Rules for functions executed in the page](#rules-for-functions-executed-in-the-page)
15. [All functions of lib/](#all-functions-of-lib)
16. [Older code: prototype001, mot, example.ts](#older-code-prototype001-mot-examplets)
17. [Not available yet](#not-available-yet)

## Start here: examples

`automation/exampleNNN_*.ts` are the place to start: every one shows one thing, runs on its own and is a test at the same time (asserts its result with `node:assert`, exits with 1 when something is off).

```bash
node --env-file .env automation/example003_scrape.ts
```

Needs: the bridge server running, a browser with the extension, `.env` in the root of the project. When the shell attaches a debugger to every node process through `NODE_OPTIONS`, switch it off for the run: `NODE_OPTIONS= node --env-file .env ...`.

| Example | Shows |
| --- | --- |
| [example001_selector.ts](example001_selector.ts) | landing tab: find it or open it, run code in it, navigate it to another page |
| [example002_private.ts](example002_private.ts) | open a page in new private (incognito) tab and work in it |
| [example003_scrape.ts](example003_scrape.ts) | wait until the page is idle, read html of the whole document |
| [example004_wait_for_selector.ts](example004_wait_for_selector.ts) | wait for an element to exist and to be visible, timeout error |
| [example005_wait_for_removed.ts](example005_wait_for_removed.ts) | wait until an element is removed from the DOM |
| [example006_wait_for_hidden.ts](example006_wait_for_hidden.ts) | wait until an element is hidden (still in the DOM) |
| [example007_type_value.ts](example007_type_value.ts) | typing, method `value` and its limit |
| [example008_type_keys.ts](example008_type_keys.ts) | typing, method `keys` |
| [example009_type_pointer.ts](example009_type_pointer.ts) | typing, method `pointer` |
| [example010_type_setter.ts](example010_type_setter.ts) | typing, method `setter` (React like page) |
| [example011_type_paste.ts](example011_type_paste.ts) | typing, method `paste` |
| [example012_type_matrix.ts](example012_type_matrix.ts) | every typing method on every input and textarea |
| [example013_select_change.ts](example013_select_change.ts) | `<select>`: dependent dropdowns, by value / label / index |
| [example014_select_pointer.ts](example014_select_pointer.ts) | `<select>`: method `pointer`, limit of `change` |
| [example015_select_multiple.ts](example015_select_multiple.ts) | `<select multiple>`: list of options |
| [example016_check_click.ts](example016_check_click.ts) | checkboxes: tick, untick, master checkbox |
| [example017_radio_click.ts](example017_radio_click.ts) | radio groups, field shown by a choice |
| [example018_check_pointer.ts](example018_check_pointer.ts) | checkbox and radio: method `pointer`, limit of `click` |
| [example019_check_setter.ts](example019_check_setter.ts) | checkbox: where method `setter` is right and where wrong |
| [example020_click_native.ts](example020_click_native.ts) | click: button, link, svg, method `native` and its limit |
| [example021_click_event.ts](example021_click_event.ts) | click: page needing coordinates of the click |
| [example022_click_mouse.ts](example022_click_mouse.ts) | click: custom dropdown (not `<select>`) opening on mousedown |
| [example023_click_pointer.ts](example023_click_pointer.ts) | click: menu opening on pointerdown |
| [example024_click_enter.ts](example024_click_enter.ts) | click: elements activated with Enter key |
| [example025_click_matrix.ts](example025_click_matrix.ts) | every click method on every element of the click pages |
| [example026_upload_input.ts](example026_upload_input.ts) | upload: one file into a file field, methods `input` and `native`, removing it |
| [example027_upload_multiple.ts](example027_upload_multiple.ts) | upload: more files into a hidden file field, `accept` |
| [example028_upload_drop.ts](example028_upload_drop.ts) | upload: files dropped on a drop zone, method `drop` |
| [example029_upload_submit.ts](example029_upload_submit.ts) | upload: big file, form posted to the server, files compared in `var/uploads` |

Rules for examples:

- flat: every `exampleNNN_*.ts` is a standalone script calling functions from `lib/` directly. No code shared between examples, reusable logic goes to `lib/`
- every example has its own test page `server/public/automation/exampleNNN_*.html` with the same number and name (see [html test pages](#html-test-pages))
- every example asserts what it did, the form and the reaction of the page

## Skeleton of a script

```ts
import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example004_wait_for_selector.html`;

// first argument: timeout of the whole script in seconds, or null for no timeout
await runAutomation(60, async function ({ ownTab }) {
  // new regular tab, opened through the operating system
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  // tabs registered with ownTab() are closed at the end, also on error, timeout and Ctrl+C
  ownTab(tabId);

  const done = await waitForSelector(tabId, "#done", { timeoutMs: 20_000 });

  assert.strictEqual(done.text, "I was added 3 seconds after load");

  // DUMP_after=1 saves this html to var/dumps/after.html
  await getHtml(tabId, "after");
});
```

`runAutomation(timeoutSec, logic, { noVarDumpsClean }?)` from [lib/runAutomation.ts](lib/runAutomation.ts) wraps the whole script:

- `timeoutSec` has to be given explicitly: number of seconds or `null`. Anything else throws. On timeout owned tabs are closed and the process exits with 124. Use `null` when debugging with breakpoints
- error thrown by the logic is logged, not rethrown, and the exit code becomes 1
- tabs registered with `ownTab(tabId)` are always closed: on success, error, timeout, SIGINT, SIGTERM and uncaught errors. Tab which was not registered (found already open) is left alone
- `var/dumps` is cleared at the start, `{ noVarDumpsClean: true }` keeps old files
- exit codes: 0 success, 1 error, 124 timeout, 130 SIGINT, 143 SIGTERM

## Running all examples (tests of the library)

Together the examples are the test suite of `lib/`. Run them all after changing anything in `lib/` or in the extension:

```bash
/bin/bash automation/example.all.sh                        # all, in order of their numbers
/bin/bash automation/example.all.sh 7                      # from example007 on
/bin/bash automation/example.all.sh > var/examples.log     # whole output with errors in one file
```

It stops at the first example which fails and exits with its exit code. Errors of the examples are sent to stdout together with the rest. Needs also "Allow in Incognito" for the extension (for `example002_private.ts`). Takes few minutes, tabs open and close in the browser.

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
- the same name used twice in one run throws (also when the call is in a loop): give every call its own name, in a loop build it from the index
- `var/dumps` is cleared by `runAutomation()` at the start of every run, so files there are always from the last run
- for one element only: `getHtml(tabId, "name", "#selector")`
- env var with empty value or `0` counts as not set
- `var/` is gitignored
- html doesn't have values typed into form fields, for those use `getFormValues` (see [Reading the page](#reading-the-page))

Implementation: [lib/dumps.ts](lib/dumps.ts), [lib/getHtml.ts](lib/getHtml.ts).

## Tabs: getting one, navigating, closing

Every function takes `tabId`: id of a tab connected to the server, like `browserId_0bddaca4_tabId_707579357`. Ways to get one:

| Function | What it does |
| --- | --- |
| `openTab(url, { app, timeoutMs = 20000, intervalMs = 500 }?)` | opens url in new regular tab through the operating system (`open` / `xdg-open`), waits until the tab registers in the server and is loaded, returns its id. No other tab is needed. Browser: `app`, then env var `BRIDGE_BROWSER_APP` (e.g. `Brave Browser`), otherwise default browser of the system. It has to be the browser with the extension |
| `findTabs(url)` | ids of all open tabs showing url (protocol + host + pathname), empty list when none |
| `findTab(url)` | id of the first such tab, prints instructions and exits the process with 1 when there is none |
| `openUrl(tabId, url, { incognito = false, timeoutMs = 20000, onTab }?)` | `incognito: false`: navigates `tabId` to url and waits for the new document, returns the same id. `incognito: true`: opens url in new private tab created through `tabId`, returns id of the new tab |
| `closeTab(tabId)` | closes a tab |

- private tab can be created only through a tab which is already connected (the landing tab, `getLandingPage()`): see `example002_private.ts`. Needs "Allow in Incognito" in `chrome://extensions` -> OS Browser Bridge -> Details
- pass `onTab: ownTab` to `openUrl` with `incognito: true`: the private tab is registered for closing the moment it exists, also when `openUrl` fails later
- `openUrl` in the same tab returns only after the tab really has the new document, code after it never runs on the old page
- tab opened by the script has to be registered with `ownTab(tabId)` to be closed at the end

## Waiting

| Function | Waits until | Use for |
| --- | --- | --- |
| `tabReady(tabId, timeoutMs = 5000)` | `document.readyState` is `complete` | initial load only. Already called by `openTab` and `openUrl` |
| `waitForIdle(tabId, { quietMs = 2000, timeoutMs = 30000, intervalMs = 500 }?)` | the page is loaded and nothing changed for `quietMs`: no fetch / XHR in flight, css, fonts and images loaded, DOM size and number of requests stable | scraping pages which fill their content after load |
| `waitForSelector(tabId, selector, { gone = false, visible = false, timeoutMs = 10000, intervalMs = 500 }?)` | an element shows up or goes away, see below | everything else: the precise way to wait |
| `delay(ms = 1000)` | time passes | last resort |

`waitForSelector` modes:

| Options | Returns when | Result |
| --- | --- | --- |
| default | at least one matching element is in the DOM | `{ selector, count, visible, tag, text }` |
| `{ visible: true }` | at least one matching element is visible | the same |
| `{ gone: true }` | no matching element is in the DOM (removed) | `{ selector, count: 0 }` |
| `{ gone: true, visible: true }` | no matching element is visible (hidden or removed) | `{ selector, count }`, count of hidden ones still in the DOM |

- visible: has size and is not hidden with `display: none`, `visibility: hidden` nor `opacity: 0`. Scrolled out of the viewport counts as visible
- `gone: true` doesn't check if the element ever was there: absent on the first check returns immediately. Wait for it first when that matters
- any css selector works, also states: `"#all:indeterminate"`, `'[name="delivery"]:checked'`, `"#submit:enabled"`, `'#city option[value="krk"]'`
- polls from node.js, so it survives reload and navigation of the page
- throws on timeout (message says how many elements matched at the end) and immediately on invalid selector
- `waitForIdle` is a heuristic: page which never gets quiet (polling, animation, ads) ends with timeout, WebSocket traffic and iframes are not watched

## Reading the page

| Function | Returns |
| --- | --- |
| `getHtml(tabId, name, selector = null)` | html of the current DOM (with everything javascript changed): whole document with doctype, or `outerHTML` of the first element matching selector. `name` is required, see [Debugging: html dumps](#debugging-html-dumps-main-technique) |
| `getFormValues(tabId, formSelector = "form")` | `FormData` of the form as `{ name: [values] }`: what the browser would really submit |
| `waitForSelector(tabId, selector)` | `tag`, `text` (first 200 characters), `count`, `visible` of the element |
| `execute(tabId, fn, ...args)` | anything else: result of own function run in the page |

- `getHtml` doesn't wait for anything, call `waitForIdle` or `waitForSelector` first
- html is not a way to read values of a form: typing changes the `value` property of the field, not its `value` attribute, so the text is not in the html at all. Use `getFormValues`
- in `getFormValues`: every name has a list (more fields can share one name), unticked checkbox, disabled field and field without name are missing, ticked checkbox without `value` attribute is `"on"`, `<select>` without selected option is missing, new lines of a textarea are `\n`

## Actions and how to verify them

Code in the page can't act like a real user: it can only change the element and send synthetic events. Pages differ in which events they listen to, so every action has few methods, each imitating the user from a different side. All of them work the same way:

1. start with the default method
2. verify (below)
3. when the page didn't react, switch the method: tables of each action say which method is for what

Verify after every action, the element alone is not a proof (a field can show the text while the page never noticed it):

1. the element: result returned by the action
2. the form: `getFormValues(tabId, formSelector)`, what the browser would submit
3. the page: `getHtml(tabId, name, selector)` of the place where the page shows its reaction (validation message, enabled button, preview), or `waitForSelector` for what should show up or go away

Common limits:

- all events are synthetic (`event.isTrusted` is `false`), page which checks that can't be driven. Trusted events need a change in the extension
- disabled elements throw: what a user can't do, the functions refuse too
- actions don't wait for their effect, follow them with `waitForSelector`

## Clicking

`click(tabId, selector, { method })` from [lib/click.ts](lib/click.ts). A real click is a sequence of events (pointerdown, mousedown, pointerup, mouseup, click) and pages differ in which of them they listen to, so there are methods sending different parts of it. Returns `{ method, tag }`.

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
- pointer and mouse events carry coordinates of the centre of the element and the left button
- custom dropdowns built from divs (not `<select>`): `click` what opens it, `waitForSelector(..., { visible: true })` for the option, `click` the option, see `example022_click_mouse.ts`
- throws when nothing matches, the element is disabled, or (`native`) the element has no `click()` method

## Typing into forms

`typeText(tabId, selector, value, { method, clear })` from [lib/typeText.ts](lib/typeText.ts), for `<input>` and `<textarea>`. Text for a textarea can have new lines (`\n`). Returns `{ method, value }`, value of the field right after typing (the page might have reformatted it).

| Method | What it does | Use for |
| --- | --- | --- |
| `setter` (default) | native value setter of the prototype, `input`, `change` | plain pages, React and other frameworks tracking the value |
| `value` | `element.value = ...`, `input` | plain pages listening to `input` only |
| `pointer` | focus, pointer and mouse down, value, `input`, mouse and pointer up, `change` | fields which have to be pressed first |
| `keys` | per character: `keydown`, add character, `input`, `keyup`. New line is sent as Enter key. Character is not added when the page cancels `keydown` | masks, counters, anything handling every key |
| `paste` | `paste` event with the text, then value and `input`. Value is not set when the page cancels `paste` | pages with own paste handling (code split to boxes) |

Which method works on which test page, result of `example012_type_matrix.ts`. Every page has an input and a textarea (`#area`) with the same challenge, results are the same for both:

| Page | Challenge | setter | value | pointer | keys | paste |
| --- | --- | --- | --- | --- | --- | --- |
| example007_type_value.html | value is taken only on `change` | ok | - | ok | - | - |
| example008_type_keys.html | mask handling every key on `keydown` | - | - | - | ok | - |
| example009_type_pointer.html | field has to be pressed with pointer first | - | - | ok | - | - |
| example010_type_setter.html | value tracking like React | ok | - | - | - | - |
| example011_type_paste.html | text taken only from `paste` event | - | - | - | - | ok |

- option `clear` (default `true`) matters only for `keys`: `false` keeps current value and types after it. Other methods always replace the whole value
- new lines come back as `\n` from `typeText` and from `getFormValues`. In html of a page printing its state as json they are the two characters `\n`, compare with `JSON.stringify(text)`
- only inputs and textareas, no `contenteditable`

## Choosing options of dropdowns

`selectOption(tabId, selector, choice, { method, by })` from [lib/selectOption.ts](lib/selectOption.ts), for native `<select>`. Returns `{ method, by, values, labels }` of what is selected right after.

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
- custom dropdowns built from divs are not `<select>`: use `click`, see [Clicking](#clicking)

## Checkboxes and radio buttons

`setChecked(tabId, selector, checked, { method })` from [lib/setChecked.ts](lib/setChecked.ts). It sets the wanted state, it doesn't toggle: asking for the state the element already has does nothing. Returns `{ method, checked, changed }`.

| Method | What it does | Use for |
| --- | --- | --- |
| `click` (default) | `element.click()`: the browser flips the state and sends `click`, `input`, `change` | plain pages and frameworks (React listens to `click` here) |
| `pointer` | pointer and mouse down / up, then `element.click()` | pages which have to see the element pressed first |
| `setter` | native `checked` setter, `input`, `change`, no click event | checkbox where a click does more than we want (inside clickable row). Not noticed by frameworks listening to `click` |

- radio of a group is pointed by name and value: `setChecked(tabId, '[name="delivery"][value="courier"]', true)`
- a radio can only be ticked, unticking throws: tick another radio of the group
- throws also when the element is disabled or the page refused the change (element didn't end in the wanted state)

## Uploading files

`uploadFile(tabId, selector, files, { method })` from [lib/uploadFile.ts](lib/uploadFile.ts). File field is the one field a page can't fill by itself: the browser fills it after the user picks files in the system dialog, and that dialog can't be driven. So the files are put in another way. Returns `{ method, files: [{ name, size, type }] }`.

| Method | What it does | Use for |
| --- | --- | --- |
| `input` (default) | node.js sends content of the file to the page, the page builds `File` objects, assigns them to `<input type="file">`, `input` + `change` | every file field, also a hidden one. Works without anything special, also in private tabs. Events are not trusted |
| `drop` | the same `File` objects dropped on the element: `dragenter`, `dragover`, `drop` | drop zones, which often have no input at all |
| `native` | the browser itself attaches files by their paths, like after the system dialog (debugger command `DOM.setFileInputFiles`, through the extension). Events are trusted | pages where `input` is not enough, big files. Only for `<input type="file">` |

```ts
await uploadFile(tabId, "#avatar", "var/files/photo.png");
await uploadFile(tabId, "#documents", ["a.pdf", "b.pdf"], { method: "native" });
await uploadFile(tabId, "#dropzone", "a.pdf", { method: "drop" });
await uploadFile(tabId, "#avatar", []); // removes chosen files
```

- file: path (relative to the current directory or absolute), or `{ path, name, type }` to give name and type by hand (not with `native`, there the browser decides). Type is taken from the extension of the file
- hidden file field behind a custom button: don't click the button (it opens the system dialog), put the files straight into the hidden input
- type of a file with `native` is decided by the browser and the operating system and can differ from the one `input` gives: `big.bin` is `application/octet-stream` with `input`, `application/macbinary` with `native` in Chrome on macOS. Content is the same
- `input` and `drop` send content in pieces of about 50kb, any size works, 2 MB takes few seconds. `native` sends nothing, only paths
- `native` needs: the server with [lib/uploadServer.ts](lib/uploadServer.ts) mounted, the extension handling event `set_file_input`, and the browser on the same machine as the files
- refused for `input` and `native`, like the system dialog would: element which is not a file field, disabled field, more files for a field without `multiple`, type not matching `accept` of the field. Missing file is refused always
- the system dialog itself can't be driven

Verifying an upload:

1. `getFormFiles(tabId, formSelector)` from [lib/getFormFiles.ts](lib/getFormFiles.ts): files of the form as `{ name: [{ name, size, type, sha256 }] }`, hash of the content computed in the page. Compare with `hashFile(path)` from [lib/uploads.ts](lib/uploads.ts): equal hash means the whole content is in the form. `getFormValues` gives only names of the files
2. what the page shows, the same as for the other actions. Reading files takes the page a moment: wait for it with `waitForSelector`
3. end to end: submit the form and look what the server got. For our test pages `POST /automation/upload` saves posted files in `var/uploads` (see below)

Server side, [lib/uploadServer.ts](lib/uploadServer.ts), mounted in `server/index.js`:

| Endpoint | What it does |
| --- | --- |
| `POST /automation/upload` | accepts a posted form (`multipart/form-data`), saves every file in `var/uploads` under its own name, answers `{ success, fields, files: [{ field, name, size, type, sha256, savedAs }] }` |
| `POST /set_file_input` | body `{ tabId, selector, files: [absolute paths] }`: asks the extension to attach the files to the input (method `native`) |

`var/uploads` is created when missing and never cleared by the server. Every script using it calls `cleanUploads()` at its start, and again before each step which reads the directory. Helpers in [lib/uploads.ts](lib/uploads.ts): `uploadsDir`, `cleanUploads()`, `listUploads()`, `hashFile(path)`.

Examples (tests): `example026` - `example029`. They generate their test files into `var/upload_files/` (gitignored).

## Rules for functions executed in the page

Apply to functions given to `execute` (and to `createWaitForFn`, `Page.run`, `Page.waitFor` of the older code):

- function is sent as source text: it can't see variables nor imports of the script, pass values as arguments
- arguments and result have to be JSON serialisable (no DOM nodes, no functions)
- it runs in the page's own JS context (MAIN world). Option `world` of `execute` is accepted but the extension ignores it
- `console.log` inside goes to the console of the page, not to the terminal
- `undefined` arguments break the call, use `null`
- server gives up after 10s by default, longer code needs `execute(tabId, fn, ...args, { timeoutMs })`

## All functions of lib/

| Function | File | What it does |
| --- | --- | --- |
| `runAutomation(timeoutSec, async ({ ownTab }) => { ... }, { noVarDumpsClean = false }?)` | runAutomation.ts | wraps whole script: timeout, cleanup of tabs, see [Skeleton of a script](#skeleton-of-a-script) |
| `openTab(url, { app, timeoutMs = 20000, intervalMs = 500 }?)` | openTab.ts | opens url in new regular tab through the operating system, returns its id |
| `openUrl(tabId, url, { incognito = false, timeoutMs = 20000, onTab }?)` | openUrl.ts | navigates `tabId` to url, or with `incognito: true` opens url in new private tab. Returns id of the tab with the page |
| `findTabs(url)` | findTab.ts | ids of open tabs showing url, empty list when none |
| `findTab(url)` | findTab.ts | id of the first such tab, exits the process with 1 when none |
| `closeTab(tabId)` | closeTab.ts | closes a tab |
| `tabReady(tabId, timeoutMs = 5000)` | tabReady.ts | waits for `readyState` `complete` |
| `waitForIdle(tabId, { quietMs = 2000, timeoutMs = 30000, intervalMs = 500 }?)` | waitForIdle.ts | waits until the page is loaded and quiet, see [Waiting](#waiting) |
| `waitForSelector(tabId, selector, { gone = false, visible = false, timeoutMs = 10000, intervalMs = 500 }?)` | waitForSelector.ts | waits for an element to show up or go away, see [Waiting](#waiting) |
| `delay(ms = 1000)` | delay.ts | pause |
| `getHtml(tabId, name, selector = null)` | getHtml.ts | html of the document or of an element, dump point `DUMP_<name>` |
| `getFormValues(tabId, formSelector = "form")` | getFormValues.ts | `FormData` of the form as `{ name: [values] }` |
| `click(tabId, selector, { method = "full" }?)` | click.ts | clicks an element. Methods: `full`, `native`, `event`, `mouse`, `pointer`, `enter` |
| `typeText(tabId, selector, value, { method = "setter", clear = true }?)` | typeText.ts | types into input / textarea. Methods: `setter`, `value`, `pointer`, `keys`, `paste` |
| `selectOption(tabId, selector, choice, { method = "change", by = "value" }?)` | selectOption.ts | chooses option(s) of `<select>` by `value`, `label` or `index`. Methods: `change`, `pointer` |
| `setChecked(tabId, selector, checked, { method = "click" }?)` | setChecked.ts | ticks / unticks a checkbox, ticks a radio. Methods: `click`, `pointer`, `setter` |
| `uploadFile(tabId, selector, files, { method = "input" }?)` | uploadFile.ts | puts files from the disk into a file field or onto a drop zone. Methods: `input`, `drop`, `native` |
| `getFormFiles(tabId, formSelector = "form")` | getFormFiles.ts | files of the form as `{ name: [{ name, size, type, sha256 }] }` |
| `cleanUploads()`, `listUploads()`, `hashFile(path)`, `uploadsDir` | uploads.ts | directory `var/uploads` where the server saves posted files, sha256 of a file |
| `uploadServer({ app, connectionRegistry, log })` | uploadServer.ts | server module: `POST /automation/upload` and `POST /set_file_input`, mounted in `server/index.js`, not used by scripts |
| `execute(tabId, fnOrCode, ...args, { timeoutMs }?)` | execute.ts | runs function or code string in a tab, everything above is built on it. Last argument with key `world` or `timeoutMs` is taken as options |
| `getBridgeServerUrl()` | getBridgeServerUrl.ts | `{ PORT, connectHost }` of the server, default `127.0.0.1:4364` |
| `getLandingPage()` | getLandingPage.ts | url of the landing page built from `BRIDGE_TAB_PROTOCOL`, `BRIDGE_TAB_HOST`, `BRIDGE_TAB_PATHNAME`; throws when any is missing |
| `getConfig()` | getConfig.ts | `{ landingPage, bridgeOrigin }`: results of `getLandingPage()` and `getBridgeServerUrl()` in one call |
| `bridgeFetch(url, init?)` | bridgeFetch.ts | `fetch` to the server on a new connection each time, so a pause longer than about 5s (breakpoint, delay) doesn't end with `fetch failed` / `ECONNRESET`. Used by `execute`, `closeTab`, `findTabs` |
| `cleanDumps()`, `dump(name, content)`, `registerDumpName(name)` | dumps.ts | html dumps in `var/dumps`, used by `getHtml` and `runAutomation`, not called by scripts |
| `waitForOperator(message?)` | waitForOperator.ts | pauses the script until a key is pressed in the terminal |
| `sendTelegramMessage(text)` | telegram.ts | sends MarkdownV2 message, see [lib/TELEGRAM.md](lib/TELEGRAM.md) |
| `encode(fn, ...args)`, `decode(code)` | encFn.ts | function with arguments to code string (used by `execute`); `decode` evaluates code in node.js, only for trusted input |
| `createWaitForFn({ intervalMs, timeoutMs })` | waitFor.ts | older: creates `waitFor(tabId, fn, ...args)` polling inside the page, navigation breaks it. For elements use `waitForSelector` |
| `createWaitForSelector({ intervalMs, timeoutMs })` | waitFor.ts | older and broken: **doesn't wait**, returns `false` on the first check. Use `waitForSelector` from waitForSelector.ts |

Env variables:

| Variable | Used by | Meaning |
| --- | --- | --- |
| `BRIDGE_TAB_PROTOCOL`, `BRIDGE_TAB_HOST`, `BRIDGE_TAB_PATHNAME` | `getLandingPage` | parts of the landing page url, protocol with colon (`https:`) |
| `BRIDGE_BROWSER_APP` | `openTab` | application to open tabs in (macOS name, e.g. `Brave Browser`), default browser when not set |
| `DUMP_<name>` | `getHtml` | saves html of the call with that name to `var/dumps/<name>.html` |

Required env variables are read with `getTrimmedThrow(name)` from `envprocessor`: throws when missing or empty.

## Older code: prototype001, mot, example.ts

Written before the functions above, still working, built on `execute` and few other functions of `lib/`. New scripts should follow the examples instead.

| Script | What it is | Needs |
| --- | --- | --- |
| [prototype001/example_ai.ts](prototype001/example_ai.ts) | `Page` class with AI: open, wait, click, AI decision, AI function, close | `${ID}`, Claude API key, interactive terminal |
| [prototype001/himalayas.ts](prototype001/himalayas.ts) | complete scraper: paging, parsing, error handling, JSON file | `${ID}`, AI only when offers don't show up |
| [mot/mot.ts](mot/mot.ts) | production loop, private tab, Telegram. See [MOT.md](mot/MOT.md) | private data in `.env` |
| [example.ts](example.ts) | `execute` and `createWaitForFn` used directly | id of a tab, which it navigates away |

```bash
NODE_OPTIONS= node id.ts     # prints: export ID="browserId_xxx_tabId_yyy", paste it
NODE_OPTIONS= node --env-file .env automation/prototype001/example_ai.ts "${ID}"
```

### `Page` - prototype001/lib/page.ts

One tab as an object.

| Method | What it does | Returns / throws |
| --- | --- | --- |
| `Page.open(controlTabId, url)` | opens url in a new regular tab (with the user's sessions) and waits for load | `Page`. Throws when pop-ups are blocked |
| `new Page(tabId)` | takes over a tab which is already open | `Page` |
| `page.run(fn, args?, timeoutMs = 10000)` | runs function in the page | its result |
| `page.waitFor(fn, args?, { timeoutMs = 20000, intervalMs = 500 }?)` | repeats fn until it returns something else than `null` / `undefined`. **`false` ends waiting** | the value, throws on timeout |
| `page.waitForStable(fn, args?, { timeoutMs = 20000, intervalMs = 1000, times = 3 }?)` | repeats fn until it returns the same `times` times in a row, for content filled in late | the value, throws on timeout |
| `page.waitForLoad(timeoutMs = 30000)` | waits for `readyState` `complete` | throws on timeout |
| `page.goto(url)` | full navigation, waits for the new document | |
| `page.click(selector)` | `element.click()` only (method `native` of `click` from `lib/`) | throws unless exactly one element matches |
| `page.html(selector = "body")` | HTML without scripts, styles, svg and form values, meant for AI | string, throws when nothing matches |
| `page.close()` | closes the tab | |

`listTabs()` from the same file: all tabs of all connected browsers (`GET /allTabs`).

### AI - prototype001/lib/ai.ts

Needs `ANTHROPIC_API_KEY` and `CLAUDE_API_MODEL`. Sends `page.html(selector)` to Claude API, up to 400 000 characters.

| Function | What it does |
| --- | --- |
| `decide<T>(page, task, schema, selector = "body")` | AI answers with JSON matching the schema, the script acts on it. First choice |
| `generateFunction(page, task, selector = "body")` | AI writes a function, it runs in the page after Enter in the terminal. Throws when there is no interactive terminal |
| `recover(page, expected)` | tells what is on the page when expected elements are missing: `results`, `no_results`, `login_required`, `bot_check`, `dialog`, `other`. Dismisses a dialog, asks the operator to handle login and bot check |

### Helpers of prototype001

| Function | File | What it does |
| --- | --- | --- |
| `parseSalary(text)` | prototype001/lib/salary.ts | `"$185K – $261K per year"` -> `[185000, 261000]`, `undefined` without numbers |
| `JobOffer`, `Salary` | prototype001/types.ts | output format of job scrapers |

## Not available yet

- actions: hover, scroll, drag and drop of elements, the system dialog for choosing files, single keys and shortcuts other than Enter, typing into `contenteditable`
- click at a chosen position of the element (always the centre)
- iframes and shadow DOM, native `alert` / `confirm` dialogs
- real (trusted) mouse and keyboard events, screenshots, console and network capture: need a change in the extension

# html test pages

in server/public/automation/

- every example has its own page named and numbered like the example: `automation/example016_check_click.ts` -> `server/public/automation/example016_check_click.html` (the same for its css). Never extend the page of another example for a new one
- build the page around what is difficult for the thing the example shows, and describe that challenge in a comment at the top of the html
- form pages: the form is `form#form`, the page keeps what its own javascript registered in `window.__app` and prints it as json to `<pre id="state">`, so examples can read it with `getHtml(tabId, name, "#state")`
- `data-testid` on every element the examples touch

always place somewhere just after opening body tag <a href="..">up</a>

# MOT automation - how it works

Context document for AI. Describes the flow starting from the `xx` command `automate_mot`.

Purpose: every 5 minutes walk through the Northern Ireland MOT booking site (https://dva-bookings.nidirect.gov.uk/) in a private browser tab, read the list of test centres, and send a Telegram message when a centre of interest has slots. It only reads availability. It never books anything.

## Files

| File | Role |
| --- | --- |
| `xx.ts` | defines `automate_mot`, which prints instructions |
| `id.ts` | prints id of the tab with `browser_automation.html` and exits |
| `automation/mot/mot.ts` | main script: loop, page steps, notification |
| `automation/lib/execute.ts` | `execute`: runs code in a tab |
| `automation/lib/waitFor.ts` | `createWaitForFn`, `createWaitForSelector` |
| `automation/lib/tabReady.ts`, `closeTab.ts`, `delay.ts`, `waitForOperator.ts` | one function each, named like the file |
| `automation/lib/getBridgeServerUrl.ts` | `getBridgeServerUrl`: server address |
| `automation/lib/encFn.ts` | `encode`: turns function + args into a code string |
| `automation/mot/checkMotArray.ts` | filters the centre list, holds the centres of interest |
| `automation/lib/telegram.ts` | sends the message through the Telegram Bot API |

Outside this document's scope: the bridge server (`server/index.js`) and the browser extension. They are described here only as seen from the automation code; their internals were not read when writing this.

## Prerequisites

- bridge server running (`xx start` prints the commands)
- browser with the OS Browser Bridge extension, connected to the server
- extension able to open and control private tabs
- `.env` in the project root:

| Variable | Used by | If missing |
| --- | --- | --- |
| `HOST`, `PORT` | all server calls | `id.ts` throws; `automation/` falls back to `127.0.0.1:4364` |
| `MOT_LICENSE_PLATE` | `mot.ts` | exits at start |
| `MOT_VIN_LAST_4_DIGITS` | `mot.ts` | exits at start |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | `telegram.ts` | error in the log each time a message should be sent, the loop continues |
| `WORLD` (optional) | `execute` | defaults to `ISOLATED` |

`HOST=0.0.0.0` is converted to `127.0.0.1` for connecting.

## Starting it

`xx automate_mot` does **not** start the automation. It creates `var/mot` and prints the steps:

1. `node id.ts` - tells to open https://stopsopa.github.io/pages/services/browser_automation.html, prints `export ID="<tabId>"` for each open tab with that page (`GET /allTabs`), then exits (code 1 when there is no such tab).
2. Open https://stopsopa.github.io/pages/services/browser_automation.html. This is the **control tab**. Copy its id.
3. Run the script with that id:

```bash
export BROWSER_TAB="<tab id>"
NODE_OPTIONS= node --env-file .env automation/mot/mot.ts "${BROWSER_TAB}" 2>&1 | tee "var/mot/log_<timestamp>.log"
```

- `NODE_OPTIONS=` stops the debugger from attaching.
- The log timestamp is computed when `xx` prints the command, so reusing the same printed command overwrites the same log.
- The printed map link shows the locations of the test centres. The script does not use it.

## Two tabs

- **Control tab**: id from `process.argv[2]`, stays open the whole time. Used to request the private tab. Its border switches red/green on each check, as a sign of life.
- **Private tab**: created for each check, closed after it. Its id is kept in `incognitoTab`. All booking steps happen here.

## Information flow

```
mot.ts
  | execute(tabId, fn, ...args)
  | encode() -> "(fn source)(JSON args)"
  v
POST http://HOST:PORT/eval   { tabId, code, world, timeoutMs? }
  v
bridge server -> browser extension -> code runs in the tab
  v
{ success, result | error }  -> execute() returns result or throws
```

Opening the private tab takes a different route, through page events in the control tab:

```
mot.ts -> execute() in control tab
  page code dispatches CustomEvent "os_browser_bridge" on document.documentElement
    detail: { event: "create_new_private_tab", payload: { url } }
  extension opens the tab
  reply event "os_browser_bridge_create_new_private_tab" arrives on document
  -> e.detail is returned through /eval -> mot.ts reads newTabInfo.tab.tab
```

Closing it skips page code: `closeTab()` -> `POST /close_tab/<tabId>`.

Notification: `mot.ts` -> `sendTelegramMessage()` -> `https://api.telegram.org/bot<token>/sendMessage`.

### Rules for functions passed to `execute` / `waitFor`

- They are sent as source text (`.toString()`) and run in the browser. They cannot see variables or imports from `mot.ts`; pass values as arguments.
- Arguments go through `JSON.stringify`, so no functions or DOM nodes.
- Their `console.log` goes to the browser console, not the terminal log.
- A last argument containing the key `world` or `timeoutMs` is taken as options, not passed to the function.

## One check, step by step

`check()` in `mot.ts`:

1. Control tab: switch border colour, open private tab at the booking site.
2. Home: wait for `#homeNormalJourney`, click the element next to it ("Book Online").
3. Vehicle form (`#myForm`): fill plate (`maxlength="12"`) and last 4 VIN characters (`maxlength="4"`), submit. Several inputs match, so it takes the first one whose `position` is not `fixed`.
4. Vehicle confirmation: click checkbox, submit.
5. Questions: click `#isDifficultiesNo` and `#isDisabledBadgeHolderNo`, submit.
6. Centres: open `[data-toggle="dropdown"]`, collect the text of `[class="optgroup-1"]` elements once there are more than 8.
7. Log the list as `[time] [check #n] list [...]`.
8. `availableMot(list)`, then notify if it returns something.

`tabReady()` runs after page changes. It polls every second, up to 20 s here, until `document.readyState` is `complete` and the URL is http(s).

## Deciding whether to notify

List items look like `BALLYMENANone Available` or `COLERAINENone October 2026`.

`availableMot`:

1. drops items ending with `None Available`
2. keeps items starting with a name from `subsetImInterestedWith` (currently `BALLYMENA`, `COOKSTOWN`)
3. returns the matches, or `undefined` if there are none

To watch other centres, edit `subsetImInterestedWith` in `automation/mot/checkMotArray.ts`.

The message contains the plate, VIN digits, matched centres in bold, and the full list. It is sent only if it differs from the previous one (`lastSentMessage`, in memory, lost on restart). A change in any centre on the full list therefore triggers a new message while a match exists.

## Loop, errors, shutdown

- Endless loop: `check()`, close private tab, wait 5 minutes (`mainLoopDelay`). The wait starts after the check ends.
- An error in a check is logged as `catch block: ...`; the loop continues with the next check.
- `SIGINT`, `SIGTERM`, uncaught exceptions and unhandled rejections close the private tab, then exit with code 0.

| Timing | Value |
| --- | --- |
| between checks | 5 min |
| `tabReady` limit | 20 s |
| `waitFor` / `waitForSelector` | every 1 s, up to 10 s |
| `/eval` timeout sent for `waitFor` | 15 s (10 s + 5 s, so the browser error arrives first) |

## Known pitfalls in current code

- **`waitForSelector` does not really wait.** `waitFor` stops on any value other than `null`/`undefined`, but `waitForSelector` returns `true`/`false`, so `false` ends the wait at once. The "Book Online" check has the same problem. Conditions should return `null` when not met, as the input and centre list checks do.
- `waitForSelector` compares with `===`, so it needs exactly `count` elements, although its comment says "at least".
- `tabReady` right after a click may see the old page, still `complete`, and return too early.
- `lastSentMessage` is set before sending. If Telegram fails, the same message is not retried.
- `lastSentMessage` is not cleared when slots disappear. If the identical list comes back later, there is no new message.
- Centre names are not escaped for Telegram MarkdownV2. Special characters such as `.`, `-` or `(` in a name would make Telegram reject the message.
- Missing Telegram variables are noticed only when slots are found. The error goes to the log, the loop continues and nothing is sent.
- The `description` of `automate_mot` in `xx.ts` says "stop server", which is wrong.

## Debugging

- `Failed to reach server` - bridge server not running, or wrong `HOST`/`PORT`.
- Error on the first `execute` - control tab id is stale; get a new one with `node id.ts`.
- `tabReady timed out` - private tab did not load or the extension cannot access it.
- `waitFor timed out` - page layout changed; the error includes the source of the failing function.
- To pause and inspect the page, use `await waitForOperator()` (already imported; a commented-out call is in `check()`).

/**
 * node --env-file .env automation/example025_click_matrix.ts
 *
 * Runs every method of click() on every target of the click test pages (example020 - example024) and
 * prints a table which method works where. It is the evidence behind the choice of the default method
 * and the place to look when deciding which method to use on a real page.
 * 1. opens one regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. for every target and every method: loads the page fresh, clicks once, then checks html of #state
 *    (what the page registered)
 * 3. prints the table
 * 4. the tab is closed by runAutomation()
 *
 * Many combinations are expected to fail: every page is built to be difficult. The script fails
 * (exit code 1) only when the table is different than expected below.
 *
 * It has no html page of its own, it uses pages of the other click examples.
 */

import assert from "node:assert";

import { click, clickMethods } from "./lib/click.ts";
import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { openUrl } from "./lib/openUrl.ts";
import { runAutomation } from "./lib/runAutomation.ts";

const { PORT, connectHost } = getBridgeServerUrl();

// One row for every element we click.
//   state   what the page is expected to print in #state after one successful click
//   works   methods expected to work on that element
const targets = [
  {
    page: "example020_click_native.html",
    selector: "#button",
    state: '"button":1',
    works: ["full", "native", "event", "mouse", "pointer", "enter"],
  },
  {
    page: "example020_click_native.html",
    selector: "#link",
    state: '"hash":"#clicked"',
    works: ["full", "native", "event", "mouse", "pointer", "enter"],
  },
  {
    page: "example020_click_native.html",
    selector: "#icon",
    state: '"icon":1',
    works: ["full", "event", "mouse", "pointer", "enter"],
  },
  {
    page: "example021_click_event.html",
    selector: "#rating",
    state: '"stars":3',
    works: ["full", "event", "mouse", "pointer", "enter"],
  },
  {
    page: "example022_click_mouse.html",
    selector: "#trigger",
    state: '"open":true',
    works: ["full", "mouse"],
  },
  {
    page: "example023_click_pointer.html",
    selector: "#trigger",
    state: '"open":true',
    works: ["full", "pointer"],
  },
  {
    page: "example024_click_enter.html",
    selector: "#keys_only",
    state: '"activated":1',
    works: ["enter"],
  },
  {
    page: "example024_click_enter.html",
    selector: "#both",
    state: '"toggled":1',
    works: ["full", "native", "event", "mouse", "pointer"],
  },
];

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(600, async function ({ ownTab }) {
  const tabId = await openTab(`http://${connectHost}:${PORT}/automation/${targets[0].page}`, { timeoutMs: 20_000 });

  ownTab(tabId);

  const table: Record<string, Record<string, string>> = {};

  // what really happened, compared at the end with works lists of the targets above
  const worked: Record<string, string[]> = {};

  const expected: Record<string, string[]> = {};

  for (const [index, item] of targets.entries()) {
    // row of the table: page and the element
    const row = `${item.page} ${item.selector}`;

    table[row] = {};

    worked[row] = [];

    expected[row] = clickMethods.filter((method) => item.works.includes(method));

    for (const method of clickMethods) {
      // every combination starts from freshly loaded page (without the hash the link of example020 adds)
      await openUrl(tabId, `http://${connectHost}:${PORT}/automation/${item.page}`, { timeoutMs: 20_000 });

      let pass = false;

      try {
        await click(tabId, item.selector, { method });

        // name of the dump has to be unique in the script: DUMP_state_4_mouse=1 saves var/dumps/state_4_mouse.html
        const state = await getHtml(tabId, `state_${index}_${method}`, "#state");

        pass = state.includes(item.state);
      } catch (e) {
        // method which can't click the element at all (native on svg)
      }

      table[row][method] = pass ? "ok" : "-";

      if (pass) {
        worked[row].push(method);
      }
    }
  }

  console.table(table);

  assert.deepStrictEqual(worked, expected, "methods which worked on each element");

  console.log("OK: the table is as expected");
});

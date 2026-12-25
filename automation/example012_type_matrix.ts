/**
 * node --env-file .env automation/example012_type_matrix.ts
 *
 * Runs every method of typeText() on every field (input and textarea) of every typing test page
 * (example007 - example011) and prints
 * a table which method works where. It is the evidence behind the choice of the default method and
 * the place to look when deciding which method to use on a real page.
 * 1. opens one regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. for every page and every method: loads the page fresh, types, then checks the form
 *    (getFormValues(), what the browser would submit) and html of #state (what the page registered)
 * 3. prints the table
 * 4. the tab is closed by runAutomation()
 *
 * Most combinations are expected to fail: every page is built to be difficult. The script fails
 * (exit code 1) only when the table is different than expected below.
 *
 * It has no html page of its own, it uses pages of the other typing examples.
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { openUrl } from "./lib/openUrl.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { typeMethods, typeText } from "./lib/typeText.ts";

const { PORT, connectHost } = getBridgeServerUrl();

// One row for every field we type into: input and textarea of every page.
//   text      what is typed
//   form      what FormData of the form is expected to have under name
//   state     what the page is expected to print in #state under stateKey
//   works     methods expected to work on that field
const pages = [
  {
    page: "example007_type_value.html",
    selector: "#field",
    name: "field",
    stateKey: "state",
    text: "hello world",
    form: "hello world",
    state: "hello world",
    works: ["setter", "pointer"],
  },
  {
    page: "example007_type_value.html",
    selector: "#area",
    name: "area",
    stateKey: "area",
    text: "first line\nsecond line",
    form: "first line\nsecond line",
    state: "first line\nsecond line",
    works: ["setter", "pointer"],
  },
  {
    page: "example008_type_keys.html",
    selector: "#field",
    name: "field",
    stateKey: "state",
    text: "4111111111111111",
    form: "4111 1111 1111 1111",
    state: "4111111111111111",
    works: ["keys"],
  },
  {
    page: "example008_type_keys.html",
    selector: "#area",
    name: "area",
    stateKey: "area",
    text: "ab\ncd",
    form: "AB\nCD",
    state: "AB\nCD",
    works: ["keys"],
  },
  {
    page: "example009_type_pointer.html",
    selector: "#field",
    name: "field",
    stateKey: "state",
    text: "John Smith",
    form: "John Smith",
    state: "John Smith",
    works: ["pointer"],
  },
  {
    page: "example009_type_pointer.html",
    selector: "#area",
    name: "area",
    stateKey: "area",
    text: "note line 1\nnote line 2",
    form: "note line 1\nnote line 2",
    state: "note line 1\nnote line 2",
    works: ["pointer"],
  },
  {
    page: "example010_type_setter.html",
    selector: "#field",
    name: "field",
    stateKey: "state",
    text: "react value",
    form: "react value",
    state: "react value",
    works: ["setter"],
  },
  {
    page: "example010_type_setter.html",
    selector: "#area",
    name: "area",
    stateKey: "area",
    text: "react\ntextarea",
    form: "react\ntextarea",
    state: "react\ntextarea",
    works: ["setter"],
  },
  {
    page: "example011_type_paste.html",
    selector: "#digit1",
    name: "digit",
    stateKey: "state",
    text: "123456",
    form: "123456",
    state: "123456",
    works: ["paste"],
  },
  {
    page: "example011_type_paste.html",
    selector: "#area",
    name: "area",
    stateKey: "area",
    text: "  alpha  \n\n  beta ",
    form: "alpha\nbeta",
    state: "alpha\nbeta",
    works: ["paste"],
  },
];

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(300, async function ({ ownTab }) {
  const tabId = await openTab(`http://${connectHost}:${PORT}/automation/${pages[0].page}`, { timeoutMs: 20_000 });

  ownTab(tabId);

  const table: Record<string, Record<string, string>> = {};

  // what really happened, compared at the end with works lists of the pages above
  const worked: Record<string, string[]> = {};

  const expected: Record<string, string[]> = {};

  for (const [index, item] of pages.entries()) {
    // row of the table: page and the field
    const row = `${item.page} ${item.selector}`;

    table[row] = {};

    worked[row] = [];

    expected[row] = typeMethods.filter((method) => item.works.includes(method));

    for (const method of typeMethods) {
      // every combination starts from freshly loaded page
      await openUrl(tabId, `http://${connectHost}:${PORT}/automation/${item.page}`, { timeoutMs: 20_000 });

      await typeText(tabId, item.selector, item.text, { method });

      const form = await getFormValues(tabId, "#form");

      // name of the dump has to be unique in the script: DUMP_state_2_keys=1 saves var/dumps/state_2_keys.html
      const state = await getHtml(tabId, `state_${index}_${method}`, "#state");

      const inForm = (form[item.name] || []).join("");

      // JSON.stringify: the page prints its state as json, new line is \n there
      const pass = inForm === item.form && state.includes(`"${item.stateKey}":${JSON.stringify(item.state)}`);

      table[row][method] = pass ? "ok" : "-";

      if (pass) {
        worked[row].push(method);
      }
    }
  }

  console.table(table);

  assert.deepStrictEqual(worked, expected, "methods which worked on each field");

  console.log("OK: the table is as expected");
});

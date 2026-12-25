/**
 * node --env-file .env automation/example014_select_pointer.ts
 * DUMP_state_after_change=1 DUMP_state_after_pointer=1 node --env-file .env automation/example014_select_pointer.ts
 *
 * Example of choosing an option of a dropdown with selectOption(), method "pointer", on test page
 * server/public/automation/example014_select_pointer.html.
 * Challenge of the page: it accepts a choice only from a dropdown which was pressed with a pointer before.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. chooses an option with default method "change": the form has it, the page doesn't register it
 *    (limit of the default method)
 * 3. chooses another option with method "pointer": now the page has it too
 * 4. every step is asserted with the form (getFormValues(), what the browser would submit) and html
 *    of #state (what javascript of the page registered), fails (exit code 1) when something is different
 * 5. the tab is closed by runAutomation()
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { selectOption } from "./lib/selectOption.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example014_select_pointer.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  const first = await selectOption(tabId, "#size", "m");

  console.log("selected:", first);

  const form = await getFormValues(tabId, "#form");

  console.log("form:", form);

  const state = await getHtml(tabId, "state_after_change", "#state");

  console.log("page:", state);

  // the dropdown and the form have the choice
  assert.deepStrictEqual(first.values, ["m"], "selected value of #size");
  assert.deepStrictEqual(form, { size: ["m"] }, "FormData of the form");

  // but the page didn't register it: the dropdown was never pressed
  assert.ok(state.includes('{"size":"","opened":false}'), `the page was expected to ignore the choice, #state is: ${state}`);

  console.log(`OK: confirmed limit of method "change", the form has the choice but the page didn't register it`);

  const second = await selectOption(tabId, "#size", "Large", { by: "label", method: "pointer" });

  console.log("selected:", second);

  const formAfter = await getFormValues(tabId, "#form");

  console.log("form:", formAfter);

  const stateAfter = await getHtml(tabId, "state_after_pointer", "#state");

  console.log("page:", stateAfter);

  assert.deepStrictEqual(second.values, ["l"], "selected value of #size");
  assert.deepStrictEqual(formAfter, { size: ["l"] }, "FormData of the form");

  assert.ok(
    stateAfter.includes('{"size":"l","opened":true}'),
    `the page didn't register the choice made with method "pointer", #state is: ${stateAfter}`,
  );

  console.log(`OK: method "pointer" works on this page`);
});

/**
 * node --env-file .env automation/example015_select_multiple.ts
 * DUMP_state_two=1 node --env-file .env automation/example015_select_multiple.ts
 *
 * Example of choosing more options at once in <select multiple> with selectOption() given a list,
 * on test page server/public/automation/example015_select_multiple.html.
 * Challenge of the page: the whole selection has to be set and read as a list, value property
 * of such select tells only about the first selected option.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. chooses two options by value
 * 3. chooses other options by label: given list replaces the previous selection
 * 4. empty list unselects everything, the field disappears from the form
 * 5. every step is asserted with the form (getFormValues(), what the browser would submit) and html
 *    of #state (what javascript of the page registered), fails (exit code 1) when something is different
 * 6. asserts that disabled option is refused
 * 7. the tab is closed by runAutomation()
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { selectOption } from "./lib/selectOption.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example015_select_multiple.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  const two = await selectOption(tabId, "#toppings", ["cheese", "olives"]);

  console.log("selected:", two);

  assert.deepStrictEqual(two.values, ["cheese", "olives"], "selected values of #toppings");
  assert.deepStrictEqual(two.labels, ["Cheese", "Olives"], "selected labels of #toppings");

  const formTwo = await getFormValues(tabId, "#form");

  console.log("form:", formTwo);

  assert.deepStrictEqual(formTwo, { toppings: ["cheese", "olives"] }, "FormData of the form");

  const stateTwo = await getHtml(tabId, "state_two", "#state");

  console.log("page:", stateTwo);

  assert.ok(stateTwo.includes('{"toppings":["cheese","olives"]}'), `the page didn't register the choice, #state is: ${stateTwo}`);

  // the list is the whole new selection: cheese and olives are unselected
  const other = await selectOption(tabId, "#toppings", ["Ham", "Onion"], { by: "label" });

  console.log("selected:", other);

  assert.deepStrictEqual(other.values, ["ham", "onion"], "selected values of #toppings");

  const formOther = await getFormValues(tabId, "#form");

  console.log("form:", formOther);

  assert.deepStrictEqual(formOther, { toppings: ["ham", "onion"] }, "FormData of the form");

  const none = await selectOption(tabId, "#toppings", []);

  console.log("selected:", none);

  assert.deepStrictEqual(none.values, [], "selected values of #toppings");

  // select without selected option is not sent at all
  const formNone = await getFormValues(tabId, "#form");

  console.log("form:", formNone);

  assert.deepStrictEqual(formNone, {}, "FormData of the form");

  const stateNone = await getHtml(tabId, "state_none", "#state");

  console.log("page:", stateNone);

  assert.ok(stateNone.includes('{"toppings":[]}'), `the page didn't register empty selection, #state is: ${stateNone}`);

  // user can't pick disabled option, neither can we
  await assert.rejects(selectOption(tabId, "#toppings", ["cheese", "pineapple"]), /is disabled/);

  console.log("OK: choosing more options works on this page");
});

/**
 * node --env-file .env automation/example013_select_change.ts
 * DUMP_state_pl_krk=1 node --env-file .env automation/example013_select_change.ts
 *
 * Example of choosing options of dropdowns with selectOption(), default method "change", on test page
 * server/public/automation/example013_select_change.html.
 * Challenge of the page: two dependent dropdowns, options of #city are loaded with a delay after
 * a country is chosen, so the script has to wait for them.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. chooses a country by value, waits for its cities, chooses a city by label
 * 3. asserts the form (getFormValues(), what the browser would submit) and html of #state
 *    (what javascript of the page registered)
 * 4. chooses another country by index: the page resets the city
 * 5. asserts that disabled option and option which doesn't exist are refused
 * 6. the tab is closed by runAutomation()
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { selectOption } from "./lib/selectOption.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example013_select_change.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // by value (default)
  const country = await selectOption(tabId, "#country", "pl");

  console.log("country:", country);

  assert.deepStrictEqual(country.values, ["pl"], "selected value of #country");
  assert.deepStrictEqual(country.labels, ["Poland"], "selected label of #country");

  // cities come after a delay, choosing before they are there would throw "no option"
  await waitForSelector(tabId, '#city option[value="krk"]');

  // by text the user sees
  const city = await selectOption(tabId, "#city", "Krakow", { by: "label" });

  console.log("city:", city);

  assert.deepStrictEqual(city.values, ["krk"], "selected value of #city");

  // what the browser would submit
  const form = await getFormValues(tabId, "#form");

  console.log("form:", form);

  assert.deepStrictEqual(form, { country: ["pl"], city: ["krk"] }, "FormData of the form");

  // what javascript of the page registered, the page prints it to #state
  const state = await getHtml(tabId, "state_pl_krk", "#state");

  console.log("page:", state);

  assert.ok(state.includes('{"country":"pl","city":"krk"}'), `the page didn't register the choice, #state is: ${state}`);

  // by position: 0 is "choose country", 1 Poland, 2 Germany
  const other = await selectOption(tabId, "#country", 2, { by: "index" });

  console.log("country:", other);

  assert.deepStrictEqual(other.values, ["de"], "selected value of #country");

  await waitForSelector(tabId, '#city option[value="ber"]');

  const formAfter = await getFormValues(tabId, "#form");

  console.log("form:", formAfter);

  assert.deepStrictEqual(formAfter, { country: ["de"], city: [""] }, "FormData of the form after changing the country");

  const stateAfter = await getHtml(tabId, "state_de", "#state");

  console.log("page:", stateAfter);

  assert.ok(stateAfter.includes('{"country":"de","city":""}'), `the page didn't reset the city, #state is: ${stateAfter}`);

  // user can't pick disabled option, neither can we
  await assert.rejects(selectOption(tabId, "#country", "fr"), /is disabled/);

  await assert.rejects(selectOption(tabId, "#country", "xx"), /no option with value >xx<, available:/);

  console.log(`OK: method "change" works on this page`);
});

/**
 * node --env-file .env automation/example016_check_click.ts
 * DUMP_state_all=1 node --env-file .env automation/example016_check_click.ts
 *
 * Example of ticking and unticking checkboxes with setChecked(), default method "click", on test page
 * server/public/automation/example016_check_click.html.
 * Challenge of the page: checkboxes depending on each other (master checkbox with three toppings,
 * checkbox enabling the submit button), the page reacts to every change.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. ticks, ticks again (nothing happens) and unticks a checkbox
 * 3. ticks checkbox without value attribute: the page enables the submit button
 * 4. ticks master checkbox: all toppings get ticked, then unticks one of them
 * 5. after every step asserts the form (getFormValues(), what the browser would submit) and html
 *    of #state (what javascript of the page registered), fails (exit code 1) when something is different
 * 6. asserts that disabled checkbox and element which is not a checkbox are refused
 * 7. the tab is closed by runAutomation()
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { setChecked } from "./lib/setChecked.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example016_check_click.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // nothing is ticked at the beginning: unticked checkboxes are not in the form at all
  const formStart = await getFormValues(tabId, "#form");

  assert.deepStrictEqual(formStart, {}, "FormData of the form at the beginning");

  // ---- tick
  const ticked = await setChecked(tabId, "#newsletter", true);

  console.log("newsletter:", ticked);

  assert.deepStrictEqual(ticked, { method: "click", checked: true, changed: true }, "result of ticking #newsletter");

  const formTicked = await getFormValues(tabId, "#form");

  console.log("form:", formTicked);

  assert.deepStrictEqual(formTicked, { newsletter: ["yes"] }, "FormData of the form after ticking #newsletter");

  const stateTicked = await getHtml(tabId, "state_ticked", "#state");

  console.log("page:", stateTicked);

  assert.ok(stateTicked.includes('"newsletter":true'), `the page didn't register ticked #newsletter, #state is: ${stateTicked}`);

  // ---- tick what is ticked already: it sets the state, it doesn't toggle
  const again = await setChecked(tabId, "#newsletter", true);

  assert.deepStrictEqual(again, { method: "click", checked: true, changed: false }, "result of ticking #newsletter again");

  // ---- untick
  const unticked = await setChecked(tabId, "#newsletter", false);

  console.log("newsletter:", unticked);

  assert.deepStrictEqual(unticked, { method: "click", checked: false, changed: true }, "result of unticking #newsletter");

  const formUnticked = await getFormValues(tabId, "#form");

  console.log("form:", formUnticked);

  assert.deepStrictEqual(formUnticked, {}, "FormData of the form after unticking #newsletter");

  const stateUnticked = await getHtml(tabId, "state_unticked", "#state");

  assert.ok(stateUnticked.includes('"newsletter":false'), `the page didn't register unticked #newsletter, #state is: ${stateUnticked}`);

  // ---- checkbox without value attribute is sent as "on", the page enables the button
  await waitForSelector(tabId, "#submit:disabled");

  await setChecked(tabId, "#terms", true);

  const formTerms = await getFormValues(tabId, "#form");

  console.log("form:", formTerms);

  assert.deepStrictEqual(formTerms, { terms: ["on"] }, "FormData of the form after ticking #terms");

  const stateTerms = await getHtml(tabId, "state_terms", "#state");

  console.log("page:", stateTerms);

  assert.ok(stateTerms.includes('"terms":true'), `the page didn't register ticked #terms, #state is: ${stateTerms}`);

  assert.ok(stateTerms.includes('"submitEnabled":true'), `the page didn't enable the button, #state is: ${stateTerms}`);

  // the button itself: :enabled matches only when the page really enabled it
  await waitForSelector(tabId, "#submit:enabled");

  // ---- master checkbox ticks all toppings
  await setChecked(tabId, "#all", true);

  const formAll = await getFormValues(tabId, "#form");

  console.log("form:", formAll);

  assert.deepStrictEqual(
    formAll,
    { terms: ["on"], topping: ["cheese", "ham", "olives"] },
    "FormData of the form after ticking #all",
  );

  const stateAll = await getHtml(tabId, "state_all", "#state");

  console.log("page:", stateAll);

  assert.ok(
    stateAll.includes('"toppings":["cheese","ham","olives"],"all":"all"'),
    `the page didn't tick all toppings, #state is: ${stateAll}`,
  );

  // ---- untick one topping: the page unticks the master checkbox and marks it as "some"
  await setChecked(tabId, "#ham", false);

  const formSome = await getFormValues(tabId, "#form");

  console.log("form:", formSome);

  assert.deepStrictEqual(formSome, { terms: ["on"], topping: ["cheese", "olives"] }, "FormData of the form after unticking #ham");

  const stateSome = await getHtml(tabId, "state_some", "#state");

  console.log("page:", stateSome);

  assert.ok(
    stateSome.includes('"toppings":["cheese","olives"],"all":"some"'),
    `the page didn't register unticked #ham, #state is: ${stateSome}`,
  );

  // master checkbox is neither ticked nor unticked now
  const master = await waitForSelector(tabId, "#all:indeterminate");

  assert.strictEqual(master.count, 1, "#all is in indeterminate state");

  // ---- what a user can't do, we can't either
  await assert.rejects(setChecked(tabId, "#locked", true), /the element is disabled/);

  await assert.rejects(setChecked(tabId, "#submit", true), /is not a checkbox nor a radio/);

  await assert.rejects(setChecked(tabId, "#never_there", true), /nothing matches selector/);

  console.log(`OK: ticking and unticking checkboxes with method "click" works on this page`);
});

/**
 * node --env-file .env automation/example024_click_enter.ts
 * DUMP_state_enter=1 node --env-file .env automation/example024_click_enter.ts
 *
 * Example of clicking with click(), method "enter" (Enter key, then click), on test page
 * server/public/automation/example024_click_enter.html. It shows where "enter" is the only
 * choice and where it is the wrong one, on two elements of the page:
 *   #keys_only  reacts only to Enter key
 *   #both       reacts to Enter key and to click, each of them toggles it
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. #keys_only with default method "full": nothing happens (limit of pointer and mouse events)
 * 3. #keys_only with "enter": activated once
 * 4. #both with "enter": toggled twice, so it ends switched off (limit of "enter")
 * 5. #both with default method: toggled once, switched on
 * 6. every step is asserted with html of #state (what javascript of the page registered),
 *    fails (exit code 1) when something is different
 * 7. the tab is closed by runAutomation()
 *
 * All methods on all click pages at once: example025_click_matrix.ts
 */

import assert from "node:assert";

import { click } from "./lib/click.ts";
import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example024_click_enter.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // ---- element reacting only to the keyboard: pointer, mouse and click events do nothing
  const full = await click(tabId, "#keys_only");

  assert.deepStrictEqual(full, { method: "full", tag: "span" }, "default method is full");

  const stateFull = await getHtml(tabId, "state_full", "#state");

  console.log("page:", stateFull);

  assert.ok(stateFull.includes('"activated":0'), `the element was not expected to be activated, #state is: ${stateFull}`);

  console.log(`OK: confirmed limit of method "full", element reacting only to Enter was not activated`);

  await click(tabId, "#keys_only", { method: "enter" });

  const stateEnter = await getHtml(tabId, "state_enter", "#state");

  console.log("page:", stateEnter);

  assert.ok(stateEnter.includes('"activated":1'), `the element was expected to be activated once, #state is: ${stateEnter}`);

  console.log(`OK: method "enter" works on element reacting only to Enter`);

  // ---- element reacting to both: Enter and click of method "enter" toggle it twice
  await click(tabId, "#both", { method: "enter" });

  const stateTwice = await getHtml(tabId, "state_twice", "#state");

  console.log("page:", stateTwice);

  assert.ok(stateTwice.includes('"toggled":2,"on":false'), `the element was expected to be toggled twice, #state is: ${stateTwice}`);

  console.log(`OK: confirmed limit of method "enter", element reacting to Enter and click was toggled twice`);

  await click(tabId, "#both");

  const stateOnce = await getHtml(tabId, "state_once", "#state");

  console.log("page:", stateOnce);

  assert.ok(stateOnce.includes('"toggled":3,"on":true'), `the element was expected to be toggled once more, #state is: ${stateOnce}`);

  console.log(`OK: default method toggles that element once`);
});

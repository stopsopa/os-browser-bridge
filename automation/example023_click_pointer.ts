/**
 * node --env-file .env automation/example023_click_pointer.ts
 * DUMP_state_chosen=1 node --env-file .env automation/example023_click_pointer.ts
 *
 * Example of clicking with click(), method "pointer" (pointerdown, pointerup, click), on test page
 * server/public/automation/example023_click_pointer.html.
 * Challenge of the page: menu driven by pointer events only, it opens on pointerdown and an item
 * is chosen on pointerup.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. clicks the button of the menu with method "mouse": nothing opens (limit of mouse events)
 * 3. clicks it with method "pointer": the menu opens, waits for the item to be visible
 * 4. clicks an item: the page takes the action and closes the menu
 * 5. every step is asserted with html of #state (what javascript of the page registered),
 *    fails (exit code 1) when something is different
 * 6. the tab is closed by runAutomation()
 *
 * All methods on all click pages at once: example025_click_matrix.ts
 */

import assert from "node:assert";

import { click } from "./lib/click.ts";
import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example023_click_pointer.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // ---- mouse events don't open the menu
  await click(tabId, "#trigger", { method: "mouse" });

  const stateMouse = await getHtml(tabId, "state_mouse", "#state");

  console.log("page:", stateMouse);

  assert.ok(stateMouse.includes('{"open":false,"action":""}'), `the menu was not expected to open, #state is: ${stateMouse}`);

  console.log(`OK: confirmed limit of method "mouse", the menu didn't open`);

  // ---- pointerdown opens it
  await click(tabId, "#trigger", { method: "pointer" });

  const item = await waitForSelector(tabId, '#menu [data-action="copy"]', { visible: true });

  console.log("item:", item);

  assert.strictEqual(item.text, "Copy", "text of the item");

  const stateOpen = await getHtml(tabId, "state_open", "#state");

  assert.ok(stateOpen.includes('"open":true'), `the menu was expected to be open, #state is: ${stateOpen}`);

  // ---- choose the item
  await click(tabId, '#menu [data-action="copy"]', { method: "pointer" });

  await waitForSelector(tabId, "#menu", { gone: true, visible: true });

  const stateChosen = await getHtml(tabId, "state_chosen", "#state");

  console.log("page:", stateChosen);

  assert.ok(stateChosen.includes('{"open":false,"action":"copy"}'), `the page didn't register the action, #state is: ${stateChosen}`);

  console.log(`OK: method "pointer" works on this page`);
});

/**
 * node --env-file .env automation/example022_click_mouse.ts
 * DUMP_state_chosen=1 node --env-file .env automation/example022_click_mouse.ts
 *
 * Example of clicking with click(), method "mouse" (mousedown, mouseup, click), on test page
 * server/public/automation/example022_click_mouse.html.
 * Challenge of the page: custom dropdown built from divs (not a <select>, so selectOption() can't
 * be used), its list opens on mousedown, not on click.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. clicks the dropdown with method "event": nothing opens (limit of click event alone)
 * 3. clicks it with method "mouse": the list opens, waits for the option to be visible
 * 4. clicks an option: the page takes the value and closes the list
 * 5. opens the list again and clicks outside of it: the list closes without a choice
 * 6. every step is asserted with the form (getFormValues(), what the browser would submit) and html
 *    of #state (what javascript of the page registered), fails (exit code 1) when something is different
 * 7. the tab is closed by runAutomation()
 *
 * All methods on all click pages at once: example025_click_matrix.ts
 */

import assert from "node:assert";

import { click } from "./lib/click.ts";
import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example022_click_mouse.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // ---- click event alone doesn't open the list
  await click(tabId, "#trigger", { method: "event" });

  const stateEvent = await getHtml(tabId, "state_event", "#state");

  console.log("page:", stateEvent);

  assert.ok(stateEvent.includes('{"open":false,"fruit":""}'), `the list was not expected to open, #state is: ${stateEvent}`);

  console.log(`OK: confirmed limit of method "event", the list didn't open`);

  // ---- mousedown opens it
  await click(tabId, "#trigger", { method: "mouse" });

  const option = await waitForSelector(tabId, '#menu [data-value="banana"]', { visible: true });

  console.log("option:", option);

  assert.strictEqual(option.text, "Banana", "text of the option");

  const stateOpen = await getHtml(tabId, "state_open", "#state");

  assert.ok(stateOpen.includes('"open":true'), `the list was expected to be open, #state is: ${stateOpen}`);

  // ---- choose the option
  await click(tabId, '#menu [data-value="banana"]', { method: "mouse" });

  await waitForSelector(tabId, "#menu", { gone: true, visible: true });

  const form = await getFormValues(tabId, "#form");

  console.log("form:", form);

  assert.deepStrictEqual(form, { fruit: ["banana"] }, "FormData of the form after choosing the option");

  const stateChosen = await getHtml(tabId, "state_chosen", "#state");

  console.log("page:", stateChosen);

  assert.ok(stateChosen.includes('{"open":false,"fruit":"banana"}'), `the page didn't register the choice, #state is: ${stateChosen}`);

  const trigger = await waitForSelector(tabId, "#trigger");

  assert.strictEqual(trigger.text, "Banana", "the dropdown shows chosen option");

  // ---- open again and click outside: closes, the choice stays
  await click(tabId, "#trigger", { method: "mouse" });

  await waitForSelector(tabId, "#menu", { visible: true });

  await click(tabId, "h2", { method: "mouse" });

  await waitForSelector(tabId, "#menu", { gone: true, visible: true });

  const stateOutside = await getHtml(tabId, "state_outside", "#state");

  console.log("page:", stateOutside);

  assert.ok(stateOutside.includes('{"open":false,"fruit":"banana"}'), `the list was expected to close and keep the choice, #state is: ${stateOutside}`);

  console.log(`OK: method "mouse" works on this page`);
});

/**
 * node --env-file .env automation/example021_click_event.ts
 * DUMP_state_native=1 DUMP_state_event=1 node --env-file .env automation/example021_click_event.ts
 *
 * Example of clicking with click(), method "event" (click event with coordinates), on test page
 * server/public/automation/example021_click_event.html.
 * Challenge of the page: rating of 5 stars computed from the position of the click.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. clicks the rating with method "native": the event has no coordinates, the page ignores it
 *    (limit of "native")
 * 3. clicks with method "event": coordinates of the centre of the element give 3 stars
 * 4. every step is asserted with html of #state (what javascript of the page registered),
 *    fails (exit code 1) when something is different
 * 5. the tab is closed by runAutomation()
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

const targetUrl = `http://${connectHost}:${PORT}/automation/example021_click_event.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  await click(tabId, "#rating", { method: "native" });

  const stateNative = await getHtml(tabId, "state_native", "#state");

  console.log("page:", stateNative);

  assert.ok(
    stateNative.includes('{"stars":0,"ignored":1}'),
    `the page was expected to ignore click without coordinates, #state is: ${stateNative}`,
  );

  console.log(`OK: confirmed limit of method "native", click without coordinates was ignored`);

  const clicked = await click(tabId, "#rating", { method: "event" });

  console.log("rating:", clicked);

  assert.deepStrictEqual(clicked, { method: "event", tag: "div" }, "result of clicking #rating");

  const stateEvent = await getHtml(tabId, "state_event", "#state");

  console.log("page:", stateEvent);

  // the centre of the bar of 5 stars is the third star
  assert.ok(stateEvent.includes('{"stars":3,"ignored":1}'), `the page was expected to set 3 stars, #state is: ${stateEvent}`);

  console.log(`OK: method "event" works on this page`);
});

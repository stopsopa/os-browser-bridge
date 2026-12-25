/**
 * node --env-file .env automation/example020_click_native.ts
 * DUMP_state_button=1 node --env-file .env automation/example020_click_native.ts
 *
 * Example of clicking with click(), method "native" (element.click()), on test page
 * server/public/automation/example020_click_native.html.
 * Challenge of the page: one of the targets is an svg, which has no click() method.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. clicks a button twice and a link: the page counts the clicks, the browser follows the link
 * 3. svg can't be clicked with "native" (limit of the method), method "event" clicks it
 * 4. disabled button is refused, with every method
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

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example020_click_native.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // ---- button
  const clicked = await click(tabId, "#button", { method: "native" });

  console.log("button:", clicked);

  assert.deepStrictEqual(clicked, { method: "native", tag: "button" }, "result of clicking #button");

  await click(tabId, "#button", { method: "native" });

  const stateButton = await getHtml(tabId, "state_button", "#state");

  console.log("page:", stateButton);

  assert.ok(stateButton.includes('"button":2'), `the page was expected to count 2 clicks of the button, #state is: ${stateButton}`);

  // ---- link: the browser itself follows it, the page only shows the new hash of the address
  await click(tabId, "#link", { method: "native" });

  const stateLink = await getHtml(tabId, "state_link", "#state");

  console.log("page:", stateLink);

  assert.ok(stateLink.includes('"hash":"#clicked"'), `the browser was expected to follow the link, #state is: ${stateLink}`);

  // ---- svg has no click() method
  await assert.rejects(click(tabId, "#icon", { method: "native" }), /element <svg> has no click\(\) method/);

  const stateIconNative = await getHtml(tabId, "state_icon_native", "#state");

  assert.ok(stateIconNative.includes('"icon":0'), `the svg was not expected to be clicked, #state is: ${stateIconNative}`);

  console.log(`OK: confirmed limit of method "native", svg can't be clicked with it`);

  await click(tabId, "#icon", { method: "event" });

  const stateIcon = await getHtml(tabId, "state_icon_event", "#state");

  console.log("page:", stateIcon);

  assert.ok(stateIcon.includes('"icon":1'), `the page didn't register click of the svg, #state is: ${stateIcon}`);

  // ---- what a user can't do, we can't either
  await assert.rejects(click(tabId, "#disabled", { method: "native" }), /element <button> is disabled/);

  await assert.rejects(click(tabId, "#disabled"), /element <button> is disabled/);

  await assert.rejects(click(tabId, "#never_there"), /nothing matches selector/);

  const stateEnd = await getHtml(tabId, "state_end", "#state");

  assert.ok(stateEnd.includes('"disabled":0'), `disabled button was not expected to be clicked, #state is: ${stateEnd}`);

  console.log(`OK: method "native" works on the button and the link of this page`);
});

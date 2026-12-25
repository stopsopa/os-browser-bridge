/**
 * node --env-file .env automation/example019_check_setter.ts
 * DUMP_state_row_setter=1 DUMP_state_row_click=1 node --env-file .env automation/example019_check_setter.ts
 *
 * Example of ticking checkboxes with setChecked(), method "setter", on test page
 * server/public/automation/example019_check_setter.html. It shows where "setter" is the right
 * choice and where it is the wrong one, on two checkboxes of the page:
 *   #in_row   inside a clickable row, a click on it also opens the row
 *   #tracked  handled the way React does it, only a click is noticed
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. #in_row with "setter": ticked and registered, the row stays closed
 * 3. #in_row with "click": unticked and registered, but the row got opened (side effect of the click)
 * 4. #tracked with "setter": the form has the tick, the page doesn't register it (limit of "setter")
 * 5. #tracked with "click": registered
 * 6. every step is asserted with the form (getFormValues(), what the browser would submit) and html
 *    of #state (what javascript of the page registered), fails (exit code 1) when something is different
 * 7. the tab is closed by runAutomation()
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { setChecked } from "./lib/setChecked.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example019_check_setter.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // ---- checkbox in clickable row, no click event: only the checkbox changes
  const rowSetter = await setChecked(tabId, "#in_row", true, { method: "setter" });

  console.log("in_row:", rowSetter);

  const formRowSetter = await getFormValues(tabId, "#form");

  console.log("form:", formRowSetter);

  const stateRowSetter = await getHtml(tabId, "state_row_setter", "#state");

  console.log("page:", stateRowSetter);

  assert.deepStrictEqual(rowSetter, { method: "setter", checked: true, changed: true }, "result of ticking #in_row");

  assert.deepStrictEqual(formRowSetter, { in_row: ["yes"] }, "FormData of the form after ticking #in_row");

  assert.ok(
    stateRowSetter.includes('"selected":true,"rowOpened":0'),
    `the page was expected to register the tick and keep the row closed, #state is: ${stateRowSetter}`,
  );

  console.log(`OK: method "setter" ticked the checkbox without opening the row`);

  // ---- the same checkbox with a click: the row is clicked too
  await setChecked(tabId, "#in_row", false, { method: "click" });

  const formRowClick = await getFormValues(tabId, "#form");

  console.log("form:", formRowClick);

  const stateRowClick = await getHtml(tabId, "state_row_click", "#state");

  console.log("page:", stateRowClick);

  assert.deepStrictEqual(formRowClick, {}, "FormData of the form after unticking #in_row");

  assert.ok(
    stateRowClick.includes('"selected":false,"rowOpened":1'),
    `the page was expected to register the untick and open the row once, #state is: ${stateRowClick}`,
  );

  console.log(`OK: confirmed side effect of method "click", the row was opened`);

  // ---- checkbox noticed only on click: "setter" changes it behind the back of the page
  const trackedSetter = await setChecked(tabId, "#tracked", true, { method: "setter" });

  console.log("tracked:", trackedSetter);

  const formTrackedSetter = await getFormValues(tabId, "#form");

  console.log("form:", formTrackedSetter);

  const stateTrackedSetter = await getHtml(tabId, "state_tracked_setter", "#state");

  console.log("page:", stateTrackedSetter);

  // the checkbox and the form have it
  assert.strictEqual(trackedSetter.checked, true, "#tracked is ticked");

  assert.deepStrictEqual(formTrackedSetter, { tracked: ["yes"] }, "FormData of the form after method setter");

  // but the page didn't register it
  assert.ok(stateTrackedSetter.includes('"tracked":false'), `the page was expected to ignore the change, #state is: ${stateTrackedSetter}`);

  console.log(`OK: confirmed limit of method "setter", the form has the tick but the page didn't register it`);

  // ---- the same checkbox with a click
  await setChecked(tabId, "#tracked", false, { method: "setter" });

  await setChecked(tabId, "#tracked", true, { method: "click" });

  const formTrackedClick = await getFormValues(tabId, "#form");

  console.log("form:", formTrackedClick);

  const stateTrackedClick = await getHtml(tabId, "state_tracked_click", "#state");

  console.log("page:", stateTrackedClick);

  assert.deepStrictEqual(formTrackedClick, { tracked: ["yes"] }, "FormData of the form after method click");

  assert.ok(stateTrackedClick.includes('"tracked":true'), `the page didn't register the tick made with method "click", #state is: ${stateTrackedClick}`);

  console.log(`OK: method "click" works on the checkbox noticed only on click`);
});

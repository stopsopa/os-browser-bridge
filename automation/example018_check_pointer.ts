/**
 * node --env-file .env automation/example018_check_pointer.ts
 * DUMP_state_after_click=1 DUMP_state_after_pointer=1 node --env-file .env automation/example018_check_pointer.ts
 *
 * Example of ticking a checkbox and a radio with setChecked(), method "pointer", on test page
 * server/public/automation/example018_check_pointer.html.
 * Challenge of the page: it accepts a change only from an element which was pressed with a pointer
 * just before.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. ticks the checkbox with default method "click": the form has it, the page doesn't register it
 *    (limit of the default method)
 * 3. unticks it and ticks again with method "pointer": now the page has it too
 * 4. the same with a radio: "click" is not registered, "pointer" on another radio is
 * 5. every step is asserted with the form (getFormValues(), what the browser would submit) and html
 *    of #state (what javascript of the page registered), fails (exit code 1) when something is different
 * 6. the tab is closed by runAutomation()
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { setChecked } from "./lib/setChecked.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example018_check_pointer.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // ---- checkbox with default method
  const clicked = await setChecked(tabId, "#agree", true);

  console.log("agree:", clicked);

  const formClicked = await getFormValues(tabId, "#form");

  console.log("form:", formClicked);

  const stateClicked = await getHtml(tabId, "state_after_click", "#state");

  console.log("page:", stateClicked);

  // the checkbox and the form have it
  assert.strictEqual(clicked.checked, true, "#agree is ticked");

  assert.deepStrictEqual(formClicked, { agree: ["yes"] }, "FormData of the form after method click");

  // but the page didn't register it: the checkbox was never pressed
  assert.ok(stateClicked.includes('{"agree":false,"plan":""}'), `the page was expected to ignore the change, #state is: ${stateClicked}`);

  console.log(`OK: confirmed limit of method "click", the form has the tick but the page didn't register it`);

  // ---- checkbox with method pointer
  await setChecked(tabId, "#agree", false);

  const pressed = await setChecked(tabId, "#agree", true, { method: "pointer" });

  console.log("agree:", pressed);

  const formPressed = await getFormValues(tabId, "#form");

  console.log("form:", formPressed);

  const statePressed = await getHtml(tabId, "state_after_pointer", "#state");

  console.log("page:", statePressed);

  assert.deepStrictEqual(pressed, { method: "pointer", checked: true, changed: true }, "result of ticking #agree");

  assert.deepStrictEqual(formPressed, { agree: ["yes"] }, "FormData of the form after method pointer");

  assert.ok(statePressed.includes('"agree":true'), `the page didn't register the tick made with method "pointer", #state is: ${statePressed}`);

  // unticking with pointer is registered too
  await setChecked(tabId, "#agree", false, { method: "pointer" });

  const stateUnticked = await getHtml(tabId, "state_unticked", "#state");

  assert.ok(stateUnticked.includes('"agree":false'), `the page didn't register the untick, #state is: ${stateUnticked}`);

  // ---- radio: the same rule
  await setChecked(tabId, '[name="plan"][value="basic"]', true);

  const stateBasic = await getHtml(tabId, "state_basic", "#state");

  console.log("page:", stateBasic);

  assert.ok(stateBasic.includes('"plan":""'), `the page was expected to ignore radio chosen with method "click", #state is: ${stateBasic}`);

  await setChecked(tabId, '[name="plan"][value="pro"]', true, { method: "pointer" });

  const formPro = await getFormValues(tabId, "#form");

  console.log("form:", formPro);

  const statePro = await getHtml(tabId, "state_pro", "#state");

  console.log("page:", statePro);

  assert.deepStrictEqual(formPro, { plan: ["pro"] }, "FormData of the form after choosing pro");

  assert.ok(statePro.includes('{"agree":false,"plan":"pro"}'), `the page didn't register radio chosen with method "pointer", #state is: ${statePro}`);

  console.log(`OK: method "pointer" works on this page`);
});

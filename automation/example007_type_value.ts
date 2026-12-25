/**
 * node --env-file .env automation/example007_type_value.ts
 * DUMP_state_after_value=1 DUMP_state_after_setter=1 node --env-file .env automation/example007_type_value.ts
 *
 * Example of typing into a form field with typeText(), method "value", on test page
 * server/public/automation/example007_type_value.html.
 * Challenge of the page: it takes the value only on change event (fired when user leaves the field).
 * Method "value" sends only input event, so this example shows its limit: the text is in the field
 * and in the form, but the page never registers it. Then it shows the method which works here.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. types the text with method "value"
 * 3. reads the form the way the browser would submit it (getFormValues(), FormData of the form)
 *    and html of #state, where the page prints what its own javascript registered:
 *    the form has the text, the page doesn't
 * 4. types again with method "setter" (sends also change event): now the page has it too
 * 5. every step is asserted, fails (exit code 1) when any of it ends differently
 * 6. does the same with the textarea of the page (#area), text with new lines
 * 7. the tab is closed by runAutomation()
 *
 * All methods on all typing pages at once: example012_type_matrix.ts
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { typeText } from "./lib/typeText.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example007_type_value.html`;

const text = "hello world";

// text for the textarea of the page
const areaText = "first line\nsecond line";

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  const typed = await typeText(tabId, "#field", text, { method: "value" });

  console.log(`typed >${text}< with method "value", field has now: >${typed.value}<`);

  // what the browser would submit
  const form = await getFormValues(tabId, "#form");

  console.log("form:", form);

  // what javascript of the page registered, the page prints it to #state
  const state = await getHtml(tabId, "state_after_value", "#state");

  console.log("page:", state);

  // 1. the field itself has the text
  assert.strictEqual(typed.value, text, "value of the field after typing");

  // 2. the form (what the browser would submit) has it too
  assert.deepStrictEqual(form, { field: [text], area: [""] }, "FormData of the form");

  // 3. but the page didn't register it: no change event was sent
  assert.ok(state.includes('"state":""'), `the page was expected to have empty state, #state is: ${state}`);

  console.log(`OK: confirmed limit of method "value", the form has the text but the page didn't register it`);

  await typeText(tabId, "#field", text, { method: "setter" });

  const stateAfterSetter = await getHtml(tabId, "state_after_setter", "#state");

  console.log("page:", stateAfterSetter);

  assert.ok(
    stateAfterSetter.includes(`"state":"${text}"`),
    `the page didn't register the text typed with method "setter", #state is: ${stateAfterSetter}`,
  );

  console.log(`OK: method "setter" works on the input of this page`);

  // the same with the textarea of the page, text with new lines
  const typedArea = await typeText(tabId, "#area", areaText, { method: "value" });

  console.log(`typed ${JSON.stringify(areaText)} with method "value", textarea has now: ${JSON.stringify(typedArea.value)}`);

  const formArea = await getFormValues(tabId, "#form");

  console.log("form:", formArea);

  const stateArea = await getHtml(tabId, "state_area_after_value", "#state");

  console.log("page:", stateArea);

  // the textarea and the form have the text
  assert.strictEqual(typedArea.value, areaText, "value of the textarea after typing");

  assert.deepStrictEqual(formArea.area, [areaText], "textarea in FormData of the form");

  // but the page didn't register it: no change event was sent
  assert.ok(stateArea.includes('"area":""'), `the page was expected to have empty area, #state is: ${stateArea}`);

  console.log(`OK: confirmed limit of method "value" on the textarea`);

  await typeText(tabId, "#area", areaText, { method: "setter" });

  const stateAreaAfterSetter = await getHtml(tabId, "state_area_after_setter", "#state");

  console.log("page:", stateAreaAfterSetter);

  // new line is \n in the json printed by the page
  assert.ok(
    stateAreaAfterSetter.includes(`"area":${JSON.stringify(areaText)}`),
    `the page didn't register the text of the textarea typed with method "setter", #state is: ${stateAreaAfterSetter}`,
  );

  console.log(`OK: method "setter" works on this page`);
});

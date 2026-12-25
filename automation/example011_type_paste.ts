/**
 * node --env-file .env automation/example011_type_paste.ts
 * DUMP_state=1 node --env-file .env automation/example011_type_paste.ts
 *
 * Example of typing into a form field with typeText(), method "paste", on test page
 * server/public/automation/example011_type_paste.html.
 * Challenge of the page: one time code split to 6 boxes of one digit: the whole code gets in only through paste event,
 * which the page handles itself and spreads the digits to the boxes.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. types the text to the input with method "paste"
 * 3. reads the form the way the browser would submit it (getFormValues(), FormData of the form)
 * 4. reads html of #state, where the page prints what its own javascript registered
 * 5. asserts that the field, the form and the page have the typed text, fails (exit code 1) when not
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

const targetUrl = `http://${connectHost}:${PORT}/automation/example011_type_paste.html`;

const text = "123456";

// text for the textarea and what the page is expected to make of it
const areaText = "  alpha  \n\n  beta ";

const areaExpected = "alpha\nbeta";

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  const typed = await typeText(tabId, "#digit1", text, { method: "paste" });

  console.log(`typed >${text}< with method "paste", field has now: >${typed.value}<`);

  // what the browser would submit
  const form = await getFormValues(tabId, "#form");

  console.log("form:", form);

  // what javascript of the page registered, the page prints it to #state
  const state = await getHtml(tabId, "state", "#state");

  console.log("page:", state);

    // all boxes share the name, so the form has a list of 6 values
  const inForm = (form.digit || []).join("");

  // 1. the field itself
  assert.strictEqual(typed.value, "1", "value of the field after typing");

  // 2. the form: what the browser would submit
  assert.strictEqual(inForm, "123456", "value in FormData of the form");

  // 3. the page: what its javascript registered
  assert.ok(state.includes('"state":"123456"'), `the page didn't register the text, #state is: ${state}`);

  console.log(`OK: method "paste" works on the input of this page`);

  // the same with the textarea of the page, text with new lines: cleaned by the paste handler of the page
  const typedArea = await typeText(tabId, "#area", areaText, { method: "paste" });

  console.log(`typed ${JSON.stringify(areaText)} with method "paste", textarea has now: ${JSON.stringify(typedArea.value)}`);

  const formArea = await getFormValues(tabId, "#form");

  console.log("form:", formArea);

  const stateArea = await getHtml(tabId, "state_area", "#state");

  console.log("page:", stateArea);

  // 1. the textarea itself
  assert.strictEqual(typedArea.value, areaExpected, "value of the textarea after typing");

  // 2. the form: what the browser would submit
  assert.deepStrictEqual(formArea.area, [areaExpected], "textarea in FormData of the form");

  // 3. the page: what its javascript registered (new line is \n in the json printed by the page)
  assert.ok(
    stateArea.includes(`"area":${JSON.stringify(areaExpected)}`),
    `the page didn't register the text of the textarea, #state is: ${stateArea}`,
  );

  console.log(`OK: method "paste" works on this page`);
});

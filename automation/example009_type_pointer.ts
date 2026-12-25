/**
 * node --env-file .env automation/example009_type_pointer.ts
 * DUMP_state=1 node --env-file .env automation/example009_type_pointer.ts
 *
 * Example of typing into a form field with typeText(), method "pointer", on test page
 * server/public/automation/example009_type_pointer.html.
 * Challenge of the page: "click to edit" field: the page saves the value on change only when the field was pressed with
 * a pointer before, so only a method sending pointer events gets the value saved.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. types the text with method "pointer"
 * 3. reads the form the way the browser would submit it (getFormValues(), FormData of the form)
 * 4. reads html of #state, where the page prints what its own javascript registered
 * 5. asserts that the field, the form and the page have the typed text, fails (exit code 1) when not
 * 6. the tab is closed by runAutomation()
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

const targetUrl = `http://${connectHost}:${PORT}/automation/example009_type_pointer.html`;

const text = "John Smith";

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  const typed = await typeText(tabId, "#field", text, { method: "pointer" });

  console.log(`typed >${text}< with method "pointer", field has now: >${typed.value}<`);

  // what the browser would submit
  const form = await getFormValues(tabId, "#form");

  console.log("form:", form);

  // what javascript of the page registered, the page prints it to #state
  const state = await getHtml(tabId, "state", "#state");

  console.log("page:", state);

  const inForm = (form.field || []).join("");

  // 1. the field itself
  assert.strictEqual(typed.value, "John Smith", "value of the field after typing");

  // 2. the form: what the browser would submit
  assert.strictEqual(inForm, "John Smith", "value in FormData of the form");

  // 3. the page: what its javascript registered
  assert.ok(state.includes('"state":"John Smith"'), `the page didn't register the text, #state is: ${state}`);

  console.log(`OK: method "pointer" works on this page`);
});

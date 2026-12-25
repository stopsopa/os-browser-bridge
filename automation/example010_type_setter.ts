/**
 * node --env-file .env automation/example010_type_setter.ts
 * DUMP_state=1 node --env-file .env automation/example010_type_setter.ts
 *
 * Example of typing into a form field with typeText(), method "setter", on test page
 * server/public/automation/example010_type_setter.html.
 * Challenge of the page: controlled input with value tracking the way React does it: plain element.value = ... is invisible
 * to the page, only the native setter of the prototype makes the following input event count.
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. types the text with method "setter"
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

const targetUrl = `http://${connectHost}:${PORT}/automation/example010_type_setter.html`;

const text = "react value";

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  const typed = await typeText(tabId, "#field", text, { method: "setter" });

  console.log(`typed >${text}< with method "setter", field has now: >${typed.value}<`);

  // what the browser would submit
  const form = await getFormValues(tabId, "#form");

  console.log("form:", form);

  // what javascript of the page registered, the page prints it to #state
  const state = await getHtml(tabId, "state", "#state");

  console.log("page:", state);

  const inForm = (form.field || []).join("");

  // 1. the field itself
  assert.strictEqual(typed.value, "react value", "value of the field after typing");

  // 2. the form: what the browser would submit
  assert.strictEqual(inForm, "react value", "value in FormData of the form");

  // 3. the page: what its javascript registered
  assert.ok(state.includes('"state":"react value"'), `the page didn't register the text, #state is: ${state}`);

  console.log(`OK: method "setter" works on this page`);
});

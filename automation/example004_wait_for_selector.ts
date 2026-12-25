/**
 * node --env-file .env automation/example004_wait_for_selector.ts
 *
 * Example of waiting for elements with waitForSelector() on test page
 * server/public/automation/example004_wait_for_selector.html, where elements show up few seconds after load:
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. waits for element which doesn't exist yet (#done, added 3s after load)
 * 3. element which is in the DOM from the beginning but hidden (#hidden_first):
 *    found immediately in default mode, with visible: true waits until it is shown
 * 4. waits for selector which never appears, to show the timeout error
 * 5. the tab is closed by runAutomation()
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example004_wait_for_selector.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(120, async function ({ ownTab }) {
  const start = Date.now();

  const log = (message: string, data?: unknown) => {
    const seconds = ((Date.now() - start) / 1000).toFixed(1);

    console.log(`[${seconds}s] ${message}`, data ?? "");
  };

  // openTab() returns when document.readyState is "complete", late content is not there yet
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  log("page loaded");

  // in the DOM from the beginning, hidden: default mode cares only about existence
  const hidden = await waitForSelector(tabId, "#hidden_first");

  log("#hidden_first exists (visible: false in the result):", hidden);

  assert.strictEqual(hidden.count, 1, "one element matches #hidden_first");

  assert.strictEqual(hidden.visible, false, "#hidden_first is in the DOM but not visible yet");

  // doesn't exist yet, added by the page 3s after load
  const done = await waitForSelector(tabId, "#done", { timeoutMs: 20_000 });

  log("#done appeared:", done);

  assert.strictEqual(done.tag, "div", "tag of #done");

  assert.strictEqual(done.text, "I was added 3 seconds after load", "text of #done");

  assert.ok(Date.now() - start >= 2500, "#done is added 3s after load, waitForSelector() can't return before that");

  // exists all the time, shown by the page as its last step
  const shown = await waitForSelector(tabId, "#hidden_first", { visible: true, timeoutMs: 20_000 });

  log("#hidden_first is visible:", shown);

  assert.strictEqual(shown.visible, true, "#hidden_first is visible now");

  assert.strictEqual(shown.text, "I was hidden at the beginning", "text of #hidden_first");

  // never appears: waitForSelector() throws after timeoutMs
  try {
    await waitForSelector(tabId, "#never_there", { timeoutMs: 3000 });
  } catch (e: any) {
    log(`expected timeout: ${e.message}`);
  }

  await assert.rejects(
    waitForSelector(tabId, "#never_there", { timeoutMs: 1000 }),
    /waitForSelector timed out after 1000ms .* selector >#never_there< not in the DOM/,
  );

  // invalid selector is reported immediately, without waiting for the timeout
  await assert.rejects(waitForSelector(tabId, "##not_a_selector", { timeoutMs: 20_000 }), /invalid selector/);

  log("OK: waiting for elements to exist and to be visible works");
});

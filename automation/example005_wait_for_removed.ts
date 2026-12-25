/**
 * node --env-file .env automation/example005_wait_for_removed.ts
 *
 * Example of waiting until an element is removed from the DOM with waitForSelector(..., { gone: true })
 * on test page server/public/automation/example005_wait_for_removed.html, where #spinner is removed
 * 3s after load:
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. makes sure #spinner is there (gone: true alone doesn't check if the element ever existed)
 * 3. waits until #spinner is no longer in the DOM
 * 4. the tab is closed by runAutomation()
 *
 * For element which is only hidden but stays in the DOM see example006_wait_for_hidden.ts
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example005_wait_for_removed.html`;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(120, async function ({ ownTab }) {
  const start = Date.now();

  const log = (message: string, data?: unknown) => {
    const seconds = ((Date.now() - start) / 1000).toFixed(1);

    console.log(`[${seconds}s] ${message}`, data ?? "");
  };

  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  log("page loaded");

  const spinner = await waitForSelector(tabId, "#spinner");

  log("#spinner is in the DOM:", spinner);

  assert.strictEqual(spinner.count, 1, "one element matches #spinner");

  assert.strictEqual(spinner.text, "loading...", "text of #spinner");

  // returns when no element matches the selector, count in the result is 0
  const gone = await waitForSelector(tabId, "#spinner", { gone: true, timeoutMs: 20_000 });

  log("#spinner was removed from the DOM:", gone);

  assert.deepStrictEqual(gone, { selector: "#spinner", count: 0 }, "no element matches #spinner anymore");

  assert.ok(Date.now() - start >= 2500, "#spinner is removed 3s after load, waitForSelector() can't return before that");

  // the page adds #content in the same step
  const content = await waitForSelector(tabId, "#content");

  log("#content is there instead:", content);

  assert.strictEqual(content.text, "spinner was removed from the DOM 3 seconds after load", "text of #content");

  // element which is not there: gone returns immediately
  const never = await waitForSelector(tabId, "#never_there", { gone: true, timeoutMs: 20_000 });

  assert.deepStrictEqual(never, { selector: "#never_there", count: 0 }, "gone for element which never existed");

  log("OK: waiting for element to be removed from the DOM works");
});

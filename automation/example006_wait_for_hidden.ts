/**
 * node --env-file .env automation/example006_wait_for_hidden.ts
 *
 * Example of waiting until an element is no longer visible with
 * waitForSelector(..., { gone: true, visible: true }) on test page
 * server/public/automation/example006_wait_for_hidden.html, where #overlay is hidden with
 * display: none 3s after load but stays in the DOM:
 * 1. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. makes sure #overlay is visible (gone: true alone doesn't check if the element ever was visible)
 * 3. waits until #overlay is no longer visible
 * 4. shows that gone: true without visible: true times out here, because the element is still in the DOM
 * 5. the tab is closed by runAutomation()
 *
 * For element which is removed from the DOM see example005_wait_for_removed.ts
 */

import assert from "node:assert";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example006_wait_for_hidden.html`;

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

  const overlay = await waitForSelector(tabId, "#overlay", { visible: true });

  log("#overlay is visible:", overlay);

  assert.strictEqual(overlay.visible, true, "#overlay is visible at the beginning");

  assert.strictEqual(overlay.text, "please wait...", "text of #overlay");

  // returns when no matching element is visible, count in the result is 1: the hidden one is still in the DOM
  const hidden = await waitForSelector(tabId, "#overlay", { gone: true, visible: true, timeoutMs: 20_000 });

  log("#overlay is no longer visible:", hidden);

  // count 1: hidden element is still in the DOM
  assert.deepStrictEqual(hidden, { selector: "#overlay", count: 1 }, "#overlay is hidden but still in the DOM");

  assert.ok(Date.now() - start >= 2500, "#overlay is hidden 3s after load, waitForSelector() can't return before that");

  const stillThere = await waitForSelector(tabId, "#overlay");

  assert.strictEqual(stillThere.visible, false, "#overlay exists and is not visible");

  // without visible: true it waits for removal from the DOM, which never happens on this page
  try {
    await waitForSelector(tabId, "#overlay", { gone: true, timeoutMs: 3000 });
  } catch (e: any) {
    log(`expected timeout: ${e.message}`);
  }

  await assert.rejects(
    waitForSelector(tabId, "#overlay", { gone: true, timeoutMs: 1000 }),
    /waitForSelector timed out after 1000ms .* selector >#overlay< still in the DOM/,
  );

  log("OK: waiting for element to be hidden works");
});

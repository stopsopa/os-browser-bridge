/**
 * node --env-file .env automation/example001_selector.ts
 */

import assert from "node:assert";

import { getTrimmedThrow, getValidatedThrow } from "envprocessor";

import { createWaitForFn, createWaitForSelector } from "./lib/waitFor.ts";

import { closeTab } from "./lib/closeTab.ts";
import { execute } from "./lib/execute.ts";
import { tabReady } from "./lib/tabReady.ts";
import { findTabs } from "./lib/findTab.ts";
import { openTab } from "./lib/openTab.ts";
import { openUrl } from "./lib/openUrl.ts";
import { getConfig } from "./lib/getConfig.ts";
import { runAutomation } from "./lib/runAutomation.ts";
// under different name: waitForSelector is taken below by the older createWaitForSelector()
import { waitForSelector as waitForElement } from "./lib/waitForSelector.ts";

import { delay } from "./lib/delay.ts";

const { landingPage, bridgeOrigin } = getConfig();

const toReadyTimeout = 20_000;

const waitForSelector = createWaitForSelector({
  intervalMs: 1000,
  timeoutMs: 10_000,
});

const waitFor = createWaitForFn({ intervalMs: 1000, timeoutMs: 10_000 });

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  const targetUrl = "http://0.0.0.0:4364/automation/simple.html";

  // reuse landing tab when it is already open, otherwise open new one and own it (it will be closed at the end)
  const existing = await findTabs(landingPage);

  let tabId: string;

  if (existing.length > 0) {
    tabId = existing[0];
  } else {
    tabId = await openTab(landingPage, { timeoutMs: toReadyTimeout });

    ownTab(tabId);
  }

  // get tab id when running in new incognito
  // const incognitoTab = execute(... );
  await execute(tabId, () => {
    const canvas = document.querySelector("canvas");
    canvas.style.borderWidth = "10px";
    canvas.style.borderStyle = "solid";

    //   document.body.style.borderWidth = "10px";
    //   document.body.style.borderStyle = "solid";

    //   const c = document.body.style.borderColor;

    //   const cc = (document.body.style.borderColor =
    //     c === "red" ? "green" : "red");

    console.log("color: ", canvas);
  });

  // read it back from the page: code above really ran in the landing tab
  const border = await execute(tabId, () => {
    const style = getComputedStyle(document.querySelector("canvas"));

    return `${style.borderTopWidth} ${style.borderTopStyle}`;
  });

  assert.strictEqual(border, "10px solid", "border of the canvas on the landing page");

  // navigate the same tab to targetUrl (tab id stays the same)
  // for new incognito tab use { incognito: true } and pass result to ownTab() so it gets closed
  const sameTabId = await openUrl(tabId, targetUrl, { timeoutMs: toReadyTimeout });

  assert.strictEqual(sameTabId, tabId, "navigation in the same tab keeps its id");

  const pathname = await execute(tabId, () => location.pathname);

  assert.strictEqual(pathname, "/automation/simple.html", "the tab shows the target page");

  const heading = await waitForElement(tabId, "#simple");

  assert.strictEqual(heading.text, "test", "text of #simple on the target page");

  console.log("OK: code ran in the landing tab and the tab was navigated to the target page");

  // // const incognitoTab = newTabInfo.tabId;
  // incognitoTab = newTabInfo.tab.tab;

  // await tabReady(incognitoTab, toReadyTimeout);

  // await delay(2000);
});

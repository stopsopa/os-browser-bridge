/**
 * node --env-file .env automation/example002_private.ts
 *
 * Example of working in private (incognito) tab:
 * 1. finds landing tab or opens it (regular tab, needed as a bridge to ask extension for private tab)
 * 2. opens target page in new private tab and runs code in it
 * 3. private tab (and landing tab if opened here) is closed by runAutomation()
 *
 * Needs "Allow in Incognito" enabled in chrome://extensions -> OS Browser Bridge -> Details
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
await runAutomation(null, async function ({ ownTab }) {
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

  // open targetUrl in new private (incognito) tab created through the landing tab,
  // registered with ownTab() so it gets closed at the end.
  // Needs "Allow in Incognito" enabled for the extension, otherwise openUrl() throws
  const incognitoTab = await openUrl(tabId, targetUrl, {
    incognito: true,
    timeoutMs: toReadyTimeout,
    // registers the tab the moment it exists, so it is closed also when openUrl() fails while waiting for load
    onTab: ownTab,
  });

  // proof that code runs in the private tab
  const title = await execute(incognitoTab, () => document.title);

  console.log(`private tab ${incognitoTab} title: ${title}`);

  assert.notStrictEqual(incognitoTab, tabId, "private tab is a new tab, not the landing one");

  assert.strictEqual(title, "Document", "title of the page in the private tab");

  const pathname = await execute(incognitoTab, () => location.pathname);

  assert.strictEqual(pathname, "/automation/simple.html", "the private tab shows the target page");

  const heading = await waitForElement(incognitoTab, "#simple");

  assert.strictEqual(heading.text, "test", "text of #simple in the private tab");

  // the landing tab was not navigated anywhere
  const landingUrl = await execute(tabId, () => location.href);

  assert.ok(String(landingUrl).startsWith(landingPage), `landing tab should still show ${landingPage}, it shows ${landingUrl}`);

  console.log("OK: target page was opened in new private tab and code ran in it");

  // // const incognitoTab = newTabInfo.tabId;
  // incognitoTab = newTabInfo.tab.tab;

  // await tabReady(incognitoTab, toReadyTimeout);

  // await delay(2000);
});

/**
 * node --env-file .env automation/example001_selector.ts
 */

import { getTrimmedThrow, getValidatedThrow } from "envprocessor";

import { createWaitForFn, createWaitForSelector } from "./lib/waitFor.ts";

import { closeTab } from "./lib/closeTab.ts";
import { execute } from "./lib/execute.ts";
import { tabReady } from "./lib/tabReady.ts";
import { findTabs } from "./lib/findTab.ts";
import { openTab } from "./lib/openTab.ts";
import { openUrl } from "./lib/openUrl.ts";
import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";

import { delay } from "./lib/delay.ts";

const landingPageProtocol = getTrimmedThrow("BRIDGE_TAB_PROTOCOL");
const landingPageHost = getTrimmedThrow("BRIDGE_TAB_HOST");
const landingPagePathname = getTrimmedThrow("BRIDGE_TAB_PATHNAME");

const landingPage = `${landingPageProtocol}//${landingPageHost}${landingPagePathname}`;

const bridgeOrigin = getBridgeServerUrl();

const toReadyTimeout = 20_000;

const waitForSelector = createWaitForSelector({
  intervalMs: 1000,
  timeoutMs: 10_000,
});

const waitFor = createWaitForFn({ intervalMs: 1000, timeoutMs: 10_000 });

// ids of all tabs created by this script (landing tab opened by openTab() and tabs created from it),
// every one of them is closed in closeOwnedTabs() no matter how the script ends.
// Tab found already open in the browser is not registered here, so it is left alone.
const ownedTabs: string[] = [];

async function shutdown() {
  try {
    await closeOwnedTabs();
  } catch (e) {
    // ignore
  }
  process.exit(0);
}

process.on("SIGINT", () => {
  console.log("\nReceived SIGINT (Ctrl+C), closing owned tabs...");
  shutdown();
});

process.on("SIGTERM", () => {
  console.log("\nReceived SIGTERM, closing owned tabs...");
  shutdown();
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
  shutdown();
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
  shutdown();
});

async function closeOwnedTabs() {
  // newest first, each in its own try so one failure doesn't leave the others open
  while (ownedTabs.length > 0) {
    const tmp = ownedTabs.pop() as string;

    try {
      // close the tab directly via server endpoint (no browser-context round-trip needed)
      await closeTab(tmp);
    } catch (e) {}
  }
}

try {
  async function logic() {
    const targetUrl = "http://0.0.0.0:4364/automation/simple.html";

    // reuse landing tab when it is already open, otherwise open new one and own it (it will be closed at the end)
    const existing = await findTabs(landingPage);

    let tabId: string;

    if (existing.length > 0) {
      tabId = existing[0];
    } else {
      tabId = await openTab(landingPage, { timeoutMs: toReadyTimeout });

      ownedTabs.push(tabId);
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

      //   console.log("color: ", cc);
    });

    // navigate the same tab to targetUrl (tab id stays the same)
    // for new incognito tab use { incognito: true } and push result to ownedTabs so it gets closed
    await openUrl(tabId, targetUrl, { timeoutMs: toReadyTimeout });


    // // const incognitoTab = newTabInfo.tabId;
    // incognitoTab = newTabInfo.tab.tab;

    // await tabReady(incognitoTab, toReadyTimeout);

    // await delay(2000);
  }

  try {
    await logic();
  } catch (e: any) {
    console.log(`catch block: ${e}`, "stack", e?.stack);
  } finally {
    // console.log(`finally block, wait for ${mainLoopDelay}ms`);
    await closeOwnedTabs();
    //   await delay(mainLoopDelay); // see more in automation/mot/mot.ts
  }
} catch (err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  console.error("Request failed:", message);
  throw err;
}

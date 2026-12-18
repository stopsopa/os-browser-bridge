/**
 * node --env-file .env automation/example001_selector.ts
 */

import { getTrimmedThrow, getValidatedThrow } from "envprocessor";

import { createWaitForFn, createWaitForSelector } from "./lib/waitFor.ts";

import { closeTab } from "./lib/closeTab.ts";
import { execute } from "./lib/execute.ts";
import { tabReady } from "./lib/tabReady.ts";
import { findTab } from "./lib/findTab.ts";
import { openUrl } from "./lib/openUrl.ts";
import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";

import { delay } from "./lib/delay.ts";

const landingPageProtocol = getTrimmedThrow("BRIDGE_TAB_PROTOCOL");
const landingPageHost = getTrimmedThrow("BRIDGE_TAB_HOST");
const landingPagePathname = getTrimmedThrow("BRIDGE_TAB_PATHNAME");

const landingPage = `${landingPageProtocol}//${landingPageHost}${landingPagePathname}`;

const tabId = await findTab(landingPage);

const bridgeOrigin = getBridgeServerUrl();

const toReadyTimeout = 20_000;

const waitForSelector = createWaitForSelector({
  intervalMs: 1000,
  timeoutMs: 10_000,
});

const waitFor = createWaitForFn({ intervalMs: 1000, timeoutMs: 10_000 });

let incognitoTab: string | null = null;

async function shutdown() {
  try {
    await closeIncognitoTab();
  } catch (e) {
    // ignore
  }
  process.exit(0);
}

process.on("SIGINT", () => {
  console.log("\nReceived SIGINT (Ctrl+C), closing incognito tab...");
  shutdown();
});

process.on("SIGTERM", () => {
  console.log("\nReceived SIGTERM, closing incognito tab...");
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

async function closeIncognitoTab() {
  try {
    if (incognitoTab) {
      const tmp = incognitoTab;

      incognitoTab = null;

      // close the tab directly via server endpoint (no browser-context round-trip needed)
      await closeTab(tmp);
    }
  } catch (e) {}
}

try {
  async function logic() {
    const targetUrl = "http://0.0.0.0:4364/automation/simple.html";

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
    // for new incognito tab use { incognito: true } and assign result to incognitoTab so it gets closed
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
    await closeIncognitoTab();
    //   await delay(mainLoopDelay); // see more in automation/mot/mot.ts
  }
} catch (err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  console.error("Request failed:", message);
  throw err;
}

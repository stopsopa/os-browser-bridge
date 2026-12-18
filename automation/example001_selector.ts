/**
 * node --env-file .env automation/example001_selector.ts
 */

import { getTrimmedThrow, getValidatedThrow } from "envprocessor";

import { createWaitForFn, createWaitForSelector } from "./lib/waitFor.ts";

import { closeTab } from "./lib/closeTab.ts";
import { execute } from "./lib/execute.ts";
import { tabReady } from "./lib/tabReady.ts";
import { findTab } from "./lib/findTab.ts";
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
    // navigation is deferred with setTimeout so execute() gets its response before the page unloads
    await execute(
      tabId,
      (url: string) => {
        setTimeout(() => {
          location.href = url;
        }, 100);
      },
      targetUrl,
    );

    // give browser time to leave the old page, otherwise tabReady() may report the old page as ready
    await delay(1000);

    const ready = await tabReady(tabId, toReadyTimeout);

    console.log("navigated to:", ready.url);

    // // example: create new private tab and get its tab id
    // const newTabInfo: any = await execute(
    //   tabId,
    //   (url: string) => {
    //     return new Promise((resolve) => {
    //       const handler = (e: any) => {
    //         document.removeEventListener(
    //           "os_browser_bridge_create_new_private_tab",
    //           handler,
    //         );
    //         console.log("resolved...");
    //         resolve(e.detail);
    //       };
    //       document.addEventListener(
    //         "os_browser_bridge_create_new_private_tab",
    //         handler,
    //       );
    //       document.documentElement.dispatchEvent(
    //         new CustomEvent("os_browser_bridge", {
    //           detail: {
    //             event: "create_new_private_tab",
    //             payload: { url },
    //           },
    //         }),
    //       );
    //     });
    //   },
    //   targetUrl,
    // );

    // // Extension replies with { error } instead of { tab } when it can't create or access the tab.
    // // Usual reason: "Allow in Incognito" is off, then chrome.windows.create() returns null.
    // if (!newTabInfo?.tab?.tab) {
    //   throw new Error(
    //     `Can't access new private tab, check "Allow in Incognito" in chrome://extensions -> OS Browser Bridge -> Details. Extension error: ${newTabInfo?.error ?? "none"}`,
    //   );
    // }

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

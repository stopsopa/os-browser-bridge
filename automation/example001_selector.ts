

import { getTrimmedThrow, getValidatedThrow } from "envprocessor";

import { createWaitForFn, createWaitForSelector } from "./lib/waitFor.ts";

import { closeTab } from "./lib/closeTab.ts";


import { delay } from "./lib/delay.ts";

const waitForSelector = createWaitForSelector({
  intervalMs: 1000,
  timeoutMs: 10_000,
});

const waitFor = createWaitForFn({ intervalMs: 1000, timeoutMs: 10_000 });

const ID  = getValidatedThrow('ID', /^[a-z_\d]+$/i);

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

    function logic() {
        const targetUrl = "https://dva-bookings.nidirect.gov.uk/";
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
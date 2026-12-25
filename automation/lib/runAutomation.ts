import { closeTab } from "./closeTab.ts";

/**
 * Wrapper for the whole body of an automation script: runs given logic and guarantees cleanup
 * (closing of tabs created by the script) no matter how the script ends.
 *
 * Created to remove boilerplate repeated in every script: signal handlers, handlers of uncaught errors,
 * try / catch / finally around the logic and the list of tabs to close.
 *
 * 1. registers handlers for SIGINT, SIGTERM, uncaughtException and unhandledRejection,
 *    each of them closes owned tabs and exits
 * 2. runs logic(ctx), tabs registered with ctx.ownTab(tabId) are the "owned tabs"
 * 3. error thrown from logic is logged (not rethrown) and process.exitCode is set to 1
 * 4. always closes owned tabs: newest first, failure of closing one tab doesn't stop closing the others
 * 5. removes handlers from step 1, so the process ends on its own
 *
 * Tab which was not registered with ctx.ownTab() (e.g. found already open in the browser) is left alone.
 *
 * Exit codes: 0 success, 1 error in logic or uncaught error, 130 SIGINT, 143 SIGTERM.
 *
 * Usage:
 *   await runAutomation(async ({ ownTab }) => {
 *     const tabId = await openTab(landingPage);
 *
 *     ownTab(tabId); // will be closed at the end, also on error and Ctrl+C
 *
 *     // returns given id, so it can be used inline
 *     const other = ownTab(await openUrl(tabId, url, { incognito: true }));
 *   });
 */
export interface AutomationContext {
  ownTab: (tabId: string) => string;
}

export async function runAutomation(logic: (ctx: AutomationContext) => Promise<void>): Promise<void> {
  // ids of all tabs created by the script, every one of them is closed in closeOwnedTabs()
  // no matter how the script ends.
  const ownedTabs: string[] = [];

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

  async function shutdown(code: number) {
    try {
      await closeOwnedTabs();
    } catch (e) {
      // ignore
    }
    process.exit(code);
  }

  const onSigint = () => {
    console.log("\nReceived SIGINT (Ctrl+C), closing owned tabs...");
    shutdown(130);
  };

  const onSigterm = () => {
    console.log("\nReceived SIGTERM, closing owned tabs...");
    shutdown(143);
  };

  const onUncaughtException = (err: unknown) => {
    console.error("Uncaught exception:", err);
    shutdown(1);
  };

  const onUnhandledRejection = (reason: unknown) => {
    console.error("Unhandled rejection:", reason);
    shutdown(1);
  };

  process.on("SIGINT", onSigint);
  process.on("SIGTERM", onSigterm);
  process.on("uncaughtException", onUncaughtException);
  process.on("unhandledRejection", onUnhandledRejection);

  const ctx: AutomationContext = {
    ownTab(tabId: string) {
      ownedTabs.push(tabId);

      return tabId;
    },
  };

  try {
    await logic(ctx);
  } catch (e: any) {
    console.log(`catch block: ${e}`, "stack", e?.stack);

    process.exitCode = 1;
  } finally {
    // console.log(`finally block, wait for ${mainLoopDelay}ms`);
    await closeOwnedTabs();
    //   await delay(mainLoopDelay); // see more in automation/mot/mot.ts

    process.off("SIGINT", onSigint);
    process.off("SIGTERM", onSigterm);
    process.off("uncaughtException", onUncaughtException);
    process.off("unhandledRejection", onUnhandledRejection);
  }
}

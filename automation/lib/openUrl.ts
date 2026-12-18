import { delay } from "./delay.ts";
import { execute } from "./execute.ts";
import { tabReady } from "./tabReady.ts";

/**
 * Opens url either in the given tab itself or in a new incognito tab created through that tab,
 * and waits until the page is loaded. One entry point for both ways automation scripts load pages.
 *
 * 1. incognito: false (default) - navigates tabId to url, returns the same tabId (tab id survives navigation)
 * 2. incognito: true - asks extension (via os_browser_bridge event dispatched in tabId) to create
 *    new private window with url, returns id of that new tab. Caller is responsible for closing it (closeTab).
 * 3. in both cases waits with tabReady() until the page is loaded
 *
 * Usage:
 *   const sameTabId = await openUrl(tabId, "http://0.0.0.0:4364/automation/simple.html");
 *   const privateTabId = await openUrl(tabId, "https://example.com/", { incognito: true, timeoutMs: 20_000 });
 *
 * Throws when incognito tab can't be created (usually "Allow in Incognito" is off for the extension)
 * or when the page doesn't become ready within timeoutMs.
 */
export interface OpenUrlOptions {
  incognito?: boolean;
  timeoutMs?: number;
}

/**
 * @param tabId 
 * @param url 
 * @param param2 
 * @returns tabId | newTabId for incognito mode
 */
export async function openUrl(
  tabId: string,
  url: string,
  { incognito = false, timeoutMs = 20_000 }: OpenUrlOptions = {},
): Promise<string> {
  if (incognito) {
    const newTabId = await createPrivateTab(tabId, url);

    await tabReady(newTabId, timeoutMs);

    return newTabId;
  }

  // navigation is deferred with setTimeout so execute() gets its response before the page unloads
  await execute(
    tabId,
    (url: string) => {
      setTimeout(() => {
        location.href = url;
      }, 100);
    },
    url,
  );

  // give browser time to leave the old page, otherwise tabReady() may report the old page as ready
  await delay(1000);

  await tabReady(tabId, timeoutMs);

  return tabId;
}

async function createPrivateTab(tabId: string, url: string): Promise<string> {
  const newTabInfo: any = await execute(
    tabId,
    (url: string) => {
      return new Promise((resolve) => {
        const handler = (e: any) => {
          document.removeEventListener("os_browser_bridge_create_new_private_tab", handler);
          resolve(e.detail);
        };
        document.addEventListener("os_browser_bridge_create_new_private_tab", handler);
        document.documentElement.dispatchEvent(
          new CustomEvent("os_browser_bridge", {
            detail: {
              event: "create_new_private_tab",
              payload: { url },
            },
          }),
        );
      });
    },
    url,
  );

  // Extension replies with { error } instead of { tab } when it can't create or access the tab.
  // Usual reason: "Allow in Incognito" is off, then chrome.windows.create() returns null.
  if (!newTabInfo?.tab?.tab) {
    throw new Error(
      `Can't access new private tab, check "Allow in Incognito" in chrome://extensions -> OS Browser Bridge -> Details. Extension error: ${newTabInfo?.error ?? "none"}`,
    );
  }

  return newTabInfo.tab.tab;
}

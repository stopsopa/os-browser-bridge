import { delay } from "./delay.ts";
import { execute } from "./execute.ts";
import { findTabs } from "./findTab.ts";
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
 *   // inside runAutomation(): private tab is registered for closing the moment it exists
 *   const privateTabId = await openUrl(tabId, "https://example.com/", { incognito: true, onTab: ownTab });
 *
 * Private tab is never left without known id: when reply from the extension is lost (eval timeout,
 * broken connection) the new tab is looked up in /allTabs by url.
 *
 * Throws when incognito tab can't be created (usually "Allow in Incognito" is off for the extension)
 * or when the page doesn't become ready within timeoutMs.
 */
export interface OpenUrlOptions {
  incognito?: boolean;
  timeoutMs?: number;
  // incognito only: called with id of the new private tab as soon as it is known, before waiting for load.
  // Pass ownTab from runAutomation() here, so the tab is closed also when openUrl() throws later
  onTab?: (tabId: string) => unknown;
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
  { incognito = false, timeoutMs = 20_000, onTab }: OpenUrlOptions = {},
): Promise<string> {
  if (incognito) {
    const newTabId = await createPrivateTab(tabId, url, timeoutMs);

    // id is handed over before waiting for load: when tabReady() below throws (or the script is interrupted)
    // the caller already knows about the tab and can close it
    if (onTab) {
      onTab(newTabId);
    }

    await tabReady(newTabId, timeoutMs);

    return newTabId;
  }

  // navigation is deferred with setTimeout so execute() gets its response before the page unloads
  const before = await execute(
    tabId,
    (url: string) => {
      const target = new URL(url, location.href);

      // url which differs from the current one only by #hash doesn't load new document
      const sameDocument = target.hash !== "" && target.href.split("#")[0] === location.href.split("#")[0];

      setTimeout(() => {
        location.href = url;
      }, 100);

      return { sameDocument, timeOrigin: performance.timeOrigin };
    },
    url,
  );

  const { sameDocument, timeOrigin } = before as { sameDocument: boolean; timeOrigin: number };

  // Wait until the tab really has new document, otherwise tabReady() reports the old page as ready and
  // the caller works on a page which is about to disappear (fixed delay was not enough for that).
  // performance.timeOrigin is the moment the document was created, so it changes with every load, also on reload.
  if (!sameDocument) {
    await waitForNewDocument(tabId, timeOrigin, timeoutMs);
  }

  await tabReady(tabId, timeoutMs);

  return tabId;
}

async function waitForNewDocument(tabId: string, oldTimeOrigin: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    await delay(200);

    try {
      const timeOrigin = await execute(tabId, () => performance.timeOrigin);

      if (typeof timeOrigin === "number" && timeOrigin !== oldTimeOrigin) {
        return;
      }
    } catch (e) {
      // evaluation fails during page transitions, keep waiting
    }
  }

  throw new Error(`openUrl: tab ${tabId} didn't start loading new page within ${timeoutMs}ms`);
}

async function createPrivateTab(tabId: string, url: string, timeoutMs: number): Promise<string> {
  // remembered to be able to recognise the new tab when reply from the extension gets lost (see catch below)
  const before = await findTabs(url);

  let newTabInfo: any;

  try {
    newTabInfo = await requestPrivateTab(tabId, url, timeoutMs);
  } catch (e) {
    // Request failed (eval timeout, broken connection ...) but the extension might have created the tab anyway.
    // Without its id nobody could close it and it would stay open after the script ends, so look for it.
    const fresh = await findFreshTab(url, before);

    if (fresh) {
      return fresh;
    }

    throw e;
  }

  // Extension replies with { error } instead of { tab } when it can't create or access the tab.
  // Usual reason: "Allow in Incognito" is off, then chrome.windows.create() returns null.
  if (!newTabInfo?.tab?.tab) {
    throw new Error(
      `Can't access new private tab, check "Allow in Incognito" in chrome://extensions -> OS Browser Bridge -> Details. Extension error: ${newTabInfo?.error ?? "none"}`,
    );
  }

  return newTabInfo.tab.tab;
}

// polls /allTabs for a tab showing url which was not there before, returns its id or null
async function findFreshTab(url: string, before: string[], timeoutMs = 5000, intervalMs = 500): Promise<string | null> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const now = await findTabs(url);

      const fresh = now.find((id) => !before.includes(id));

      if (fresh) {
        return fresh;
      }
    } catch (e) {}

    await delay(intervalMs);
  }

  return null;
}

async function requestPrivateTab(tabId: string, url: string, timeoutMs: number): Promise<any> {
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
    // without it server gives up after its default 10s, which is shorter than timeout of openUrl()
    { timeoutMs },
  );

  return newTabInfo;
}

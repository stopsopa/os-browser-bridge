import { bridgeFetch } from "./bridgeFetch.ts";
import { getBridgeServerUrl } from "./getBridgeServerUrl.ts";

/**
 * Finds id of an already open browser tab showing given page, so automation scripts don't
 * need the ID env var copied manually from id.ts output.
 *
 * 1. asks server for all tabs (GET /allTabs)
 * 2. picks the first tab whose protocol + host + pathname equal the ones of landingPage
 *    (query string and hash are ignored)
 * 3. when no tab matches or server is not reachable: prints what to do and exits process with code 1
 *
 * Usage:
 *   const tabId = await findTab("https://stopsopa.github.io/pages/services/browser_automation.html");
 *   // "browserId_0bddaca4_tabId_707579357"
 */
export async function findTab(landingPage: string): Promise<string> {
  let found: string[];
  try {
    found = await findTabs(landingPage);
  } catch (err) {
    console.error(`findTab: can't get tabs from server: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }

  if (found.length === 0) {
    console.error(`
  No tab found with page:

    ${landingPage}

  Open it in the browser and run this script again.
`);
    process.exit(1);
  }

  if (found.length > 1) {
    console.warn(`findTab: ${found.length} tabs match ${landingPage}, using first: ${found[0]}`);
  }

  return found[0];
}

/**
 * Non exiting version of findTab(): returns ids of all tabs showing given page (empty array when none),
 * throws when server is not reachable. Used where missing tab is not fatal, e.g. openTab().
 *
 * Usage:
 *   const tabIds = await findTabs("https://stopsopa.github.io/pages/services/browser_automation.html");
 *   // [] or ["browserId_0bddaca4_tabId_707579357", ...]
 */
export async function findTabs(landingPage: string): Promise<string[]> {
  const { PORT, connectHost } = getBridgeServerUrl();

  const expected = new URL(landingPage);

  const url = `http://${connectHost}:${PORT}/allTabs`;

  const res = await bridgeFetch(url);
  if (!res.ok) {
    throw new Error(`GET ${url} responded with status ${res.status}`);
  }
  const tabsObj: Record<string, any> = await res.json();

  const found: string[] = [];
  for (const tab of Object.values(tabsObj)) {
    if (tab?.id && tab?.url && isSamePage(tab.url, expected)) {
      found.push(tab.tab || tab.id);
    }
  }

  return found;
}

function isSamePage(url: string, expected: URL): boolean {
  try {
    const u = new URL(url);
    return u.protocol === expected.protocol && u.host === expected.host && u.pathname === expected.pathname;
  } catch (_) {
    return false;
  }
}

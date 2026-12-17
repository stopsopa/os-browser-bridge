/**
 * Prints id of the browser tab with the browser_automation.html test page, so it can be
 * passed to other scripts talking to that tab through the bridge. Other tabs are ignored.
 *
 * 1. tells which page to open
 * 2. prints matching tabs which are already open, as export commands ready to paste into the shell
 * 3. exits, with code 1 when there is no matching tab or the server is not reachable
 *
 * Usage (server has to be running):
 *   NODE_OPTIONS= node id.ts
 *
 * Output:
 *   Go to https://stopsopa.github.io/pages/services/browser_automation.html
 *   export ID="browserId_0bddaca4_tabId_707579357"
 */
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PAGE_URL = "https://stopsopa.github.io/pages/services/browser_automation.html";

// Only file name is compared, so the page served from another host (e.g. local dev server) matches too
function isAutomationPage(url: string): boolean {
  try {
    return new URL(url).pathname.endsWith("/browser_automation.html");
  } catch (_) {
    return false;
  }
}

// Fallback to load .env if not already loaded via node --env-file=.env
if (!process.env.PORT || !process.env.HOST) {
  try {
    const envFile = path.resolve(__dirname, ".env");
    if (fs.existsSync(envFile) && typeof process.loadEnvFile === "function") {
      process.loadEnvFile(envFile);
    }
  } catch (_) {}
}

if (!process.env.PORT) {
  throw new Error(
    "PORT environment variable is required. Please set PORT in your .env file or environment.",
  );
}
if (!process.env.HOST) {
  throw new Error(
    "HOST environment variable is required. Please set HOST in your .env file or environment.",
  );
}

const PORT = process.env.PORT;
const HOST = process.env.HOST;
const connectHost = HOST === "0.0.0.0" ? "127.0.0.1" : HOST;

console.log(`
  
  Go to ${PAGE_URL}
  
`);

// Print existing tabs upon launch if any
try {
  const allTabsRes = await fetch(`http://${connectHost}:${PORT}/allTabs`);
  if (!allTabsRes.ok) {
    throw new Error(`GET /allTabs responded with status ${allTabsRes.status}`);
  }
  const tabsObj: Record<string, any> = await allTabsRes.json();
  let found = false;
  for (const key of Object.keys(tabsObj)) {
    const tab = tabsObj[key];
    if (tab?.id && tab?.url && isAutomationPage(tab.url)) {
      const fullId = tab.tab || tab.id;
      console.log(`export ID="${fullId}"

        `);
      found = true;
    }
  }
  if (!found) {
    console.error("No matching tab found. Open the page and run this script again.");
    process.exitCode = 1;
  }
} catch (err) {
  console.error("Connection error:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
}

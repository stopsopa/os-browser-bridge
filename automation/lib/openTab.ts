import { spawn } from "node:child_process";

import { delay } from "./delay.ts";
import { findTabs } from "./findTab.ts";
import { tabReady } from "./tabReady.ts";

/**
 * Opens url in a brand new browser tab from the operating system level and returns id of that tab.
 *
 * Everything else in this library needs an already connected tab to work through (execute, openUrl ...).
 * This function is the way out when there is no such tab yet: neither the server nor the extension
 * can create a regular tab on their own, so the browser is asked through the OS (`open` / `xdg-open`).
 *
 * 1. remembers tabs already showing url (GET /allTabs)
 * 2. launches url in the browser: app from options, then BRIDGE_BROWSER_APP env var (macOS application
 *    name, e.g. "Brave Browser"), otherwise default browser of the system
 * 3. polls /allTabs until a tab showing url, which was not there in step 1, registers in the server
 * 4. waits with tabReady() until the page is loaded
 *
 * The browser has to be the one with the extension installed, otherwise the new tab never registers
 * and this function throws after timeoutMs. Caller is responsible for closing the tab (closeTab).
 *
 * Usage:
 *   const tabId = await openTab("https://stopsopa.github.io/pages/services/browser_automation.html");
 *   const tabId = await openTab("https://example.com/", { app: "Brave Browser", timeoutMs: 30_000 });
 */
export interface OpenTabOptions {
  app?: string;
  timeoutMs?: number;
  intervalMs?: number;
}

export async function openTab(
  url: string,
  { app = process.env.BRIDGE_BROWSER_APP, timeoutMs = 20_000, intervalMs = 500 }: OpenTabOptions = {},
): Promise<string> {
  const before = await findTabs(url);

  await launch(url, app);

  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    await delay(intervalMs);

    const now = await findTabs(url);

    const fresh = now.find((id) => !before.includes(id));

    if (fresh) {
      await tabReady(fresh, timeoutMs);

      return fresh;
    }
  }

  throw new Error(
    `openTab: tab with ${url} didn't register in the server within ${timeoutMs}ms, is it opened in the browser with the extension?`,
  );
}

function launch(url: string, app?: string): Promise<void> {
  let command: string;
  let args: string[];

  if (process.platform === "darwin") {
    command = "open";
    args = app ? ["-a", app, url] : [url];
  } else if (process.platform === "linux") {
    command = app || "xdg-open";
    args = [url];
  } else {
    throw new Error(`openTab: platform ${process.platform} is not supported`);
  }

  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "ignore" });

    child.on("error", (err) => reject(new Error(`openTab: can't run ${command}: ${err.message}`)));

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`openTab: ${command} ${args.join(" ")} exited with code ${code}`));
      }
    });
  });
}

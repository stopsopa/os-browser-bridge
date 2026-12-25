/**
 * node --env-file .env automation/example003_scrape.ts
 * node --env-file .env automation/example003_scrape.ts https://example.com/
 *
 * Html dumps for debugging (see automation/lib/dumps.ts), files land in var/dumps:
 * DUMP_early=1 node --env-file .env automation/example003_scrape.ts
 * DUMP_early=1 DUMP_idle=1 node --env-file .env automation/example003_scrape.ts
 *
 * Example of scraping whole html of a page which fills its content after it is loaded:
 * 1. opens target page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 2. waits until the page is idle: no ajax / fetch in flight, css, fonts and images loaded, DOM not changing
 * 3. reads html of the whole document and saves it to a file in temp directory of the system
 * 4. the tab is closed by runAutomation()
 *
 * Without argument it scrapes test page server/public/automation/example003_scrape.html, which adds its content
 * for few seconds after load, and checks if the last element (#done) made it to the html.
 * With url in the argument it scrapes that page, without the check.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { waitForIdle } from "./lib/waitForIdle.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const testPage = `http://${connectHost}:${PORT}/automation/example003_scrape.html`;

const targetUrl = process.argv[2] || testPage;

const outputFile = path.join(os.tmpdir(), "example003_scrape.html");

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(120, async function ({ ownTab }) {
  // openTab() returns when document.readyState is "complete", late content is not there yet
  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // second argument is the name of the call: DUMP_early=1 saves this html to var/dumps/early.html
  const early = await getHtml(tabId, "early");

  console.log(`html right after load: ${early.length} characters`);

  const state = await waitForIdle(tabId, { quietMs: 1000, timeoutMs: 60_000 });

  console.log("page is idle:", state);

  const html = await getHtml(tabId, "idle");

  console.log(`html when idle:        ${html.length} characters`);

  await fs.writeFile(outputFile, html);

  console.log(`saved to: ${outputFile}`);

  if (targetUrl === testPage) {
    if (html.includes('id="done"')) {
      console.log("OK: late content (#done) is in the html");
    } else {
      throw new Error("late content (#done) is missing in the html, waitForIdle() returned too early");
    }
  }
});

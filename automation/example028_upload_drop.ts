/**
 * node --env-file .env automation/example028_upload_drop.ts
 * DUMP_state_drop=1 node --env-file .env automation/example028_upload_drop.ts
 *
 * Example of dropping files on a drop zone with uploadFile(), method "drop", on test page
 * server/public/automation/example028_upload_drop.html.
 * Challenge of the page: there is no file field at all, files get in only by dropping them.
 * 1. creates test files in var/upload_files/example028 and empties var/uploads
 * 2. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 3. methods "input" and "native" are refused: the drop zone is not a file field (their limit)
 * 4. method "drop": two files are dropped on the zone
 * 5. asserts html of #state (what javascript of the page registered): names, sizes and hashes of
 *    the content the page read from the dropped files, compared with the files on the disk,
 *    fails (exit code 1) when something is different
 * 6. the tab is closed by runAutomation()
 */

import assert from "node:assert";
import fs from "node:fs/promises";
import path from "node:path";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { uploadFile } from "./lib/uploadFile.ts";
import { cleanUploads, hashFile } from "./lib/uploads.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example028_upload_drop.html`;

// test files are generated here, var/ is gitignored
const filesDir = path.resolve(import.meta.dirname, "..", "var", "upload_files", "example028");

const first = path.join(filesDir, "first.csv");

const second = path.join(filesDir, "second.json");

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  await cleanUploads();

  await fs.rm(filesDir, { recursive: true, force: true });

  await fs.mkdir(filesDir, { recursive: true });

  await fs.writeFile(first, "id,name\n1,first\n2,second\n");

  await fs.writeFile(second, JSON.stringify({ dropped: true }));

  const firstHash = await hashFile(first);

  const secondHash = await hashFile(second);

  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // ---- nothing to target for the methods working with a file field
  await assert.rejects(uploadFile(tabId, "#dropzone", first), /element <div> is not <input type="file">/);

  await assert.rejects(uploadFile(tabId, "#dropzone", first, { method: "native" }), /element <div> is not <input type="file">/);

  console.log(`OK: confirmed limit of methods "input" and "native", drop zone is not a file field`);

  // ---- drop
  const dropped = await uploadFile(tabId, "#dropzone", [first, second], { method: "drop" });

  console.log("dropped:", dropped);

  assert.deepStrictEqual(
    dropped,
    {
      method: "drop",
      files: [
        { name: "first.csv", size: 25, type: "text/csv" },
        { name: "second.json", size: 16, type: "application/json" },
      ],
    },
    "result of uploadFile with method drop",
  );

  // the page reads the files after the drop event, wait until it is done
  await waitForSelector(tabId, '#state[data-changes="1"]');

  const state = await getHtml(tabId, "state_drop", "#state");

  console.log("page:", state);

  // the whole sequence of a real drop arrived
  assert.ok(state.includes('"entered":true,"over":true'), `the page didn't see dragenter and dragover, #state is: ${state}`);

  // the same hashes as the files on the disk: the whole content was dropped
  assert.ok(
    state.includes(`{"name":"first.csv","size":25,"type":"text/csv","sha256":"${firstHash}"}`),
    `the page didn't read first.csv, #state is: ${state}`,
  );

  assert.ok(
    state.includes(`{"name":"second.json","size":16,"type":"application/json","sha256":"${secondHash}"}`),
    `the page didn't read second.json, #state is: ${state}`,
  );

  console.log(`OK: method "drop" works on this page`);
});

/**
 * node --env-file .env automation/example026_upload_input.ts
 * DUMP_state_input=1 DUMP_state_native=1 node --env-file .env automation/example026_upload_input.ts
 *
 * Example of putting a file into <input type="file"> with uploadFile(), methods "input" and "native",
 * on test page server/public/automation/example026_upload_input.html.
 * The page reads the chosen file itself (name, size, type, hash, text) and remembers if the change
 * event was trusted.
 * 1. creates test files in var/upload_files/example026 and empties var/uploads
 * 2. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 3. method "input": the file is built in the page from content sent by node.js, event is not trusted
 * 4. method "native": the browser attaches another file by its path, replacing the first, event is trusted
 * 5. empty list removes the chosen file
 * 6. after every step asserts the form (getFormFiles(): name, size, type and hash of the content, compared
 *    with the file on the disk) and html of #state (what javascript of the page registered),
 *    fails (exit code 1) when something is different
 * 7. asserts what is refused: missing file, element which is not a file field, disabled field,
 *    more files than the field takes
 * 8. the tab is closed by runAutomation()
 *
 * Method "native" needs the server restarted with automation/lib/uploadServer.ts mounted and
 * the extension reloaded in version handling event set_file_input.
 */

import assert from "node:assert";
import fs from "node:fs/promises";
import path from "node:path";

import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormFiles } from "./lib/getFormFiles.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { uploadFile } from "./lib/uploadFile.ts";
import { cleanUploads, hashFile } from "./lib/uploads.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example026_upload_input.html`;

// test files are generated here, var/ is gitignored
const filesDir = path.resolve(import.meta.dirname, "..", "var", "upload_files", "example026");

const hello = path.join(filesDir, "hello.txt");

const other = path.join(filesDir, "other.txt");

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  await cleanUploads();

  await fs.rm(filesDir, { recursive: true, force: true });

  await fs.mkdir(filesDir, { recursive: true });

  await fs.writeFile(hello, "hello upload\n");

  await fs.writeFile(other, "the other file, attached by the browser itself\n");

  const helloHash = await hashFile(hello);

  const otherHash = await hashFile(other);

  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // nothing chosen: file field is not in the list at all
  const formStart = await getFormFiles(tabId, "#form");

  assert.deepStrictEqual(formStart, {}, "files of the form at the beginning");

  // ---- method "input" (default)
  const input = await uploadFile(tabId, "#file", hello);

  console.log("uploaded:", input);

  assert.deepStrictEqual(
    input,
    { method: "input", files: [{ name: "hello.txt", size: 13, type: "text/plain" }] },
    "result of uploadFile with method input",
  );

  // the page reads the file after the change event, wait until it is done
  await waitForSelector(tabId, '#state[data-changes="1"]');

  const formInput = await getFormFiles(tabId, "#form");

  console.log("form:", formInput);

  // the same hash as the file on the disk: the whole content is in the form
  assert.deepStrictEqual(
    formInput,
    { file: [{ name: "hello.txt", size: 13, type: "text/plain", sha256: helloHash }] },
    "files of the form after method input",
  );

  const stateInput = await getHtml(tabId, "state_input", "#state");

  console.log("page:", stateInput);

  assert.ok(stateInput.includes(`"sha256":"${helloHash}"`), `the page didn't read the file, #state is: ${stateInput}`);

  assert.ok(stateInput.includes(`"text":${JSON.stringify("hello upload\n")}`), `the page didn't read the text of the file, #state is: ${stateInput}`);

  // event sent by a script
  assert.ok(stateInput.includes('"trusted":false'), `change event was expected to be not trusted, #state is: ${stateInput}`);

  console.log(`OK: method "input" works on this page`);

  // ---- method "native": the browser attaches the file, the previous one is replaced
  const native = await uploadFile(tabId, "#file", other, { method: "native" });

  console.log("uploaded:", native);

  assert.deepStrictEqual(
    native,
    { method: "native", files: [{ name: "other.txt", size: 47, type: "text/plain" }] },
    "result of uploadFile with method native",
  );

  await waitForSelector(tabId, '#state[data-changes="2"]');

  const formNative = await getFormFiles(tabId, "#form");

  console.log("form:", formNative);

  assert.deepStrictEqual(
    formNative,
    { file: [{ name: "other.txt", size: 47, type: "text/plain", sha256: otherHash }] },
    "files of the form after method native",
  );

  const stateNative = await getHtml(tabId, "state_native", "#state");

  console.log("page:", stateNative);

  assert.ok(stateNative.includes(`"sha256":"${otherHash}"`), `the page didn't read the file, #state is: ${stateNative}`);

  // event sent by the browser itself
  assert.ok(stateNative.includes('"trusted":true'), `change event was expected to be trusted, #state is: ${stateNative}`);

  console.log(`OK: method "native" works on this page`);

  // ---- empty list removes the chosen file
  const removed = await uploadFile(tabId, "#file", []);

  assert.deepStrictEqual(removed, { method: "input", files: [] }, "result of uploadFile with empty list");

  await waitForSelector(tabId, '#state[data-changes="3"]');

  const formRemoved = await getFormFiles(tabId, "#form");

  assert.deepStrictEqual(formRemoved, {}, "files of the form after removing the file");

  // ---- what is refused
  await assert.rejects(uploadFile(tabId, "#file", path.join(filesDir, "missing.txt")), /can't read file/);

  await assert.rejects(uploadFile(tabId, "#title", hello), /is not <input type="file">/);

  await assert.rejects(uploadFile(tabId, "#title", hello, { method: "native" }), /is not <input type="file">/);

  await assert.rejects(uploadFile(tabId, "#locked", hello), /the input is disabled/);

  await assert.rejects(uploadFile(tabId, "#file", [hello, other]), /2 files given for an input without multiple/);

  await assert.rejects(uploadFile(tabId, "#never_there", hello), /nothing matches selector/);

  console.log("OK: uploading a file to a plain file field works with both methods");
});

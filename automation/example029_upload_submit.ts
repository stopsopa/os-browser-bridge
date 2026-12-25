/**
 * node --env-file .env automation/example029_upload_submit.ts
 * DUMP_state_input=1 DUMP_state_native=1 node --env-file .env automation/example029_upload_submit.ts
 *
 * Example of the whole way of an upload, from the disk through the form to the server, with
 * uploadFile(), methods "input" and "native", on test page
 * server/public/automation/example029_upload_submit.html.
 * Challenge of the page: on submit it posts the form to POST /automation/upload of the bridge server
 * (automation/lib/uploadServer.ts), which saves the files in var/uploads. One of the files is big
 * (2 MB): many times more than one request of the bridge can carry, so method "input" sends it in pieces.
 * 1. creates test files in var/upload_files/example029 and empties var/uploads
 * 2. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 3. method "input": types the title, puts a small and a big file into the form, asserts the form
 *    (getFormFiles(): hashes equal to the files on the disk)
 * 4. clicks the submit button, waits for the answer of the server shown by the page
 * 5. asserts files saved by the server in var/uploads: the same names and hashes as the originals
 * 6. empties var/uploads and does it all again with method "native"
 * 7. fails (exit code 1) when something is different, the tab is closed by runAutomation()
 *
 * Needs the server restarted with automation/lib/uploadServer.ts mounted, and for method "native"
 * the extension reloaded in version handling event set_file_input.
 */

import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import { click } from "./lib/click.ts";
import { getBridgeServerUrl } from "./lib/getBridgeServerUrl.ts";
import { getFormFiles } from "./lib/getFormFiles.ts";
import { getFormValues } from "./lib/getFormValues.ts";
import { getHtml } from "./lib/getHtml.ts";
import { openTab } from "./lib/openTab.ts";
import { runAutomation } from "./lib/runAutomation.ts";
import { typeText } from "./lib/typeText.ts";
import { uploadFile } from "./lib/uploadFile.ts";
import { cleanUploads, hashFile, listUploads, uploadsDir } from "./lib/uploads.ts";
import { waitForSelector } from "./lib/waitForSelector.ts";

const { PORT, connectHost } = getBridgeServerUrl();

const targetUrl = `http://${connectHost}:${PORT}/automation/example029_upload_submit.html`;

// test files are generated here, var/ is gitignored
const filesDir = path.resolve(import.meta.dirname, "..", "var", "upload_files", "example029");

const small = path.join(filesDir, "small.txt");

const big = path.join(filesDir, "big.bin");

const bigSize = 2 * 1024 * 1024;

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(180, async function ({ ownTab }) {
  await cleanUploads();

  await fs.rm(filesDir, { recursive: true, force: true });

  await fs.mkdir(filesDir, { recursive: true });

  await fs.writeFile(small, "small file\n");

  // random content: different in every run, can't be guessed nor compressed away
  await fs.writeFile(big, crypto.randomBytes(bigSize));

  const smallFile = { name: "small.txt", size: 11, type: "text/plain", sha256: await hashFile(small) };

  const bigFile = { name: "big.bin", size: bigSize, type: "application/octet-stream", sha256: await hashFile(big) };

  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // ---- method "input"
  await typeText(tabId, "#title", "sent with input");

  const input = await uploadFile(tabId, "#documents", [small, big]);

  console.log("uploaded:", input);

  assert.deepStrictEqual(
    input.files,
    [
      { name: "small.txt", size: 11, type: "text/plain" },
      { name: "big.bin", size: bigSize, type: "application/octet-stream" },
    ],
    "result of uploadFile with method input",
  );

  const formInput = await getFormFiles(tabId, "#form");

  console.log("form:", formInput);

  // the big file was sent in pieces and put together in the page: the hash proves it is complete
  assert.deepStrictEqual(formInput, { documents: [smallFile, bigFile] }, "files of the form after method input");

  await click(tabId, "#submit");

  await waitForSelector(tabId, '#state[data-submitted="1"]', { timeoutMs: 30_000 });

  const stateInput = await getHtml(tabId, "state_input", "#state");

  console.log("page:", stateInput.slice(0, 600));

  // answer of the server, as the page shows it
  assert.ok(stateInput.includes('"success":true'), `the server didn't accept the form, #state is: ${stateInput}`);

  assert.ok(stateInput.includes('"fields":{"title":["sent with input"]}'), `the server didn't get the title, #state is: ${stateInput}`);

  assert.ok(stateInput.includes(`"sha256":"${bigFile.sha256}"`), `the server didn't get the big file intact, #state is: ${stateInput}`);

  // files as the server saved them
  const savedInput = await listUploads();

  console.log("var/uploads:", savedInput);

  assert.deepStrictEqual(savedInput, ["big.bin", "small.txt"], "files in var/uploads after method input");

  assert.strictEqual(await hashFile(path.join(uploadsDir, "small.txt")), smallFile.sha256, "saved small.txt is the same as the original");

  assert.strictEqual(await hashFile(path.join(uploadsDir, "big.bin")), bigFile.sha256, "saved big.bin is the same as the original");

  console.log(`OK: method "input" works all the way to the server`);

  // ---- method "native": start from empty directory, so we don't read files of the previous step
  await cleanUploads();

  assert.deepStrictEqual(await listUploads(), [], "var/uploads is empty after cleaning");

  await typeText(tabId, "#title", "sent with native");

  // other order than before, to see that the previous files were replaced
  const native = await uploadFile(tabId, "#documents", [big, small], { method: "native" });

  console.log("uploaded:", native);

  assert.deepStrictEqual(
    native.files.map((file) => file.name),
    ["big.bin", "small.txt"],
    "names of files after method native",
  );

  const formNative = await getFormFiles(tabId, "#form");

  console.log("form:", formNative);

  // With "native" the type of a file is decided by the browser and the operating system, not by us:
  // for big.bin Chrome on macOS says "application/macbinary", elsewhere it can be something else.
  // So the type is taken as the browser reported it, name, size and hash of the content have to be ours.
  const bigNative = { ...bigFile, type: native.files[0].type };

  assert.deepStrictEqual(formNative, { documents: [bigNative, smallFile] }, "files of the form after method native");

  const values = await getFormValues(tabId, "#form");

  assert.deepStrictEqual(values.title, ["sent with native"], "title in the form");

  await click(tabId, "#submit");

  await waitForSelector(tabId, '#state[data-submitted="2"]', { timeoutMs: 30_000 });

  const stateNative = await getHtml(tabId, "state_native", "#state");

  console.log("page:", stateNative.slice(0, 600));

  assert.ok(stateNative.includes('"success":true'), `the server didn't accept the form, #state is: ${stateNative}`);

  assert.ok(stateNative.includes('"fields":{"title":["sent with native"]}'), `the server didn't get the title, #state is: ${stateNative}`);

  const savedNative = await listUploads();

  console.log("var/uploads:", savedNative);

  assert.deepStrictEqual(savedNative, ["big.bin", "small.txt"], "files in var/uploads after method native");

  assert.strictEqual(await hashFile(path.join(uploadsDir, "small.txt")), smallFile.sha256, "saved small.txt is the same as the original");

  assert.strictEqual(await hashFile(path.join(uploadsDir, "big.bin")), bigFile.sha256, "saved big.bin is the same as the original");

  console.log(`OK: method "native" works all the way to the server`);
});

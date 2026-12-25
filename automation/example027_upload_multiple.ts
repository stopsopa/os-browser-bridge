/**
 * node --env-file .env automation/example027_upload_multiple.ts
 * DUMP_state_input=1 DUMP_state_native=1 node --env-file .env automation/example027_upload_multiple.ts
 *
 * Example of putting more files at once into a hidden file field with uploadFile(), methods "input"
 * and "native", on test page server/public/automation/example027_upload_multiple.html.
 * Challenge of the page: the file field is hidden behind a button which opens the system dialog.
 * The dialog can't be driven, so the button is not clicked: files go straight into the hidden field.
 * The field takes more files (multiple), only images and pdf (accept).
 * 1. creates test files in var/upload_files/example027 and empties var/uploads
 * 2. opens the page in new regular tab (no landing tab needed, openTab() asks the OS to open it)
 * 3. method "input": two files at once into the hidden field
 * 4. method "native": other two files, they replace the previous ones
 * 5. file of a type the field doesn't accept is refused with both methods
 * 6. after every step asserts the form (getFormFiles(): name, size, type and hash of the content, compared
 *    with the files on the disk) and html of #state (what javascript of the page registered),
 *    fails (exit code 1) when something is different
 * 7. the tab is closed by runAutomation()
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

const targetUrl = `http://${connectHost}:${PORT}/automation/example027_upload_multiple.html`;

// test files are generated here, var/ is gitignored
const filesDir = path.resolve(import.meta.dirname, "..", "var", "upload_files", "example027");

const red = path.join(filesDir, "red.png");

const blue = path.join(filesDir, "blue.png");

const doc = path.join(filesDir, "doc.pdf");

const notes = path.join(filesDir, "notes.txt");

// the smallest valid png: one pixel
const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

// cleanup (closing tabs registered with ownTab(), signals, uncaught errors) is handled inside runAutomation()
await runAutomation(60, async function ({ ownTab }) {
  await cleanUploads();

  await fs.rm(filesDir, { recursive: true, force: true });

  await fs.mkdir(filesDir, { recursive: true });

  await fs.writeFile(red, Buffer.from(pixel, "base64"));

  // the same picture with some bytes after its end, to have a different file
  await fs.writeFile(blue, Buffer.concat([Buffer.from(pixel, "base64"), Buffer.from("blue")]));

  await fs.writeFile(doc, "%PDF-1.4\nnot a real pdf, only for the test\n");

  await fs.writeFile(notes, "text file, the field doesn't accept it\n");

  const redFile = { name: "red.png", size: (await fs.stat(red)).size, type: "image/png", sha256: await hashFile(red) };

  const blueFile = { name: "blue.png", size: (await fs.stat(blue)).size, type: "image/png", sha256: await hashFile(blue) };

  const docFile = { name: "doc.pdf", size: (await fs.stat(doc)).size, type: "application/pdf", sha256: await hashFile(doc) };

  const tabId = await openTab(targetUrl, { timeoutMs: 20_000 });

  ownTab(tabId);

  // the field is in the DOM but the user doesn't see it
  const hidden = await waitForSelector(tabId, "#images");

  assert.strictEqual(hidden.visible, false, "#images is hidden");

  // ---- method "input": two files at once
  const input = await uploadFile(tabId, "#images", [red, doc]);

  console.log("uploaded:", input);

  assert.deepStrictEqual(
    input.files.map((file) => file.name),
    ["red.png", "doc.pdf"],
    "names of files after method input",
  );

  await waitForSelector(tabId, '#state[data-changes="1"]');

  const formInput = await getFormFiles(tabId, "#form");

  console.log("form:", formInput);

  assert.deepStrictEqual(formInput, { images: [redFile, docFile] }, "files of the form after method input");

  const stateInput = await getHtml(tabId, "state_input", "#state");

  console.log("page:", stateInput);

  assert.ok(
    stateInput.includes(`"sha256":"${redFile.sha256}"`) && stateInput.includes(`"sha256":"${docFile.sha256}"`),
    `the page didn't read both files, #state is: ${stateInput}`,
  );

  // the page lists the files for the user
  const listInput = await getHtml(tabId, "list_input", "#list");

  assert.ok(listInput.includes("red.png") && listInput.includes("doc.pdf"), `the page didn't list the files, #list is: ${listInput}`);

  console.log(`OK: method "input" works on this page`);

  // ---- method "native": other files replace the previous ones
  const native = await uploadFile(tabId, "#images", [blue, red], { method: "native" });

  console.log("uploaded:", native);

  assert.deepStrictEqual(
    native.files.map((file) => file.name),
    ["blue.png", "red.png"],
    "names of files after method native",
  );

  await waitForSelector(tabId, '#state[data-changes="2"]');

  const formNative = await getFormFiles(tabId, "#form");

  console.log("form:", formNative);

  assert.deepStrictEqual(formNative, { images: [blueFile, redFile] }, "files of the form after method native");

  const stateNative = await getHtml(tabId, "state_native", "#state");

  console.log("page:", stateNative);

  assert.ok(stateNative.includes(`"sha256":"${blueFile.sha256}"`), `the page didn't read the files, #state is: ${stateNative}`);

  assert.ok(stateNative.includes('"trusted":true'), `change event was expected to be trusted, #state is: ${stateNative}`);

  console.log(`OK: method "native" works on this page`);

  // ---- type which the field doesn't accept: the system dialog would not offer such file either
  await assert.rejects(uploadFile(tabId, "#images", notes), /doesn't match accept >image\/\*,\.pdf</);

  await assert.rejects(uploadFile(tabId, "#images", [red, notes], { method: "native" }), /doesn't match accept/);

  // nothing changed after the refused calls
  const formEnd = await getFormFiles(tabId, "#form");

  assert.deepStrictEqual(formEnd, { images: [blueFile, redFile] }, "files of the form after refused uploads");

  console.log("OK: uploading more files to a hidden file field works with both methods");
});

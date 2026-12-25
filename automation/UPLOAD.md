# Uploading files into forms - plan

Status: implemented, both ways (A as methods `input` and `drop`, B as method `native`). What exists and how to use it is in [AUTOMATION.md](AUTOMATION.md#uploading-files). This file stays as the record of the plan and of what was decided.

What was built differently than planned below:

- examples are `example026` - `example029` (plain field, multiple + hidden + accept, drop zone, big file with submit to the server), not six
- verification got its own function `getFormFiles()`, `getFormValues()` was left unchanged
- big files with method `input` go in pieces, the limit of the server was not touched
- server side is one module, `automation/lib/uploadServer.ts`, only mounted in `server/index.js`. It saves posted files in `var/uploads`

## The problem

`<input type="file">` is the one form field a page can't fill by itself: its `value` is read only, the browser fills it only after the user picks a file in the system dialog. The dialog is outside of the page, so nothing in `lib/` can drive it. We have to put the file into the field another way.

What a script should be able to do:

1. attach one or more files from the disk to `<input type="file">` (also hidden one behind a custom "choose file" button)
2. drop files on a drop zone (pages with drag and drop upload, often without any visible input)
3. verify that the page and the form have the file

## Ways to do it

### A. In the page, with what we have today (no change in the extension)

node.js reads the file, sends its bytes to the page, code in the page builds a `File` object and puts it in the field:

```js
const file = new File([bytes], "report.pdf", { type: "application/pdf" });
const transfer = new DataTransfer();
transfer.items.add(file);
input.files = transfer.files; // the only writable way: assigning a FileList
input.dispatchEvent(new Event("input", { bubbles: true }));
input.dispatchEvent(new Event("change", { bubbles: true }));
```

For a drop zone the same `DataTransfer` is sent in `dragenter`, `dragover` and `drop` events dispatched on the zone.

- works now, in regular and private tabs, the file doesn't have to be reachable by the browser (only by node.js)
- the page gets a real `File`: name, size, type and content are right, `FormData` of the form has it, real submit sends it
- events are synthetic (`isTrusted: false`), the same limit as all our other actions
- size: bytes travel as text (base64) through `POST /eval`. The server accepts bodies up to 100kb (`express.json()` default in `server/index.js`), so about 70kb of file today. Two ways around it:
  - send the file in pieces (several `execute` calls collecting pieces in the page, the last one builds the `File`): no change in the server, any size, slower for big files
  - raise the limit in the server: one line, but needs restart of the server and still everything goes in one message through the websocket

### B. Through the debugger of the extension (needs changes in the extension and the server)

Chrome has a command made exactly for this: `DOM.setFileInputFiles`, it attaches files to an input by their path on the disk, the way the system dialog would. The extension already attaches the debugger for every `eval`, so it has the access, but today it can send only `Runtime.evaluate`.

- the most native way: the browser itself reads the file from the disk, no size limit, nothing travels through the server
- needs: new control event in `extension/background.js` (next to `eval` and `close_tab`), new endpoint in the server, reload of the extension in the browser
- the file has to be on the same machine as the browser, given by absolute path
- only for `<input type="file">`, it doesn't help with drop zones (those still need A)
- to check before building: whether it works in private tabs and whether the page gets `change` event without our help

### C. Clicking through the system dialog

Not possible from the page nor from the extension, not planned.

## Recommended

A first, B later as one more method of the same function:

1. A covers both cases (input and drop zone), works today and needs no reload of the extension. Pieces instead of raising the server limit, so the server stays untouched
2. B is worth adding when we meet a page where A fails or files are big, the same as we would add trusted clicks. It fits the design we already have: one function, option `method`

## What would be built (step 1, way A)

### lib/uploadFile.ts

One function with a flag, like `typeText` and `click`:

```ts
await uploadFile(tabId, "#avatar", "var/files/photo.png");
await uploadFile(tabId, "#documents", ["a.pdf", "b.pdf"]);                 // input with multiple
await uploadFile(tabId, "#dropzone", "a.pdf", { method: "drop" });
await uploadFile(tabId, "#avatar", []);                                     // removes chosen files
// { method: "input", files: [{ name: "photo.png", size: 5120, type: "image/png" }] }
```

| Method | What it does | Use for |
| --- | --- | --- |
| `input` (default) | sets `files` of `<input type="file">`, then `input` + `change` | every native file field, also hidden one behind a custom button |
| `drop` | `dragenter`, `dragover`, `drop` with the files on the element | drop zones |
| `native` (step 2, way B) | `DOM.setFileInputFiles` through the extension | big files, pages where `input` is not enough |

- file: path (relative to the current directory or absolute), name is taken from the path, type from the extension of the file, both can be overridden: `{ path, name, type }`
- throws when: the file doesn't exist, selector matches nothing, (`input`) element is not a file input or is disabled, more files are given for an input without `multiple`, file type doesn't match `accept` of the input (a user can't pick such file in the dialog either)
- returns what the field holds right after: name, size and type of every file

### Reading files back for verification

`getFormValues` returns today only the name of a file. To really verify an upload we need more, so extend it (or add `getFormFiles`): for file entries return `{ name, size, type, sha256 }`, hash computed in the page from the content. The example then compares the hash with the hash of the file on the disk: proof that the content arrived intact, not only the name.

### Examples and test pages

Flat, each with its own page, asserting the field, the form and the reaction of the page (`#state`):

| Example | Page is built around |
| --- | --- |
| `example026_upload_input.ts` | plain file field: one file, replace it, remove it. The page shows name, size and reads the content (text file) |
| `example027_upload_multiple.ts` | `multiple` and `accept`: few files at once, wrong type refused, more files than allowed refused |
| `example028_upload_hidden.ts` | hidden input behind a custom "choose file" button, the page shows a preview of the picked image |
| `example029_upload_drop.ts` | drop zone without visible input: limit of `input` (nothing to target) and `drop` working |
| `example030_upload_big.ts` | file bigger than one message (few MB): sent in pieces, hash in the page equals hash on the disk |
| `example031_upload_submit.ts` | real submit: the form is posted with `fetch` to the server and the server answers what it received, the final proof that the upload works end to end |

Test files: small ones generated by the examples themselves into `var/` (gitignored), so nothing binary is committed.

`example031` needs an endpoint in the server which accepts a posted form and answers with names, sizes and hashes of the files. That is the only server change in step 1, and only for the test.

## Decisions needed

1. A now and B later (recommended), or B from the start?
2. Big files in A: pieces (recommended, no server change) or raising the limit in the server?
3. Verification: extend `getFormValues` to return size, type and hash of files, or a separate function `getFormFiles`? I would extend `getFormValues`, but it changes what it returns for file fields (today a string with the name)
4. `example031` with a test endpoint in the server: wanted, or is checking `FormData` in the page enough?

import fs from "node:fs/promises";
import path from "node:path";

import { bridgeFetch } from "./bridgeFetch.ts";
import { execute } from "./execute.ts";
import { getBridgeServerUrl } from "./getBridgeServerUrl.ts";

/**
 * Puts files from the disk into a form of the page: into <input type="file"> or onto a drop zone.
 *
 * File field is the one field a page can't fill by itself: the browser fills it only after the user
 * picks files in the system dialog, and that dialog is outside of the page, nothing here can drive it.
 * So the files are put in another way, pick with option method:
 *
 *   "input" (default)  node.js reads the file and sends its content to the page, code in the page builds
 *                      File objects, assigns them to the input and sends input + change events.
 *                      Works without anything special, also in private tabs. Events are not trusted.
 *   "drop"             the same File objects are dropped on the element: dragenter, dragover, drop.
 *                      For drop zones, which often have no input at all.
 *   "native"           the browser itself attaches the files by their paths, the same way as after
 *                      the system dialog (debugger command DOM.setFileInputFiles, through the extension).
 *                      Content doesn't travel anywhere, events sent by the browser are trusted.
 *                      Only for <input type="file">. Needs the server with uploadServer.ts mounted and
 *                      the extension handling event set_file_input, the browser has to see the same disk.
 *
 * For "input" and "drop" content is sent in pieces (the server accepts requests up to 100kb),
 * so size of a file is limited only by patience: about 50kb per request.
 *
 * Files:
 *   "var/files/photo.png"                                    path, relative to the current directory or absolute
 *   { path: "tmp/x", name: "report.pdf", type: "application/pdf" }   name and type given by hand
 *   ["a.pdf", "b.pdf"]                                       more files, input has to have attribute multiple
 *   []                                                       removes chosen files
 * Name is taken from the path and type from the extension of the file when they are not given.
 * With "native" the browser decides about both, name and type given by hand are refused.
 *
 * Usage:
 *   await uploadFile(tabId, "#avatar", "var/files/photo.png");
 *   await uploadFile(tabId, "#documents", ["a.pdf", "b.pdf"], { method: "native" });
 *   await uploadFile(tabId, "#dropzone", "a.pdf", { method: "drop" });
 *   // { method: "input", files: [{ name: "photo.png", size: 5120, type: "image/png" }] }
 *
 * The result is what the field holds right after (for "drop": what was dropped). It doesn't prove
 * that the page accepted it: verify with getFormFiles() (name, size, type and hash of content of the files
 * in the form) and with what the page shows.
 *
 * Throws when: a file doesn't exist, selector matches nothing, and for "input" and "native" (what
 * the system dialog would not allow either): element is not a file input or is disabled, more files
 * are given for an input without multiple, type of a file doesn't match attribute accept of the input.
 */
export const uploadMethods = ["input", "drop", "native"] as const;

export type UploadMethod = (typeof uploadMethods)[number];

export type UploadFileSpec = string | { path: string; name?: string; type?: string };

export interface UploadFileOptions {
  method?: UploadMethod;
}

export interface UploadedFile {
  name: string;
  size: number;
  type: string;
}

export interface UploadFileResult {
  method: UploadMethod;
  files: UploadedFile[];
}

// raw bytes per request: as base64 it is about 64kb, with the code around still under 100kb limit of the server
const chunkSize = 48 * 1024;

// types of the most common files, the same the browser would give them. Unknown: application/octet-stream
const mimeTypes: Record<string, string> = {
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".xml": "application/xml",
  ".md": "text/markdown",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

interface LocalFile {
  path: string;
  name: string;
  type: string;
  size: number;
}

export async function uploadFile(
  tabId: string,
  selector: string,
  files: UploadFileSpec | UploadFileSpec[],
  { method = "input" }: UploadFileOptions = {},
): Promise<UploadFileResult> {
  if (!uploadMethods.includes(method)) {
    throw new Error(`uploadFile: unknown method >${method}<, available: ${uploadMethods.join(", ")}`);
  }

  const specs = Array.isArray(files) ? files : [files];

  const local: LocalFile[] = [];

  for (const spec of specs) {
    const file = await describeFile(spec, method);

    local.push(file);
  }

  // what the system dialog would not allow, we don't allow either
  if (method === "input" || method === "native") {
    const data = await execute(tabId, inspectInput, selector);

    const input = data as { error?: string; multiple: boolean; accept: string };

    if (input.error) {
      throw new Error(`uploadFile: ${input.error}, selector >${selector}<`);
    }

    if (local.length > 1 && !input.multiple) {
      throw new Error(`uploadFile: ${local.length} files given for an input without multiple, selector >${selector}<`);
    }

    for (const file of local) {
      if (!accepts(input.accept, file)) {
        throw new Error(
          `uploadFile: file >${file.name}< (${file.type}) doesn't match accept >${input.accept}< of the input, selector >${selector}<`,
        );
      }
    }
  }

  if (method === "native") {
    await setFileInput(
      tabId,
      selector,
      local.map((file) => file.path),
    );

    const data = await execute(tabId, readInput, selector);

    return { method, files: data as UploadedFile[] };
  }

  // content of the files is collected in the page under this key, piece by piece
  const key = `upload_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  for (const [index, file] of local.entries()) {
    const handle = await fs.open(file.path, "r");

    try {
      let position = 0;

      while (position < file.size) {
        const buffer = Buffer.alloc(Math.min(chunkSize, file.size - position));

        await handle.read(buffer, 0, buffer.length, position);

        await execute(tabId, storeChunk, key, index, buffer.toString("base64"));

        position += buffer.length;
      }
    } finally {
      await handle.close();
    }
  }

  const meta = local.map((file) => ({ name: file.name, type: file.type }));

  const data = await execute(tabId, applyFiles, selector, key, meta, method, { timeoutMs: 30_000 });

  const result = data as { error?: string; files?: UploadedFile[] };

  if (result?.error) {
    throw new Error(`uploadFile: ${result.error}, selector >${selector}<`);
  }

  return { method, files: result?.files ?? [] };
}

async function describeFile(spec: UploadFileSpec, method: UploadMethod): Promise<LocalFile> {
  const given = typeof spec === "string" ? { path: spec } : spec;

  if (!given || typeof given.path !== "string" || !given.path) {
    throw new Error(`uploadFile: file has to be a path or { path, name?, type? }, got: ${JSON.stringify(spec)}`);
  }

  if (method === "native" && (given.name || given.type)) {
    throw new Error(
      `uploadFile: name and type can't be given with method "native", the browser takes them from the file >${given.path}<`,
    );
  }

  const absolute = path.resolve(given.path);

  let size: number;

  try {
    const stat = await fs.stat(absolute);

    if (!stat.isFile()) {
      throw new Error("not a file");
    }

    size = stat.size;
  } catch (e: any) {
    throw new Error(`uploadFile: can't read file >${absolute}<: ${e?.message || e}`);
  }

  const name = given.name || path.basename(absolute);

  const extension = path.extname(name).toLowerCase();

  const type = given.type ?? mimeTypes[extension] ?? "application/octet-stream";

  return { path: absolute, name, type, size };
}

// The same rules the browser uses for attribute accept: ".ext", "image/*", "type/subtype", separated by commas
function accepts(accept: string, file: LocalFile): boolean {
  const tokens = accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0) {
    return true;
  }

  const name = file.name.toLowerCase();

  const type = file.type.toLowerCase();

  return tokens.some((token) => {
    if (token.startsWith(".")) {
      return name.endsWith(token);
    }

    if (token.endsWith("/*")) {
      return type.startsWith(token.slice(0, -1));
    }

    return type === token;
  });
}

async function setFileInput(tabId: string, selector: string, files: string[]): Promise<void> {
  const { PORT, connectHost } = getBridgeServerUrl();

  const url = `http://${connectHost}:${PORT}/set_file_input`;

  const response = await bridgeFetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tabId, selector, files }),
  });

  // server which doesn't have the endpoint answers POST with 404 or 405 (from its static files handler)
  if (response.status === 404 || response.status === 405) {
    throw new Error(
      `uploadFile: server doesn't know ${url}, restart it to load automation/lib/uploadServer.ts (method "native")`,
    );
  }

  let data: { success?: boolean; error?: string };

  try {
    data = await response.json();
  } catch (e: any) {
    throw new Error(`uploadFile: can't parse response from ${url} (status ${response.status}): ${e?.message}`);
  }

  if (!response.ok || !data.success) {
    throw new Error(`uploadFile: method "native" failed (status ${response.status}): ${data.error ?? JSON.stringify(data)}`);
  }
}

// Functions below are executed in the page: they are sent as source text, so they can't use anything from this module

function inspectInput(selector: string) {
  const element = document.querySelector(selector);

  if (!element) {
    return { error: "nothing matches selector" };
  }

  if (!(element instanceof HTMLInputElement) || element.type !== "file") {
    return { error: `element <${element.tagName.toLowerCase()}> is not <input type="file">` };
  }

  if (element.disabled) {
    return { error: "the input is disabled" };
  }

  return { multiple: element.multiple, accept: element.accept || "" };
}

function readInput(selector: string) {
  const element = document.querySelector(selector) as HTMLInputElement;

  return Array.from(element.files || []).map((file) => ({ name: file.name, size: file.size, type: file.type }));
}

function storeChunk(key: string, index: number, base64: string) {
  const w = window as any;

  if (!w.__os_browser_bridge_uploads) {
    w.__os_browser_bridge_uploads = {};
  }

  const store = w.__os_browser_bridge_uploads;

  if (!store[key]) {
    store[key] = [];
  }

  if (!store[key][index]) {
    store[key][index] = [];
  }

  const binary = atob(base64);

  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  store[key][index].push(bytes);

  return bytes.length;
}

function applyFiles(selector: string, key: string, meta: { name: string; type: string }[], method: string) {
  const w = window as any;

  const store = w.__os_browser_bridge_uploads || {};

  const chunks: Uint8Array[][] = store[key] || [];

  // content is not needed in the page anymore, no matter how this ends
  delete store[key];

  const element = document.querySelector(selector) as HTMLInputElement | null;

  if (!element) {
    return { error: "nothing matches selector" };
  }

  const transfer = new DataTransfer();

  meta.forEach((item, index) => {
    // file without content has no pieces at all
    const file = new File((chunks[index] || []) as BlobPart[], item.name, { type: item.type, lastModified: Date.now() });

    transfer.items.add(file);
  });

  const files = Array.from(transfer.files).map((file) => ({ name: file.name, size: file.size, type: file.type }));

  if (method === "drop") {
    const rect = element.getBoundingClientRect();

    const init = {
      bubbles: true,
      cancelable: true,
      composed: true,
      dataTransfer: transfer,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    };

    element.dispatchEvent(new DragEvent("dragenter", init));
    element.dispatchEvent(new DragEvent("dragover", init));
    element.dispatchEvent(new DragEvent("drop", init));

    return { files };
  }

  // files of an input can't be changed piece by piece, only replaced with another FileList
  element.files = transfer.files;

  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));

  return { files: Array.from(element.files || []).map((file) => ({ name: file.name, size: file.size, type: file.type })) };
}

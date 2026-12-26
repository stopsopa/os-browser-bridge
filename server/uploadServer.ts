import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

import { ensureUploadsDir, uploadsDir } from "./uploads.ts";

/**
 * Server side of file uploads in automation. The whole logic lives here, server/index.js only mounts it:
 *
 *   import uploadServer from "./uploadServer.ts";
 *
 *   uploadServer({ app, connectionRegistry, log });
 *
 * It adds two endpoints, each for a different need of automation/lib/uploadFile.ts and its examples (moved to project STOPSOPA__job-offers):
 *
 * 1. POST /automation/upload
 *    Accepts a posted form (multipart/form-data, what a browser sends for a form with files), saves
 *    every file in var/uploads and answers with what it received. It is the "server of the tested
 *    application" for our test pages: the final proof that a file put into a form by a script really
 *    arrives when the form is submitted.
 *
 *    curl -F "title=hello" -F "files=@README.md" http://127.0.0.1:4364/automation/upload | jq
 *    {
 *      "success": true,
 *      "fields": { "title": ["hello"] },
 *      "files": [{ "field": "files", "name": "README.md", "size": 1234, "type": "text/markdown",
 *                  "sha256": "ab12...", "savedAs": "README.md" }]
 *    }
 *
 *    File is saved under its own name (without directories), file with the same name is overwritten.
 *    The directory is created when missing and is never cleared here: scripts clean it (cleanUploads()).
 *
 * 2. POST /set_file_input      body: { tabId, selector, files: ["/absolute/path", ...], timeoutMs? }
 *    Asks the extension to attach files from the disk to <input type="file"> in the tab, with the
 *    debugger command DOM.setFileInputFiles: the way the browser itself does it after the user
 *    picks files in the system dialog (method "native" of uploadFile()). Code in the page can't do
 *    that, so it needs this round trip: server -> extension (event set_file_input) -> reply
 *    (event set_file_input_result).
 *
 *    curl -X POST -H "Content-Type: application/json" \
 *      -d '{"tabId":"browserId_xx_tabId_123","selector":"#file","files":["/tmp/a.txt"]}' \
 *      http://127.0.0.1:4364/set_file_input | jq
 *    { "success": true, "tabId": "browserId_xx_tabId_123" }
 *
 *    Paths have to be absolute and readable by the browser (the same machine).
 *    Needs the extension in version which knows event set_file_input, older one never replies
 *    and the request ends with timeout (504).
 */
export default function uploadServer(options: { app: any; connectionRegistry?: any; log?: (...args: unknown[]) => void }) {
  const { app, connectionRegistry, log } = options;

  const say = (...args: unknown[]) => {
    if (typeof log === "function") {
      log(...args);
    }
  };

  app.post("/automation/upload", async (req: any, res: any) => {
    res.setHeader("Access-Control-Allow-Origin", "*");

    const contentType = String(req.headers["content-type"] || "");

    if (!contentType.startsWith("multipart/form-data")) {
      return res.status(400).json({
        success: false,
        error: `Expected multipart/form-data, got content-type: ${contentType}`,
      });
    }

    try {
      await ensureUploadsDir();

      // multipart body is parsed by node.js itself: the request is wrapped in web Request, which knows formData()
      const request = new Request("http://localhost/automation/upload", {
        method: "POST",
        headers: { "content-type": contentType },
        body: Readable.toWeb(req) as any,
        duplex: "half",
      } as any);

      const form = await request.formData();

      const fields: Record<string, string[]> = {};

      const files: Record<string, unknown>[] = [];

      for (const [field, value] of form.entries()) {
        if (typeof value === "string") {
          if (!fields[field]) {
            fields[field] = [];
          }

          fields[field].push(value);

          continue;
        }

        // file field left empty in the form comes as a file without name and content
        if (!value.name && value.size === 0) {
          continue;
        }

        // only the name, never a path: nothing can be written outside of var/uploads
        const savedAs = path.basename(value.name) || "unnamed";

        const buffer = await value.arrayBuffer();

        const content = Buffer.from(buffer);

        await fs.writeFile(path.join(uploadsDir, savedAs), content);

        files.push({
          field,
          name: value.name,
          size: content.length,
          type: value.type,
          sha256: crypto.createHash("sha256").update(content).digest("hex"),
          savedAs,
        });
      }

      say(`[Upload] received ${files.length} file(s) to ${uploadsDir}:`, files.map((file) => file.savedAs).join(", "));

      res.json({ success: true, fields, files });
    } catch (e: any) {
      say("[Upload] error:", e?.message || e);

      res.status(500).json({ success: false, error: e?.message || String(e) });
    }
  });

  app.post("/set_file_input", async (req: any, res: any) => {
    res.setHeader("Access-Control-Allow-Origin", "*");

    const tabId = req.body?.tabId;
    const selector = req.body?.selector;
    const files = req.body?.files;
    const timeoutMs = parseInt(req.body?.timeoutMs ?? "10000", 10);

    if (!tabId) {
      return res.status(400).json({ success: false, error: "Missing required parameter: tabId" });
    }

    if (typeof selector !== "string" || !selector.trim()) {
      return res.status(400).json({ success: false, error: "Missing or empty required parameter: selector" });
    }

    const validFiles =
      Array.isArray(files) && files.every((file) => typeof file === "string" && path.isAbsolute(file));

    if (!validFiles) {
      return res.status(400).json({
        success: false,
        error: "Parameter files has to be a list of absolute paths",
      });
    }

    if (!connectionRegistry || connectionRegistry.size() === 0) {
      return res.status(503).json({
        success: false,
        error: "No browser extension connected to the server",
      });
    }

    const reqId = `set_file_input_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    say(`[Upload] set_file_input in tab ${tabId} (reqId: ${reqId}):`, selector, files);

    let timer: NodeJS.Timeout | null = null;
    let unsub: (() => void) | null = null;

    const cleanup = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (unsub) {
        unsub();
        unsub = null;
      }
    };

    unsub = connectionRegistry.on("set_file_input_result", (data: any) => {
      if (data?.payload?.reqId === reqId) {
        cleanup();

        const { success, error } = data.payload;

        if (success) {
          res.json({ success: true, tabId });
        } else {
          res.status(500).json({ success: false, error, tabId });
        }
      }
    });

    timer = setTimeout(() => {
      cleanup();

      res.status(504).json({
        success: false,
        error: `set_file_input timed out after ${timeoutMs}ms, is the extension reloaded in version which handles event set_file_input?`,
        tabId,
      });
    }, timeoutMs);

    connectionRegistry.broadcast({
      event: "set_file_input",
      payload: { reqId, tabId, selector, files },
      include: tabId,
    });
  });
}

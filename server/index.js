/**
 * Two modes available:
 * SOCKET=true node --watch --env-file=.env server/index.js --flag=osbridgeserver
 * node --watch --env-file=.env server/index.js --flag=osbridgeserver
 */

import { WebSocketServer } from "ws";
import express from "express";
import http from "http";
import path from "path";

import wakeup from "./tools/detect_wakeup_macos_log.js";
import mediaKeys from "./tools/detect_media_macos.js";
import modifierKeys from "./tools/detect_modifiers_macos.js";
import evalTool from "./tools/eval.js";
// file uploads of automation: whole logic is in that module, here it is only mounted
import uploadServer from "../automation/lib/uploadServer.ts";

import { fileURLToPath } from "url";

import serveIndex from "serve-index";

import {
  WebSocketConnectionRegistry,
  broadcast,
} from "./WebSocketConnectionRegistry.js";

import { isValidEventName } from "../extension/tools.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
const socket = typeof process.env.SOCKET !== "undefined";

function log(...args) {
  const time = new Date().toISOString().substring(0, 19).replace("T", " ");
  console.log(`[${time}]`, ...args);
}

const app = express();

app.use(express.json());

app.use(express.urlencoded({ extended: true }));

const server = http.createServer(app);

const web = path.join(__dirname, "public");

const extensionDir = path.join(__dirname, "..", "extension");

// Register API routes BEFORE static middleware
if (socket) {
  let wss = new WebSocketServer({ server });

  const connectionRegistry = new WebSocketConnectionRegistry();

  /**
   * Block registering/unregistering ws connections vvvvvvvvvvvvvvvvv
   */
  wss.on("connection", async (ws, req) => {
    const browserInfo = await connectionRegistry.add(ws, req);

    log(
      `${now()} Client connected with ID: ${browserInfo?.name}_${
        browserInfo?.browserId
      } (v${browserInfo?.version || "unknown"}), Total connections: ${connectionRegistry.size()}`,
    );

    ws.on("close", () => {
      connectionRegistry.remove(ws);

      log(
        `${now()} Client disconnected: ${browserInfo?.name}_${
          browserInfo?.browserId
        }, Total connections: ${connectionRegistry.size()}`,
      );
    });
  });
  /**
   * Block registering/unregistering ws connections ^^^^^^^^^^^^^^^^
   */

  /**
   * curl http://localhost:8080/allTabs | jq
   */
  app.get("/allTabs", async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");

    try {
      const data = await connectionRegistry.allTabs();

      res.json(data);
    } catch (e) {
      res.status(500).json({ error: e.message || String(e) });
    }
  });

  /**
   * Close a specific browser tab by its tab ID.
   * The background.js already handles the "close_tab" event via chrome.tabs.remove().
   *
   * curl -v -X POST "http://localhost:8080/close_tab/browserId_72785c1f_tabId_707556239" | jq
   */
  app.post("/close_tab/:tabId", async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");

    const tabId = req.params.tabId;

    if (!tabId) {
      return res.status(400).json({ success: false, error: "Missing required parameter: tabId" });
    }

    const reqId = `close_tab_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const timeoutMs = 5000;

    let timer = null;
    let unsub = null;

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

    const result = await new Promise((resolve) => {
      unsub = connectionRegistry.on("close_tab_result", (data) => {
        if (data?.payload?.reqId === reqId) {
          cleanup();
          resolve(data.payload);
        }
      });

      timer = setTimeout(() => {
        cleanup();
        resolve({ success: false, error: `close_tab timed out after ${timeoutMs}ms` });
      }, timeoutMs);

      connectionRegistry.broadcast({
        event: "close_tab",
        payload: { reqId, tabId },
      });
    });

    if (result.success) {
      res.json({ success: true, tabId });
    } else {
      res.status(500).json({ success: false, error: result.error, tabId });
    }
  });

  /**
   * Sends to all tabs, doesn't collect response
   * (you can specify tab id to send to specific tab)
   *
   * curl -v -X POST -H "Content-Type: application/json" -d '{"payload":{"def":"test"}}' "http://localhost:8080/just_broadcast?event=myevent" | jq
   * curl -v -X POST -H "Content-Type: application/json" -d '{"payload":{"def":"test"}}' "http://localhost:8080/just_broadcast?event=myevent&include=browserId_c08c4190_tabId_1817282704" | jq
   * curl -v -X POST -H "Content-Type: application/json" -d '{"payload":{"def":"test"}}' "http://localhost:8080/just_broadcast?event=myevent&delay=1000" | jq
   *
   * To send to particular tab:
   * curl -v -X POST -H "Content-Type: application/json" -d '{"payload":{"def":"test"}}' "http://localhost:8080/just_broadcast?event=myevent&include=1817280703" | jq
   */
  app.post("/just_broadcast", async (req, res) => {
    // tab will have format like
    //   "browserId_c08c4190_tabId_1817282704"
    // or list of these comma separated

    const { event, payload, include, exclude, delay } = {
      ...req.query,
      ...req.body,
    };

    if (!isValidEventName(event)) {
      return res.status(400).json({
        error: `invalid event name >${event}<, it has to be non empty string without whitespaces and without '::'`,
      });
    }

    if (include && exclude) {
      return res.status(400).json({
        error: "include and exclude cannot be used together",
      });
    }

    log(
      JSON.stringify(
        {
          endpoint: "/just_broadcast",
          event,
          payload: typeof payload,
          include,
          exclude,
          delay,
        },
        null,
        2,
      ),
    );

    connectionRegistry.broadcast({ event, payload, include, exclude, delay });

    res.json({ message: "Event sent" });
  });

  connectionRegistry.on("test_event", (data) => {
    const {
      event, // 'test_event'
      payload: { uniq, eventName }, // { message: "Hello from browser" }
      tab, // "browserId_dd596c87_tabId_1628889999"
      delay,
    } = data;

    connectionRegistry.broadcast({
      event: eventName,
      payload: { message: `Hello from server ${uniq}` },
    });

    log(`Event sent ${eventName} ${uniq}`);
  });

  connectionRegistry.on("fornodejs", (data) => {
    // WARNING: leave this debug here for demo purposes

    const {
      event, // 'fornodejs'
      payload, // { message: "Hello from browser" }
      tab, // "browserId_dd596c87_tabId_1628889999"
      delay,
    } = data;

    // figure out to send to one tab or to all tabs or to list or tabs
    // maybe I could inject with the event information about available tabs ...
    // but actually no: sending event back and just forwarding browserId:tabId will do
  });

  /**
   * Tab lifecycle events (onCreated, onRemoved, onUpdated, onActivated, onReplaced, onAttached)
   * are re-broadcasted to all tabs by WebSocketConnectionRegistry itself
   * (option enableTabsLifecycleEvents, true by default).
   * Don't re-broadcast them here again - each tab would receive every event twice.
   */

  wakeup({
    connectionRegistry,
    log,
  });

  mediaKeys({
    connectionRegistry,
    log,
  });

  modifierKeys({
    connectionRegistry,
    log,
  });

  evalTool({
    app,
    connectionRegistry,
    log,
  });

  uploadServer({
    app,
    connectionRegistry,
    log,
  });
} // Close the if (socket) block

// Configure static file serving options to disable caching
const staticOptions = {
  index: false, // stop automatically serve index.html if present. instead list content of directory
  maxAge: 0, // Disable caching
  etag: false, // Disable ETag generation
  lastModified: false, // Disable Last-Modified header
  setHeaders: (res, path, stat) => {
    // Set cache control headers to prevent any caching
    res.set(
      "Cache-Control",
      "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0",
    );
    res.set("Pragma", "no-cache");
    res.set("Expires", "0");
    res.set("Surrogate-Control", "no-store");
  },
};

// Serve static files first from 'public' directory, then fallback to 'extension' directory
app.use(
  express.static(web, staticOptions),
  express.static(extensionDir, staticOptions),
  serveIndex(web, {
    icons: true,
    view: "details",
    hidden: false, // Display hidden (dot) files. Defaults to false.
  }),
);

// WebSocket setup and routes are now registered earlier, before static middleware

server.listen(PORT, HOST, () => {
  // print also pid of this process
  // also don't just print the pid
  // print the command to copy paste into the terminal to see details about this pid
  console.log(`
Server listening on: 
    🌎 http://${HOST}:${PORT}

    with chrome extension use ws://${HOST}:${PORT}

    to see details about this process, run:
      ps -p ${process.pid} -o command=

      ps -p ${process.pid} -f

    Node.js version: ${process.version}

    launched ${socket ? "with WebSocket" : "without WebSocket"}

`);
});

function now() {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

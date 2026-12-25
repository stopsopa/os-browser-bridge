import {
  splitOnce,
  normalizeListToArray,
  stringToIncludeExclude,
  enrichTab,
  isValidEventName,
} from "./tools.js";

let connected = false;

/**
 * Debug logs (everything printed through log()) are off by default.
 * The switch is kept in chrome.storage.local under key "debug".
 *
 * To turn it on / off run in the console of the service worker
 * (chrome://extensions/ -> this extension -> "Inspect views: service worker"):
 *
 *   chrome.storage.local.set({ debug: true });
 *   chrome.storage.local.set({ debug: false });
 *
 * No reload needed (see chrome.storage.onChanged listener below). More in README.md
 * Errors (error()) are printed always.
 */
let debug = false;

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.debug) {
    debug = changes.debug.newValue === true;
    console.log("background.js", "debug logs:", debug ? "on" : "off");
  }
});
function error() {
  console.error("background.js", ...arguments);
}

/**
 * To see those : https://i.imgur.com/Klg5HfW.png
 * also use
 *   debugger; in here - that will stop in the debugger you open using insturction above
 */
function log() {
  if (debug) {
    console.log("background.js", ...arguments);
  }
}

function emitForContentJs(...args) {
  return chrome.tabs.sendMessage(...args);
}

// Configuration from storage
let WS_SERVER_URL = ""; // No default URL - must be set by user
let connectionEnabled = false; // Default to disabled until user configures URL

let ws = null;
let reconnectTimer = null; // stores the id returned by setTimeout
let reconnectAttempts = 0;
const MAX_RECONNECT_DELAY = 5000; // Maximum delay of 5 seconds

// Store detected browser name globally so it can be reused on reconnects
let browserName = "Unknown",
  browserId = "Unknown",
  browserInfo = {};

// Function to update extension icon based on connection state
function updateIcon(state) {
  const iconPaths = {
    disabled: {
      16: "icons/icon-gray-16.png",
      32: "icons/icon-gray-32.png",
      48: "icons/icon-gray-48.png",
      128: "icons/icon-gray-128.png",
    },
    connected: {
      16: "icons/icon-connected-16.png",
      32: "icons/icon-connected-32.png",
      48: "icons/icon-connected-48.png",
      128: "icons/icon-connected-128.png",
    },
    disconnected: {
      16: "icons/icon-disconnected-16.png",
      32: "icons/icon-disconnected-32.png",
      48: "icons/icon-disconnected-48.png",
      128: "icons/icon-disconnected-128.png",
    },
    connecting: {
      16: "icons/icon-connecting-16.png",
      32: "icons/icon-connecting-32.png",
      48: "icons/icon-connecting-48.png",
      128: "icons/icon-connecting-128.png",
    },
  };

  const icons = iconPaths[state] || iconPaths.disabled;
  chrome.action.setIcon({ path: icons });
}

// Load settings from storage
async function loadSettings() {
  try {
    const settings = await chrome.storage.local.get([
      "serverUrl",
      "connectionEnabled",
      "debug",
    ]);
    debug = settings.debug === true;
    WS_SERVER_URL = settings.serverUrl || "";
    // Only enable connection if we have a URL and it's explicitly enabled
    connectionEnabled =
      !!settings.serverUrl && settings.connectionEnabled === true;
    log("Settings loaded:", { WS_SERVER_URL, connectionEnabled });
    return { WS_SERVER_URL, connectionEnabled };
  } catch (err) {
    error("Error loading settings:", err);
    return { WS_SERVER_URL, connectionEnabled };
  }
}

/**
 * Detect browser identity and load settings, then initiate the first connection.
 * Runs once per service worker start.
 *
 * Every handler which depends on browserId, browserInfo or settings waits for this promise first
 * (see chrome.runtime.onMessage and chrome.tabs listeners below).
 */
const initDone = (async () => {
  try {
    browserId = await generateUniqueId();
  } catch (_) {
    // keep default "Unknown" on failure
  }

  try {
    browserName = await detectBrowserName();
  } catch (_) {
    // keep default "Unknown" on failure
  }

  try {
    browserInfo = await getBrowserInfo();
  } catch (_) {
    // keep default "Unknown" on failure
  }

  // Load settings before connecting
  await loadSettings();

  // Only connect if enabled
  if (connectionEnabled) {
    // Set initial icon state based on connection enabled setting
    updateIcon("disconnected");
    connectWebSocket();
  } else {
    updateIcon("disabled");
  }
})();

// true only when current socket can be used for sending
function isSocketOpen() {
  return Boolean(ws) && ws.readyState === WebSocket.OPEN;
}

// Status object consumed by popup.js (reply for get_popup_status and update_settings)
function getPopupStatus() {
  return {
    connectionEnabled,
    isConnected: connected,
    connectionState: ws
      ? ws.readyState === WebSocket.CONNECTING
        ? "connecting"
        : ws.readyState === WebSocket.OPEN
          ? "connected"
          : "disconnected"
      : "disconnected",
    serverUrl: WS_SERVER_URL,
    reconnectAttempts,
  };
}

// Pushes current status to the popup (if it is open) - popup.js listens for "status_update"
function notifyPopup() {
  chrome.runtime
    .sendMessage({ type: "status_update", ...getPopupStatus() })
    .catch(() => {}); // Ignore errors if popup is not open
}

/**
 * Forwards event emitted in the browser tab to node.js server,
 * enriched with information about the tab it is coming from.
 */
function forwardToNode(message, tabId) {
  message.tab = tabId;
  if (typeof message?.payload === "undefined") {
    message.payload = {};
  }
  message.payload.tabId = tabId;
  message.payload.connected = connected;
  // message:
  //   event: "identify_tab"
  //   tab: "browserId_c08c4190_tabId_1817282704"
  //   type:"transport_from_content_js_to_background_js"

  sendToNode(message);
}

/**
 * Handlers of messages incomming from content.js and popup.js (chrome.runtime.sendMessage).
 * key is message.type
 *
 * Each handler gets (message, sender) and returns the reply (or promise of the reply).
 * Returned value is passed to sendResponse() by the single listener registered below,
 * so handlers should NOT call sendResponse themselves.
 * Returning undefined is fine - means "nothing to reply".
 *
 * WARNING: this table is used by ONE listener registered ONCE at the top level of this script.
 * Don't register chrome.* listeners inside connectWebSocket() - it is called on every reconnect
 * and that would add another copy of each listener every time.
 */
const messageHandlers = {
  ping: () => {
    return { type: "pong" };
  },
  // Handle popup status request
  get_popup_status: () => {
    return getPopupStatus();
  },
  // Handle settings update from popup
  update_settings: async (message) => {
    try {
      const oldEnabled = connectionEnabled;
      const oldUrl = WS_SERVER_URL;

      // Update settings
      // empty string is valid value here - that is how the URL is cleared (not a string means "keep current one")
      WS_SERVER_URL =
        typeof message.serverUrl === "string"
          ? message.serverUrl.trim()
          : WS_SERVER_URL;
      // no URL - nothing to connect to
      connectionEnabled =
        Boolean(WS_SERVER_URL) && message.connectionEnabled === true;

      // Save settings to storage
      await chrome.storage.local.set({
        serverUrl: WS_SERVER_URL,
        connectionEnabled: connectionEnabled,
      });

      // If connection settings changed
      if (oldEnabled !== connectionEnabled || oldUrl !== WS_SERVER_URL) {
        if (connectionEnabled) {
          // Reconnect with new settings
          disconnectWebSocket();
          connectWebSocket();
        } else {
          // Disconnect if disabled
          disconnectWebSocket();
          updateIcon("disabled");
        }
      }

      // Send current status back
      return getPopupStatus();
    } catch (err) {
      error("Error updating settings:", err);
      return { error: err.message };
    }
  },
  // Provide current connection status immediately upon request from content script
  get_connection_status: (message, sender) => {
    const tab = sender?.tab || {};
    const tabId = `browserId_${browserId}_tabId_${tab?.id}`;

    return {
      type: "os_browser_bridge_connection_status",
      isConnected: connected,
      details: { state: connected ? "connected" : "disconnected" },
      timestamp: Date.now(),
      tabId,
    };
  },
  /**
   * Events emitted by the page (CustomEvent "os_browser_bridge") and forwarded here by content.js
   *
   * close_this_tab, identify_tab, create_new_private_tab - handled here, work also when not connected to the server
   * other_tabs:*  - connected: goes to the server which broadcasts it to all other tabs in all browsers
   *               - not connected: goes directly to other tabs of this browser only
   * anything else - goes to the server (dropped with warning when not connected)
   */
  transport_from_content_js_to_background_js: async (message, sender) => {
    try {
      const tab = sender?.tab || "";

      const tabId = `browserId_${browserId}_tabId_${tab?.id}`;

      // log("incomming from content.js", message);

      // event name becomes part of the "event::tabFilter::json" message, wrong name would break it
      if (!isValidEventName(message?.event)) {
        console.warn("[OS-Bridge] invalid event name, event dropped:", message?.event);
        return;
      }

      switch (true) {
        case message?.event === "close_this_tab": {
          await chrome.tabs.remove(tab.id);
          return;
        }
        case message?.event === "create_new_private_tab": {
          let reply;
          try {
            const url = message?.payload?.url;
            const createData = { incognito: true };
            if (url) {
              createData.url = url;
            }
            const newWin = await chrome.windows.create(createData);
            const newTab = newWin?.tabs?.[0] || (await chrome.tabs.query({ windowId: newWin.id }))[0];
            const newTabId = `browserId_${browserId}_tabId_${newTab.id}`;
            newTab.tab = newTabId;
            reply = {
              event: "os_browser_bridge_create_new_private_tab",
              detail: {
                tabId: newTabId,
                numericTabId: newTab.id,
                tab: newTab,
                windowId: newWin.id,
                ...message?.payload,
              },
            };
          } catch (e) {
            error("Failed to create new private tab:", e);
            reply = {
              event: "os_browser_bridge_create_new_private_tab",
              detail: {
                error: e?.message || String(e),
                ...message?.payload,
              },
            };
          }

          // server is also informed about this event (the same as before, when it was falling to default: case)
          if (isSocketOpen()) {
            forwardToNode(message, tabId);
          }

          return reply;
        }
        case message?.event === "identify_tab": {
          // log("reply", reply);
          /**
           * I can send string or object at any shape.
           * It will be transported to content.js as such.
           * But I want to stick to the convention of passing object with event and detail properties.
           */
          return {
            event: "os_browser_bridge_identify_tab",
            detail: { tabId, ...message?.payload, connected },
          };
        }
        case message?.event?.startsWith("other_tabs:"): {
          if (isSocketOpen()) {
            forwardToNode(message, tabId);
          } else {
            const reply = {
              event: message?.event,
              detail: { tabId, ...message?.payload /* xx001 */, connected }, // xx002
            };

            broadcastToTabs(reply, [], [tab?.id]);
          }

          return;
        }
        default: {
          if (isSocketOpen()) {
            forwardToNode(message, tabId);
          } else {
            console.warn("WebSocket not connected, cannot forward event to server");
          }

          return;
        }
      }
    } catch (e) {
      error("Failed to forward event to node server:", e);
    }
  },
};

/**
 * The ONLY chrome.runtime.onMessage listener in this script.
 * Registered synchronously at the top level - Chrome requires that for service workers,
 * otherwise message which woke up the worker might arrive before listener exists and get lost.
 *
 * Returns true to keep the channel open, because reply is always sent asynchronously (after initDone).
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = messageHandlers[message?.type];

  if (handler) {
    initDone
      .then(() => handler(message, sender))
      .then(sendResponse)
      .catch((e) => {
        error("message handler failed:", message?.type, e);
        sendResponse();
      });

    return true;
  }

  log("event not handled", message?.type);
});

function scheduleReconnect() {
  if (!connectionEnabled) {
    // Don't reconnect if connection is disabled
    return;
  }

  if (reconnectTimer != null) {
    // a reconnection attempt is already scheduled
    return;
  }

  // Immediate retry on the first disconnect, exponential back-off afterwards
  const delay =
    reconnectAttempts === 0
      ? 0
      : Math.min(
          1000 * Math.pow(2, reconnectAttempts - 1),
          MAX_RECONNECT_DELAY,
        );
  reconnectAttempts++;

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectWebSocket();
  }, delay);
}

/**
 * Detaches current socket and closes it.
 *
 * All handlers of the socket (open, message, close) start with check "if (socket !== ws) return;"
 * so once we set ws = null here they turn into no-ops.
 * That is important because 'close' event of the socket we close here is delivered LATER (asynchronously)
 * and without that check it would report "disconnected" and schedule reconnect
 * which would then kill the new healthy socket - and so on in the loop.
 */
function cleanupWebSocket() {
  if (!ws) return;

  const socket = ws;

  ws = null;

  if (
    socket.readyState === WebSocket.OPEN ||
    socket.readyState === WebSocket.CONNECTING
  ) {
    try {
      socket.close();
    } catch (_) {
      // ignore errors while closing
    }
  }
}

// Function to disconnect WebSocket and clear reconnect timers
function disconnectWebSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  cleanupWebSocket();
  connected = false;
  reconnectAttempts = 0;
  broadcastConnectionStatus(false, { state: "disconnected" });
  // Update icon based on whether connection is enabled or not
  updateIcon(connectionEnabled ? "disconnected" : "disabled");
  notifyPopup();
}

/**
 * Sends message to all given tabs in parallel, so one slow or frozen tab doesn't delay the others.
 *
 * buildMessage(tab) returns the message for given tab
 * label is used only in logs
 */
async function sendToTabs(tabs, buildMessage, label) {
  await Promise.allSettled(
    tabs.map(async (tab) => {
      try {
        await emitForContentJs(tab.id, buildMessage(tab));
      } catch (e) {
        if (
          e?.message?.includes(
            "Could not establish connection. Receiving end does not exist.",
          )
        ) {
          // this will trigger for example for page chrome://extensions/ where content.js is not active
          log(
            `Content script not active in tab ${tab.id} (${tab.url || "unknown url"}). Skipping ${label}.`,
          );
        } else {
          error(`Error sending ${label} to tab ${tab.id}:`, e);
        }
      }
    }),
  );
}

/**
 * Forwards event to the tabs of this browser.
 *
 * includeTabs - when not empty: only to these tabs
 * excludeTabs - when not empty: to all tabs except these
 * both empty  - to all tabs
 * Tab on the list can be given as long id "browserId_c08c4190_tabId_1817282704" or short one "1817282704"
 */
async function broadcastToTabs(payload, includeTabs, excludeTabs) {
  // https://developer.chrome.com/docs/extensions/reference/api/tabs
  try {
    includeTabs = normalizeListToArray(includeTabs);

    excludeTabs = normalizeListToArray(excludeTabs);

    if (includeTabs.length > 0 && excludeTabs.length > 0) {
      throw new Error("tabs and excludeTabs cannot be used together");
    }

    const list = await chrome.tabs.query({});

    const longId = (tab) => `browserId_${browserId}_tabId_${tab.id}`;

    const isOnList = (tabs, tab) =>
      tabs.includes(longId(tab)) || tabs.includes(String(tab.id));

    const targets = list.filter((tab) => {
      switch (true) {
        case includeTabs.length > 0:
          return isOnList(includeTabs, tab);
        case excludeTabs.length > 0:
          return !isOnList(excludeTabs, tab);
        default:
          return true;
      }
    });

    await sendToTabs(
      targets,
      (tab) => ({
        type: "os_browser_bridge_event_background_script_to_content_script",
        payload, // .detail xx002
        tabId: longId(tab),
      }),
      "message",
    );
  } catch (e) {
    error("Error querying tabs:", e);
  }
}

// Informs all tabs of this browser about the state of connection with the server
async function broadcastConnectionStatus(isConnected, details = {}) {
  connected = isConnected;
  try {
    const tabs = await chrome.tabs.query({});

    await sendToTabs(
      tabs,
      (tab) => ({
        type: "os_browser_bridge_connection_status",
        isConnected,
        details,
        timestamp: Date.now(),
        tabId: `browserId_${browserId}_tabId_${tab.id}`,
      }),
      "connection status message",
    );
  } catch (e) {
    error("Error querying tabs for connection status broadcast:", e);
  }
}

// Sends data to node.js server through current socket (if it is open)
function sendToNode(data) {
  if (isSocketOpen()) {
    log("[OS-Bridge] sendToNode ->", data);
    ws.send(JSON.stringify(data));
  } else {
    console.warn("[OS-Bridge] sendToNode failed: ws not open, readyState:", ws?.readyState);
  }
}

/**
 * Attaches files from the disk to <input type="file"> in the tab, the way the browser does it after
 * the user picks files in the system dialog (debugger command DOM.setFileInputFiles).
 * Code in the page can't do that, it is why this goes through the debugger.
 * The browser itself sends input and change events to the page.
 *
 * files - list of absolute paths, empty list removes chosen files
 */
async function setFileInputViaDebugger(tabId, selector, files) {
  const target = { tabId };

  await chrome.debugger.attach(target, "1.3");

  try {
    // reference to the element (objectId), not its value
    const found = await chrome.debugger.sendCommand(target, "Runtime.evaluate", {
      expression: `document.querySelector(${JSON.stringify(selector)})`,
      returnByValue: false,
    });

    if (found?.exceptionDetails) {
      throw new Error(`invalid selector >${selector}<`);
    }

    const objectId = found?.result?.objectId;

    if (!objectId) {
      throw new Error(`nothing matches selector >${selector}<`);
    }

    await chrome.debugger.sendCommand(target, "DOM.setFileInputFiles", { files, objectId });
  } finally {
    try {
      await chrome.debugger.detach(target);
    } catch (e) {}
  }
}

function evaluateViaDebugger(tabId, code) {
  // Wrap expression so the result is always JSON-serialized as a string.
  // This guarantees complex objects (including those returned from async
  // functions) survive the CDP returnByValue boundary intact.
  const wrapped = `(async () => JSON.stringify(await (async () => { return (${code}); })()))()`;

  return new Promise((resolve, reject) => {
    const target = { tabId };
    chrome.debugger.attach(target, "1.3", () => {
      const attachErr = chrome.runtime.lastError;
      if (attachErr) {
        return reject(new Error(attachErr.message));
      }

      chrome.debugger.sendCommand(
        target,
        "Runtime.evaluate",
        {
          expression: wrapped,
          returnByValue: true,
          awaitPromise: true,
        },
        (evalResponse) => {
          const sendErr = chrome.runtime.lastError;
          chrome.debugger.detach(target, () => {});

          if (sendErr) {
            return reject(new Error(sendErr.message));
          }

          if (evalResponse?.exceptionDetails) {
            const ex = evalResponse.exceptionDetails;
            const desc =
              ex.exception?.description ||
              ex.text ||
              "Unknown evaluation error";
            const lineInfo = ex.lineNumber !== undefined ? ` at line ${ex.lineNumber}:${ex.columnNumber}` : "";
            const fullMsg = `CDP evaluation failed: ${desc}${lineInfo}`;
            error("[OS-Bridge] evaluateViaDebugger exceptionDetails:", ex);
            return reject(new Error(fullMsg));
          }

          // result.value is a JSON string — parse it back to the real value
          const raw = evalResponse?.result?.value;
          try {
            resolve(raw !== undefined ? JSON.parse(raw) : undefined);
          } catch (_) {
            resolve(raw); // fallback: return as-is if not valid JSON
          }
        },
      );
    });
  });
}

/**
 * Server sends control events (eval, close_tab, set_file_input) to ALL connected browsers.
 * This one tells if given tab id is explicitly addressed to some other browser.
 * In that case this browser should do nothing and send no reply to the server.
 *
 * isTabOfOtherBrowser("browserId_aaaa_tabId_123")  -> true when our browserId is not "aaaa"
 * isTabOfOtherBrowser("browserId_aaaa_tabId_123")  -> false when our browserId is "aaaa"
 * isTabOfOtherBrowser("123")                       -> false (short id carries no browser, handled as before)
 * isTabOfOtherBrowser(123)                         -> false
 */
function isTabOfOtherBrowser(targetTab) {
  const match = String(targetTab).match(/^browserId_(.+)_tabId_\d+$/);

  if (match) {
    return match[1] !== browserId;
  }

  return false;
}

/**
 * Special (control) events incomming from node.js server which are handled here in background.js
 * and are NOT forwarded to the tabs. Value returned from the handler is sent back to node.js
 */
// after some thoughts it seems that this method is only useful for allTabs special event
// because there is no other scenario where after event from node
// it makes sens to respond immediately back to node.js
const events = {
  close_tab: async (detail, { tab, include }) => {
    const targetTab = detail?.tabId || tab || include?.[0];

    // not our tab - stay silent, the browser which owns that tab will reply
    if (isTabOfOtherBrowser(targetTab)) {
      return;
    }

    let numericTabId = Number(targetTab);
    if (isNaN(numericTabId) && typeof targetTab === "string") {
      const match = targetTab.match(/tabId_(\d+)/);
      if (match) {
        numericTabId = Number(match[1]);
      }
    }

    if (!numericTabId || isNaN(numericTabId)) {
      return {
        event: "close_tab_result",
        payload: {
          reqId: detail?.reqId,
          tabId: targetTab,
          success: false,
          error: `Invalid tab ID: ${targetTab}`,
        },
      };
    }

    try {
      await chrome.tabs.remove(numericTabId);
      return {
        event: "close_tab_result",
        payload: {
          reqId: detail?.reqId,
          tabId: targetTab,
          success: true,
        },
      };
    } catch (err) {
      return {
        event: "close_tab_result",
        payload: {
          reqId: detail?.reqId,
          tabId: targetTab,
          success: false,
          error: err?.message || String(err),
        },
      };
    }
  },
  allTabs: async (detail) => {
    const tabs = await chrome.tabs.query({});

    return {
      event: "allTabs",
      // reqId is sent back so the server can match this reply with its request
      payload: { browserInfo, tabs, reqId: detail?.reqId },
    };
  },
  set_file_input: async (detail, { tab, include }) => {
    const { reqId, selector, files, tabId: rawTabId } = detail || {};
    const targetTab = rawTabId || tab || include?.[0];

    // not our tab - stay silent, the browser which owns that tab will reply
    if (isTabOfOtherBrowser(targetTab)) {
      return;
    }

    let numericTabId = Number(targetTab);
    if (isNaN(numericTabId) && typeof targetTab === "string") {
      const match = targetTab.match(/tabId_(\d+)/);
      if (match) {
        numericTabId = Number(match[1]);
      }
    }

    if (!numericTabId || isNaN(numericTabId)) {
      return {
        event: "set_file_input_result",
        payload: {
          reqId,
          tabId: targetTab,
          success: false,
          error: `Invalid tab ID: ${targetTab}`,
        },
      };
    }

    try {
      log(`[OS-Bridge] Executing set_file_input via debugger in tab ${numericTabId}:`, selector, files);
      await setFileInputViaDebugger(numericTabId, selector, Array.isArray(files) ? files : []);
      return {
        event: "set_file_input_result",
        payload: {
          reqId,
          tabId: targetTab,
          success: true,
        },
      };
    } catch (err) {
      return {
        event: "set_file_input_result",
        payload: {
          reqId,
          tabId: targetTab,
          success: false,
          error: err?.message || String(err),
        },
      };
    }
  },
  eval: async (detail, { tab, include }) => {
    const { reqId, code, tabId: rawTabId } = detail || {};
    const targetTab = rawTabId || tab || include?.[0];

    // not our tab - stay silent, the browser which owns that tab will reply
    if (isTabOfOtherBrowser(targetTab)) {
      return;
    }

    let numericTabId = Number(targetTab);
    if (isNaN(numericTabId) && typeof targetTab === "string") {
      const match = targetTab.match(/tabId_(\d+)/);
      if (match) {
        numericTabId = Number(match[1]);
      }
    }

    if (!numericTabId || isNaN(numericTabId)) {
      return {
        event: "eval_result",
        payload: {
          reqId,
          tabId: targetTab,
          success: false,
          error: `Invalid tab ID: ${targetTab}`,
        },
      };
    }

    try {
      await chrome.tabs.get(numericTabId);
    } catch (err) {
      return {
        event: "eval_result",
        payload: {
          reqId,
          tabId: targetTab,
          success: false,
          error: `Tab ${numericTabId} not found: ${err?.message || String(err)}`,
        },
      };
    }

    try {
      log(
        `[OS-Bridge] Executing eval via debugger in tab ${numericTabId}:`,
        code,
      );
      const result = await evaluateViaDebugger(numericTabId, code);
      return {
        event: "eval_result",
        payload: {
          reqId,
          tabId: targetTab,
          success: true,
          result,
        },
      };
    } catch (err) {
      return {
        event: "eval_result",
        payload: {
          reqId,
          tabId: targetTab,
          success: false,
          error: err?.message || String(err),
        },
      };
    }
  },
};

/**
 * Creates new socket and binds its handlers. Called on start, on every reconnect and on settings change.
 *
 * WARNING: only handlers of the socket itself can be bound in here.
 * chrome.* listeners have to be registered once at the top level of this script.
 *
 * Each socket handler starts with "if (socket !== ws) return;" - see comment above cleanupWebSocket()
 */
async function connectWebSocket() {
  // Don't connect if disabled or no URL configured
  if (!connectionEnabled || !WS_SERVER_URL) {
    updateIcon("disabled");
    return;
  }

  // Always clean up any previous socket before starting a new one
  cleanupWebSocket();

  try {
    // Emit connecting status and update icon
    broadcastConnectionStatus(false, {
      state: "connecting",
      reconnectAttempts,
    });
    updateIcon("connecting");

    const encodedBrowserInfo = base64EncodeUtf8(
      JSON.stringify(browserInfo || null),
    );

    const socket = new WebSocket(`${WS_SERVER_URL}?browser=${encodedBrowserInfo}`);

    ws = socket;

    // popup (if open) shows "Connecting to ..."
    notifyPopup();

    socket.addEventListener("open", () => {
      if (socket !== ws) return;

      reconnectAttempts = 0; // Reset reconnect attempts on successful connection
      // Emit connected status and update icon
      broadcastConnectionStatus(true, {
        state: "connected",
        reconnectAttempts: 0,
      });
      updateIcon("connected");
      // Notify popup if it's open
      notifyPopup();
    });

    /**
     * Messages incomming from node.js server
     */
    socket.addEventListener("message", async (e) => {
      if (socket !== ws) return;

      let event, tab, rawJson;
      try {
        ({ event, tab, rawJson } = splitOnce(e.data));
      } catch (err) {
        // not in "event::tabFilter::json" format - nothing we can do with it
        error("Malformed message from the server, dropped:", err);
        return;
      }

      let decodedFromJson = null;
      try {
        decodedFromJson = JSON.parse(rawJson);
      } catch (e) {
        error("Error parsing JSON string:", e);
      }

      const { include, exclude } = stringToIncludeExclude(tab);

      // If the server requests the list of all tab IDs, respond with them instead of / in addition to broadcasting.
      if (events[event]) {
        try {
          log("[OS-Bridge] Handling event:", event, decodedFromJson?.detail);
          const data = await events[event](decodedFromJson?.detail, {
            tab,
            include,
            exclude,
          });

          if (data) {
            sendToNode(data);
          }
        } catch (e) {
          console.error("[OS-Bridge] Error executing event", event, e);
          // reply with the result event matching the event which failed
          const resultEvents = {
            eval: "eval_result",
            close_tab: "close_tab_result",
            allTabs: "allTabs",
          };
          sendToNode({
            event: resultEvents[event] || `${event}_result`,
            payload: {
              reqId: decodedFromJson?.detail?.reqId,
              tabId: tab,
              success: false,
              error: e?.message || String(e),
              // server expects these two in every allTabs reply
              ...(event === "allTabs" ? { browserInfo, tabs: [] } : {}),
            },
          });
        }
        // Do **not** broadcast this special control message to content scripts.
        return;
      }

      // Default behaviour – forward whatever came from the server to the tabs
      broadcastToTabs(decodedFromJson, include, exclude);
    });

    socket.addEventListener("close", (event) => {
      if (socket !== ws) return;

      // Emit disconnected status and update icon
      broadcastConnectionStatus(false, {
        state: "disconnected",
        reconnectAttempts,
        code: event.code,
        reason: event.reason,
      });
      updateIcon(connectionEnabled ? "disconnected" : "disabled");
      // Notify popup if it's open
      notifyPopup();
      scheduleReconnect();
    });

    // socket.addEventListener("error", (error) => {
    //   log("WebSocket error occurred. Scheduling reconnect...");
    //   // Don't emit error status here as 'close' event will also fire and emit disconnected status
    //   // Don't call scheduleReconnect here as 'close' event will also fire
    // });
  } catch (e) {
    // Emit connection failed status and update icon
    broadcastConnectionStatus(false, {
      state: "connection_failed",
      reconnectAttempts,
      error: e.message || "Failed to create WebSocket",
    });
    updateIcon(connectionEnabled ? "disconnected" : "disabled");
    scheduleReconnect();
  }
}

///////////////////////////////
//  Bind tab change events  //
///////////////////////////////

/**
 * Creates listener for given chrome.tabs event which sends information about the tab to node.js server.
 * Registered once at the top level (not per connection) - it always uses current socket.
 */
const sendSingleTabUpdate = (tabEvent) => {
  return async (...args) => {
    try {
      // browserInfo has to be ready
      await initDone;

      // Send only if socket is open
      if (isSocketOpen()) {
        let tab; // The single tab that triggered the event

        switch (tabEvent) {
          case "onCreated":
            // New tab was created - tab object is provided directly
            [tab] = args;
            break;

          case "onUpdated":
            // Tab was updated (e.g., navigated to different page)
            // Args: (tabId, changeInfo, tab)
            [, , tab] = args; // 3rd argument is the full tab object
            break;

          case "onActivated":
            // Tab became active (user switched to it)
            // Args: (activeInfo) where activeInfo = { tabId, windowId }
            const [{ tabId }] = args;
            tab = await chrome.tabs.get(tabId);
            break;

          case "onRemoved":
            // Tab was closed - no tab object exists anymore
            // Args: (tabId, removeInfo)
            const [removedTabId] = args;
            tab = { id: removedTabId, removed: true };
            break;

          case "onAttached":
            // Tab was attached to a window (e.g., dragged between windows)
            // Args: (tabId, attachInfo)
            const [attachedTabId] = args;
            tab = await chrome.tabs.get(attachedTabId);
            break;

          case "onReplaced":
            // Tab was replaced with another tab (rare, e.g., tab prerendering)
            // Args: (addedTabId, removedTabId)
            const [replacedTabId] = args;
            tab = await chrome.tabs.get(replacedTabId);
            break;
        }

        sendToNode({
          event: tabEvent,
          payload: { browserInfo, tab: enrichTab(tab, browserInfo) },
        });
      }
    } catch (e) {
      error("Failed to send tab update to server", e);
    }
  };
};

// List of tab-related Chrome events we want to monitor
// const tabEvents = ["onCreated", "onRemoved", "onUpdated", "onActivated", "onReplaced", "onAttached"];
const tabEvents = [
  "onCreated",
  "onRemoved",
  "onUpdated",
  "onActivated",
  "onReplaced",
  "onAttached",
];

tabEvents.forEach((tabEvent) =>
  chrome.tabs[tabEvent].addListener(sendSingleTabUpdate(tabEvent)),
);

///////////////////////////////
//  End tab change bindings  //
///////////////////////////////

// Initial connection
// connectWebSocket(); // This line is now handled by the async IIFE above

// Utility to (re)inject the content script into all existing tabs. This is
// necessary because when the extension gets reloaded the static
// `content_scripts` specified in the manifest are NOT automatically
// reinjected into already-open tabs.
async function injectContentScriptIntoAllTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"],
        });
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["main-world-bridge.js"],
          world: "MAIN",
        });
      } catch (e) {
        // It's normal to get errors for restricted URLs (e.g. chrome://) or
        // tabs where the script has already been injected – ignore them.
        if (
          !(
            e?.message?.includes("Cannot access a chrome:// URL") ||
            e?.message?.includes("The extensions gallery cannot be scripted")
          )
        ) {
          console.warn(
            `Failed to inject content script into tab ${tab.id}:`,
            e,
          );
        }
      }
    }
  } catch (e) {
    error("Error querying tabs for script injection:", e);
  }
}

// Reinjection on extension install/update.
chrome.runtime.onInstalled.addListener(() => {
  injectContentScriptIntoAllTabs();
});

// Reinjection when the service worker starts up (e.g. after a reload).
injectContentScriptIntoAllTabs();

/**
 * Observe how often ws connections are closing
 * Browser seems to interrupt the background process for background.js after 3 minutes
 * 3 minutes after reloading chrome extension
 * after 3 minute it will stop for 30 seconds and run for 30 and over and over again
 * 2025-09-05 01:59:33 Client disconnected: Chrome_::1:52549, Total connections: 2
 * 2025-09-05 01:59:33 Client disconnected: Chromium_::1:52548, Total connections: 1
 * 2025-09-05 01:59:33 Client disconnected: Brave_::1:52547, Total connections: 0
 * 2025-09-05 02:00:03 Client connected with ID: Chrome_::1:52814, Total connections: 1
 * 2025-09-05 02:00:03 Client connected with ID: Chromium_::1:52815, Total connections: 2
 * 2025-09-05 02:00:03 Client connected with ID: Brave_::1:52816, Total connections: 3
 * 2025-09-05 02:00:33 Client disconnected: Chrome_::1:52814, Total connections: 2
 * 2025-09-05 02:00:33 Client disconnected: Chromium_::1:52815, Total connections: 1
 * 2025-09-05 02:00:33 Client disconnected: Brave_::1:52816, Total connections: 0
 * 2025-09-05 02:01:03 Client connected with ID: Chrome_::1:53058, Total connections: 1
 * 2025-09-05 02:01:03 Client connected with ID: Chromium_::1:53059, Total connections: 2
 * 2025-09-05 02:01:03 Client connected with ID: Brave_::1:53060, Total connections: 3
 *
 * Firing log("."); is important in every 25 sec
 */
// Keep service worker alive: create repeating alarm and respond to it
chrome.runtime.onInstalled.addListener(() => {
  try {
    chrome.alarms.create("keepAlive", { periodInMinutes: 0.5 }); // 30s - Chrome doesn't allow less
  } catch (_) {}
});

/**
 * Heartbeat: small message sent to the server through the socket every 20 sec.
 *
 * Chrome (116+) suspends idle service worker after ~30 sec, which also kills the socket,
 * but every message sent or received through WebSocket resets that idle timer.
 * So as long as we are connected this alone keeps the worker (and the connection) alive,
 * also when there is no tab with content.js sending its "ping" (see setInterval in content.js).
 *
 * Server ignores this event (see HEARTBEAT_EVENT in server/WebSocketConnectionRegistry.js).
 * Not using sendToNode() to not flood the console with logs.
 */
const HEARTBEAT_EVENT = "os_browser_bridge_ping";

setInterval(() => {
  if (isSocketOpen()) {
    try {
      ws.send(JSON.stringify({ event: HEARTBEAT_EVENT }));
    } catch (e) {
      error("heartbeat failed:", e);
    }
  }
}, 20000);

/**
 * Safety net for the case when worker was suspended anyway (e.g. while not connected - then there is no heartbeat):
 * alarm wakes the worker up, top level of this script runs again (initDone) and connects if enabled.
 * If worker was alive all the time but socket is gone and no reconnect is scheduled, we connect from here.
 */
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "keepAlive") {
    await initDone;

    const socketAlive =
      Boolean(ws) &&
      (ws.readyState === WebSocket.OPEN ||
        ws.readyState === WebSocket.CONNECTING);

    if (connectionEnabled && !socketAlive && reconnectTimer == null) {
      connectWebSocket();
    }
  }
});

// alarm created in onInstalled survives browser restarts, but make sure it exists (and has current period)
chrome.alarms.create("keepAlive", { periodInMinutes: 0.5 });

// chrome.alarms.onAlarm.addListener((alarm) => {
//   if (alarm.name === "keepAlive") {
//     // A trivial task to keep the worker awake
//     console.log(".");
//   }
// });

/**
 * Browser Information
 * 
 * for chrome: 
 * {
    "version": "1.0",
    "userAgent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
    "language": "en-GB",
    "platform": {
      "os": "mac",
      "arch": "arm64",
      "nacl_arch": "arm"
    },
    "languages": ["en-GB", "en-US", "en", "pl"],
    "onLine": true
  }

  for chromium:
  {
    "version": "1.0",
    "userAgent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
    "language": "en-GB",
    "platform": {
      "os": "mac",
      "arch": "arm64",
      "nacl_arch": "arm"
    },
    "languages": ["en-GB"],
    "onLine": true
  }

  from brave:
  {
      "version": "1.0",
      "userAgent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
      "language": "en-GB",
      "platform": {
        "os": "mac",
        "arch": "arm64",
        "nacl_arch": "arm"
      },
      "languages": [
        "en-GB",
        "en-US",
        "en"
      ],
      "onLine": true
    }
 */

async function detectBrowserName() {
  try {
    // Method 1: Check for Brave-specific API
    if (navigator.brave && typeof navigator.brave.isBrave === "function") {
      const isBrave = await navigator.brave.isBrave();
      if (isBrave) {
        return "Brave";
      }
    }

    // Method 2: Use User-Agent Client Hints API if available
    if (navigator.userAgentData && navigator.userAgentData.brands) {
      try {
        const brands = await navigator.userAgentData.getHighEntropyValues([
          "brands",
        ]);
        const brandNames = brands.brands.map((brand) =>
          brand.brand.toLowerCase(),
        );

        if (brandNames.some((name) => name.includes("brave"))) {
          return "Brave";
        } else if (brandNames.some((name) => name.includes("opera"))) {
          return "Opera";
        } else if (brandNames.some((name) => name.includes("google chrome"))) {
          return "Chrome";
        } else if (brandNames.some((name) => name.includes("chromium"))) {
          return "Chromium";
        } else if (brandNames.some((name) => name.includes("microsoft edge"))) {
          return "Edge";
        }
      } catch (e) {
        // Fallback to user agent parsing if high entropy values fail
      }
    }

    // Method 3: Parse User-Agent string as fallback
    const userAgent = navigator.userAgent;

    if (userAgent.includes("Edg/")) {
      return "Edge";
    } else if (userAgent.includes("OPR/") || userAgent.includes("Opera/")) {
      return "Opera";
    } else if (userAgent.includes("Firefox/")) {
      return "Firefox";
    } else if (
      userAgent.includes("Safari/") &&
      !userAgent.includes("Chrome/")
    ) {
      return "Safari";
    } else if (userAgent.includes("Chrome/")) {
      // This is our best guess for Chrome vs Chromium from user agent
      // Most Chromium builds will still show as "Chrome" in user agent
      // We can make an educated guess based on version patterns or other indicators
      if (userAgent.includes("Chromium/")) {
        return "Chromium";
      }
      return "Chrome"; // Default assumption for Chrome-based browsers
    }

    return "Unknown";
  } catch (e) {
    error("Error detecting browser name:", e);
    return "Unknown";
  }
}

/**
 * Returns unique identifier of this browser installation (profile): 8 hex characters.
 *
 * It is random value generated once and stored in chrome.storage.local under key "browserId",
 * so it stays the same between extension restarts, browser restarts and browser updates.
 * Each browser (and each profile of the same browser) gets its own id.
 *
 * WARNING: chrome.storage.local.clear() (or reinstalling the extension) removes it
 * and next start will generate new one - then tab ids "browserId_<id>_tabId_<n>" change too.
 *
 * History: previously id was first 8 characters of SHA-256 hash of
 *   browser name + user-agent + platform information
 * but that was changing with every browser update (user-agent contains version)
 * and was the same for two browsers reporting the same user-agent.
 */
async function generateUniqueId() {
  const generate = () => crypto.randomUUID().replace(/-/g, "").substring(0, 8);

  try {
    const stored = await chrome.storage.local.get(["browserId"]);

    if (typeof stored?.browserId === "string" && stored.browserId) {
      return stored.browserId;
    }

    const id = generate();

    await chrome.storage.local.set({ browserId: id });

    return id;
  } catch (e) {
    // storage not available - still return usable id, it will just not survive restart of the worker
    error("Error reading/storing unique browser id:", e);
    return generate();
  }
}

async function getBrowserInfo() {
  try {
    const platformInfo = await chrome.runtime.getPlatformInfo();

    return {
      name: browserName,
      browserId,
      version: chrome.runtime.getManifest().version,
      userAgent: navigator.userAgent,
      language: navigator.language,

      platform: {
        os: platformInfo.os,
        arch: platformInfo.arch,
        nacl_arch: platformInfo.nacl_arch,
      },
      languages: navigator.languages,
      cookieEnabled: navigator.cookieEnabled,
      onLine: navigator.onLine,
    };
  } catch (e) {
    error("Error gathering browser info:", e);
    return {
      name: "Unknown",
      version: chrome.runtime.getManifest().version,
      userAgent: navigator.userAgent,
      language: navigator.language,

      error: e.message,
    };
  }
}

/**
 * Tools
 */

// function splitOnce(str, delimiter = "::", special = "Event") {
//   if (typeof str !== "string") {
//     throw new TypeError("splitOnce ${special}: First argument must be a string");
//   }

//   if (!str.length) {
//     throw new Error("splitOnce ${special}: String cannot be empty");
//   }

//   if (typeof delimiter !== "string" || !delimiter.length) {
//     throw new TypeError("splitOnce ${special}: Delimiter must be a non-empty string");
//   }

//   const index = str.indexOf(delimiter);

//   if (index === -1) {
//     throw new Error(`splitOnce ${special}: Delimiter "${delimiter}" not found in string`);
//   }

//   const event = str.slice(0, index);

//   let rawJson = str.slice(index + delimiter.length);

//   let tab = null;

//   if (special === "Event") {
//     if (!event.length) {
//       throw new Error(`splitOnce ${special}: cannot be empty`);
//     }

//     ({ event: tab, rawJson } = splitOnce(rawJson, delimiter, "Tab"));
//   }

//   return { event, tab, rawJson };
// }

/**
 * Base64-encode a UTF-8 string using the browser-native `btoa`.
 * We first convert the string to UTF-8 via `encodeURIComponent` + `unescape`
 * so non-ASCII characters are handled correctly.
 */
function base64EncodeUtf8(str) {
  // Encode to UTF-8 bytes and convert to binary string for btoa
  const utf8Bytes = new TextEncoder().encode(str);
  let binary = "";
  for (const byte of utf8Bytes) {
    binary += String.fromCharCode(byte);
  }
  // @ts-ignore – btoa is available in browser context
  return btoa(binary);
}

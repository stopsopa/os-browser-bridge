import { delay } from "./delay.ts";
import { execute } from "./execute.ts";

/**
 * Waits until the page in the tab is really done: not only loaded, but also quiet for a while.
 *
 * Why: tabReady() checks only document.readyState === "complete", which says that the initial document
 * with its resources is loaded. Pages usually keep working after that: ajax / fetch calls, content rendered
 * from their responses, stylesheets and images added later. Scraping right after tabReady() gets half of the page.
 *
 * There is no browser event "everything finished", so this is a heuristic. Tab is polled and it is
 * considered idle when all of these hold without any change for quietMs:
 *
 * 1. document.readyState is "complete"
 * 2. no fetch / XMLHttpRequest in flight (both are wrapped with a counter on the first poll)
 * 3. all stylesheets (<link rel="stylesheet">) are loaded and fonts are ready
 * 4. all images are loaded (except loading="lazy", these wait for scroll)
 * 5. number of started requests, number of loaded resources and size of the DOM didn't change
 *
 * Limits:
 * - requests started before the first poll are not counted in 2., they are covered only by 5.
 * - page which never gets quiet (polling, animation changing the DOM, ads) ends with timeout
 * - WebSocket / EventSource traffic is invisible in 2., visible only when it changes the DOM
 * - content of iframes is not watched
 *
 * Usage:
 *   await waitForIdle(tabId);
 *   const state = await waitForIdle(tabId, { quietMs: 3000, timeoutMs: 60_000 });
 *
 * Throws when the page doesn't become idle within timeoutMs, last seen state is in the message.
 */
export interface WaitForIdleOptions {
  quietMs?: number;
  timeoutMs?: number;
  intervalMs?: number;
}

export interface IdleState {
  readyState: string;
  url: string;
  pending: number;
  total: number;
  cssPending: number;
  imagesPending: number;
  fonts: string;
  resources: number;
  dom: number;
}

export async function waitForIdle(
  tabId: string,
  { quietMs = 2000, timeoutMs = 30_000, intervalMs = 500 }: WaitForIdleOptions = {},
): Promise<IdleState> {
  const deadline = Date.now() + timeoutMs;

  let last: IdleState | null = null;
  let lastSignature = "";
  let quietSince: number | null = null;

  while (Date.now() < deadline) {
    try {
      const data = await execute(tabId, snapshot);

      const state = data as IdleState;

      last = state;

      const loaded =
        state.readyState === "complete" &&
        state.pending === 0 &&
        state.cssPending === 0 &&
        state.imagesPending === 0 &&
        state.fonts === "loaded";

      // url is here too: navigation to another page starts counting from the beginning
      const signature = `${state.url}|${state.total}|${state.resources}|${state.dom}`;

      if (loaded && signature === lastSignature) {
        if (quietSince === null) {
          quietSince = Date.now();
        }

        if (Date.now() - quietSince >= quietMs) {
          return state;
        }
      } else {
        quietSince = null;
      }

      lastSignature = signature;
    } catch (e) {
      // evaluation fails during page transitions, that is not a quiet page
      quietSince = null;
      lastSignature = "";
    }

    await delay(intervalMs);
  }

  throw new Error(
    `waitForIdle timed out after ${timeoutMs}ms for tab ${tabId}, last state: ${JSON.stringify(last)}`,
  );
}

// Executed in the page: it is sent as source text, so it can't use anything from this module
function snapshot() {
  const w = window as any;

  if (!w.__os_browser_bridge_net) {
    const net = { pending: 0, total: 0 };

    w.__os_browser_bridge_net = net;

    const done = () => {
      net.pending -= 1;
    };

    const originalFetch = w.fetch;

    w.fetch = function (...args: any[]) {
      const promise = originalFetch.apply(this, args);

      net.pending += 1;
      net.total += 1;

      promise.then(done, done);

      return promise;
    };

    const originalSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.send = function (...args: any[]) {
      const result = originalSend.apply(this, args as any);

      net.pending += 1;
      net.total += 1;

      this.addEventListener("loadend", done, { once: true });

      return result;
    };
  }

  const links = Array.from(document.querySelectorAll('link[rel~="stylesheet"]')) as HTMLLinkElement[];

  const images = Array.from(document.images);

  return {
    readyState: document.readyState,
    url: location.href,
    pending: w.__os_browser_bridge_net.pending,
    total: w.__os_browser_bridge_net.total,
    cssPending: links.filter((link) => !link.sheet).length,
    imagesPending: images.filter((img) => !img.complete && img.loading !== "lazy").length,
    fonts: document.fonts ? document.fonts.status : "loaded",
    resources: performance.getEntriesByType("resource").length,
    dom: document.documentElement.outerHTML.length,
  };
}

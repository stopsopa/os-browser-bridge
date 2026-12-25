import { delay } from "./delay.ts";
import { execute } from "./execute.ts";

/**
 * Waits until element matching css selector exists in the page (or, with visible: true, until it is
 * also visible), then returns basic information about it.
 *
 * Why separate module: createWaitForSelector() from waitFor.ts doesn't really wait (it returns on the
 * first check) and polls inside the page, so it dies with navigation. This one polls from node.js:
 * every check is a new short execute(), so it keeps working when the page reloads or navigates
 * while waiting (e.g. waiting for an element of the page which opens after click).
 *
 * Modes:
 *   visible: false (default)  element is in the DOM, no matter if it can be seen
 *   visible: true             element is in the DOM and is rendered: has size and is not hidden with
 *                             display: none, visibility: hidden nor opacity: 0 (on itself or its ancestors
 *                             for display). Element scrolled out of the viewport counts as visible.
 *
 * When more elements match, with visible: true the first visible one is taken, otherwise the first one.
 *
 * Usage:
 *   await waitForSelector(tabId, "#offers");
 *   const found = await waitForSelector(tabId, ".cookie-banner button", { visible: true, timeoutMs: 20_000 });
 *   // { selector: ".cookie-banner button", count: 2, visible: true, tag: "button", text: "Accept" }
 *
 * Throws when it doesn't happen within timeoutMs, message says how many elements matched at the end.
 */
export interface WaitForSelectorOptions {
  visible?: boolean;
  timeoutMs?: number;
  intervalMs?: number;
}

export interface FoundSelector {
  selector: string;
  // number of all elements matching the selector at the moment it was found
  count: number;
  visible: boolean;
  tag: string;
  // textContent of the element, trimmed and cut to 200 characters
  text: string;
}

export async function waitForSelector(
  tabId: string,
  selector: string,
  { visible = false, timeoutMs = 10_000, intervalMs = 500 }: WaitForSelectorOptions = {},
): Promise<FoundSelector> {
  const deadline = Date.now() + timeoutMs;

  let lastCount = 0;
  let lastError = "";

  while (Date.now() < deadline) {
    try {
      const data = await execute(tabId, check, selector, visible);

      const result = data as { count: number; found: FoundSelector | null; error?: string };

      // invalid selector will never match, no reason to wait for the timeout
      if (result.error) {
        throw new InvalidSelectorError(`waitForSelector: invalid selector >${selector}<: ${result.error}`);
      }

      if (result.found) {
        return result.found;
      }

      lastCount = result.count;
      lastError = "";
    } catch (e: any) {
      if (e instanceof InvalidSelectorError) {
        throw e;
      }

      // evaluation fails during page transitions, keep waiting
      lastError = e?.message || String(e);
    }

    await delay(intervalMs);
  }

  const mode = visible ? "visible" : "present";

  const details = lastError ? `last error: ${lastError}` : `elements matching at the end: ${lastCount}`;

  throw new Error(
    `waitForSelector timed out after ${timeoutMs}ms for tab ${tabId}, selector >${selector}< not ${mode}, ${details}`,
  );
}

class InvalidSelectorError extends Error {}

// Executed in the page: it is sent as source text, so it can't use anything from this module
function check(selector: string, visible: boolean) {
  let elements: Element[];

  try {
    elements = Array.from(document.querySelectorAll(selector));
  } catch (e: any) {
    return { count: 0, found: null, error: e?.message || String(e) };
  }

  const isVisible = (element: Element) => {
    const rect = element.getBoundingClientRect();

    if (rect.width === 0 || rect.height === 0) {
      return false;
    }

    const style = getComputedStyle(element);

    return style.visibility !== "hidden" && style.display !== "none" && style.opacity !== "0";
  };

  const element = visible ? elements.find(isVisible) : elements[0];

  if (!element) {
    return { count: elements.length, found: null };
  }

  return {
    count: elements.length,
    found: {
      selector,
      count: elements.length,
      visible: isVisible(element),
      tag: element.tagName.toLowerCase(),
      text: (element.textContent || "").trim().slice(0, 200),
    },
  };
}

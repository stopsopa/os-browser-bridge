import { delay } from "./delay.ts";
import { execute } from "./execute.ts";

/**
 * Waits until element matching css selector shows up in the page, or (gone: true) until it goes away,
 * then returns basic information about what was found.
 *
 * Why separate module: createWaitForSelector() from waitFor.ts doesn't really wait (it returns on the
 * first check) and polls inside the page, so it dies with navigation. This one polls from node.js:
 * every check is a new short execute(), so it keeps working when the page reloads or navigates
 * while waiting (e.g. waiting for an element of the page which opens after click).
 *
 * Modes, combination of two options:
 *
 *   gone: false (default) - waiting for the element to show up
 *     visible: false (default)  at least one matching element is in the DOM, no matter if it can be seen
 *     visible: true             at least one matching element is in the DOM and is visible
 *
 *   gone: true - waiting for the element to go away (spinner, overlay, cookie banner ...)
 *     visible: false (default)  no matching element is in the DOM (removed)
 *     visible: true             no matching element is visible: hidden or removed, both count
 *
 * Visible means rendered: has size and is not hidden with display: none (on itself or its ancestors),
 * visibility: hidden nor opacity: 0. Element scrolled out of the viewport counts as visible.
 *
 * gone: true doesn't check if the element was ever there: when it is not there on the first check
 * it returns immediately. To be sure it was there, wait for it first without gone.
 *
 * When more elements match, with visible: true the first visible one is described in the result,
 * otherwise the first one.
 *
 * Usage:
 *   await waitForSelector(tabId, "#offers");
 *   const found = await waitForSelector(tabId, ".cookie-banner button", { visible: true, timeoutMs: 20_000 });
 *   // { selector: ".cookie-banner button", count: 2, visible: true, tag: "button", text: "Accept" }
 *
 *   await waitForSelector(tabId, ".spinner", { gone: true });                      // removed from the DOM
 *   const gone = await waitForSelector(tabId, ".overlay", { gone: true, visible: true }); // hidden or removed
 *   // { selector: ".overlay", count: 1 }   count: elements still in the DOM (hidden ones)
 *
 * Throws when it doesn't happen within timeoutMs (message says how many elements matched at the end)
 * and immediately when the selector is invalid.
 */
export interface WaitForSelectorOptions {
  gone?: boolean;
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

export interface GoneSelector {
  selector: string;
  // number of elements matching the selector which are still in the DOM:
  // always 0 without visible: true, with it number of hidden ones
  count: number;
}

interface CheckResult {
  count: number;
  visibleCount: number;
  found: FoundSelector | null;
  error?: string;
}

export async function waitForSelector(
  tabId: string,
  selector: string,
  options: WaitForSelectorOptions & { gone: true },
): Promise<GoneSelector>;

export async function waitForSelector(
  tabId: string,
  selector: string,
  options?: WaitForSelectorOptions & { gone?: false },
): Promise<FoundSelector>;

export async function waitForSelector(
  tabId: string,
  selector: string,
  { gone = false, visible = false, timeoutMs = 10_000, intervalMs = 500 }: WaitForSelectorOptions = {},
): Promise<FoundSelector | GoneSelector> {
  const deadline = Date.now() + timeoutMs;

  let last: CheckResult | null = null;
  let lastError = "";

  while (Date.now() < deadline) {
    try {
      const data = await execute(tabId, check, selector, visible);

      const result = data as CheckResult;

      // invalid selector will never match, no reason to wait for the timeout
      if (result.error) {
        throw new InvalidSelectorError(`waitForSelector: invalid selector >${selector}<: ${result.error}`);
      }

      if (gone) {
        const remaining = visible ? result.visibleCount : result.count;

        if (remaining === 0) {
          return { selector, count: result.count };
        }
      } else if (result.found) {
        return result.found;
      }

      last = result;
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

  let expected: string;

  if (gone) {
    expected = visible ? "still visible" : "still in the DOM";
  } else {
    expected = visible ? "not visible" : "not in the DOM";
  }

  const details = lastError
    ? `last error: ${lastError}`
    : `at the end matching: ${last?.count ?? 0}, visible: ${last?.visibleCount ?? 0}`;

  throw new Error(
    `waitForSelector timed out after ${timeoutMs}ms for tab ${tabId}, selector >${selector}< ${expected}, ${details}`,
  );
}

class InvalidSelectorError extends Error {}

// Executed in the page: it is sent as source text, so it can't use anything from this module
function check(selector: string, visible: boolean) {
  let elements: Element[];

  try {
    elements = Array.from(document.querySelectorAll(selector));
  } catch (e: any) {
    return { count: 0, visibleCount: 0, found: null, error: e?.message || String(e) };
  }

  const isVisible = (element: Element) => {
    const rect = element.getBoundingClientRect();

    if (rect.width === 0 || rect.height === 0) {
      return false;
    }

    const style = getComputedStyle(element);

    return style.visibility !== "hidden" && style.display !== "none" && style.opacity !== "0";
  };

  const visibleElements = elements.filter(isVisible);

  const element = visible ? visibleElements[0] : elements[0];

  if (!element) {
    return { count: elements.length, visibleCount: visibleElements.length, found: null };
  }

  return {
    count: elements.length,
    visibleCount: visibleElements.length,
    found: {
      selector,
      count: elements.length,
      visible: visibleElements.includes(element),
      tag: element.tagName.toLowerCase(),
      text: (element.textContent || "").trim().slice(0, 200),
    },
  };
}

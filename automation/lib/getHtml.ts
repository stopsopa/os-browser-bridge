import { execute } from "./execute.ts";

/**
 * Returns html of the page as it is in the tab right now: the current DOM serialised back to html
 * (with everything javascript added or changed), not the source which came from the server.
 *
 * It doesn't wait for anything, so call waitForIdle() first when the page fills its content late.
 * Values typed into form fields and content of iframes / shadow DOM are not part of the result.
 *
 * Usage:
 *   const html = await getHtml(tabId);            // whole document with doctype
 *   const part = await getHtml(tabId, "#offers"); // outerHTML of the first element matching the selector
 *
 * Throws when selector matches nothing.
 */
export async function getHtml(tabId: string, selector: string | null = null): Promise<string> {
  const html = await execute(
    tabId,
    (selector: string | null) => {
      if (selector) {
        const element = document.querySelector(selector);

        return element ? element.outerHTML : null;
      }

      const doctype = document.doctype ? `${new XMLSerializer().serializeToString(document.doctype)}\n` : "";

      return `${doctype}${document.documentElement.outerHTML}`;
    },
    selector,
  );

  if (typeof html !== "string") {
    throw new Error(`getHtml: nothing matches selector: ${selector}`);
  }

  return html;
}

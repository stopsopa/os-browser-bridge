import { dump, registerDumpName } from "./dumps.ts";
import { execute } from "./execute.ts";

/**
 * Returns html of the page as it is in the tab right now: the current DOM serialised back to html
 * (with everything javascript added or changed), not the source which came from the server.
 *
 * It doesn't wait for anything, so call waitForIdle() first when the page fills its content late.
 * Values typed into form fields and content of iframes / shadow DOM are not part of the result.
 *
 * Second argument is required name of this call, unique in the script (letters, digits and _).
 * It makes the call a debugging point: when env var DUMP_<name> is set, returned html is also saved
 * to var/dumps/<name>.html (see dumps.ts). Using the same name twice in one run throws.
 *
 * Usage:
 *   const html = await getHtml(tabId, "after_login");          // whole document with doctype
 *   const part = await getHtml(tabId, "offers", "#offers");    // outerHTML of the first element matching the selector
 *
 *   DUMP_after_login=1 node --env-file .env automation/script.ts   # saves var/dumps/after_login.html
 *
 * Throws when the name is invalid or already used and when selector matches nothing.
 */
export async function getHtml(tabId: string, name: string, selector: string | null = null): Promise<string> {
  registerDumpName(name);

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

  await dump(name, html);

  return html;
}

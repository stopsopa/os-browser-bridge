/**
 * Page: one browser tab driven step by step through the OS Browser Bridge.
 *
 * Purpose: building blocks for scraping scripts (open, go to, wait, read, click), so a site specific script
 * contains only the steps and selectors of that site. Built on execute() from automation/lib/execute.ts.
 *
 *   const page = await Page.open(controlTabId, "https://example.com");
 *   try {
 *     await page.waitFor((sel) => document.querySelector(sel) ? true : null, ["h1"]);
 *     const title = await page.run(() => document.title);
 *     await page.goto("https://example.com/other");
 *   } finally {
 *     await page.close();
 *   }
 *
 * Functions given to run / waitFor / waitForStable are sent to the browser as source text:
 *   - they can't see variables nor imports of the script, pass values through args
 *   - args and returned value have to be JSON serialisable
 *
 * The new tab is a regular (not private) one, so it uses sessions the user is logged in to.
 */
import { closeTab } from "../../lib/closeTab.ts";
import { delay } from "../../lib/delay.ts";
import { execute } from "../../lib/execute.ts";
import { getBridgeServerUrl } from "../../lib/getBridgeServerUrl.ts";

interface BridgeTab {
  id: number;
  /** long id: browserId_xxx_tabId_yyy */
  tab: string;
  title?: string;
  url?: string;
}

export interface WaitOptions {
  timeoutMs?: number;
  intervalMs?: number;
}

export async function listTabs(): Promise<BridgeTab[]> {
  const { PORT, connectHost } = getBridgeServerUrl();
  const response = await fetch(`http://${connectHost}:${PORT}/allTabs`);

  if (!response.ok) {
    throw new Error(`GET /allTabs failed, status ${response.status}`);
  }

  const tabs = await response.json();
  return Object.values(tabs);
}

export class Page {
  readonly tabId: string;

  constructor(tabId: string) {
    this.tabId = tabId;
  }

  /**
   * Opens url in a new tab. Extension has no event for a regular tab (only for a private one),
   * so window.open() is called in the control tab: first an empty page with unique title, by which the tab
   * is found on the list of tabs, then the url. openerTabId can't be used for that, Brave reports wrong tab there.
   */
  static async open(controlTabId: string, url: string): Promise<Page> {
    const marker = `bridge_${crypto.randomUUID()}`;

    const opened = await execute(
      controlTabId,
      (title: string) => {
        const win = window.open("about:blank", "_blank");
        if (win) {
          win.document.title = title;
        }
        return Boolean(win);
      },
      marker,
    );

    if (!opened) {
      throw new Error("Browser blocked the new tab, allow pop-ups for the page in the control tab");
    }

    for (let i = 0; i < 20; i += 1) {
      const tabs = await listTabs();
      const created = tabs.find((t) => t.title === marker);

      if (created) {
        const page = new Page(created.tab);
        try {
          await page.goto(url);
        } catch (e) {
          await page.close();
          throw e;
        }
        return page;
      }

      await delay(500);
    }

    throw new Error(`New tab not found on the list of tabs, close it manually (title: ${marker})`);
  }

  async run<A extends unknown[], R>(fn: (...args: A) => R, args?: A, timeoutMs = 10_000): Promise<Awaited<R>> {
    const result = await execute(this.tabId, fn, ...(args ?? []), { timeoutMs });
    return result as Awaited<R>;
  }

  /**
   * Repeats fn until it returns something else than null / undefined. false is a valid result.
   * Polling is done here, not in the page, so it survives navigation in the meantime.
   */
  async waitFor<A extends unknown[], R>(
    fn: (...args: A) => R | null | undefined,
    args?: A,
    { timeoutMs = 20_000, intervalMs = 500 }: WaitOptions = {},
  ): Promise<R> {
    const deadline = Date.now() + timeoutMs;
    let lastError: unknown;

    while (Date.now() < deadline) {
      try {
        const value = await this.run(fn, args);
        if (value !== null && value !== undefined) {
          return value as R;
        }
        lastError = undefined;
      } catch (e) {
        // expected during navigation, reported only if it never recovers
        lastError = e;
      }
      await delay(intervalMs);
    }

    const reason = lastError instanceof Error ? `, last error: ${lastError.message}` : "";
    throw new Error(`waitFor timed out after ${timeoutMs}ms${reason} | fn: ${fn.toString().slice(0, 200)}`);
  }

  /**
   * Repeats fn until it returns the same value `times` times in a row.
   * For pages which render first and fill in details (e.g. data of the logged in user) later.
   */
  async waitForStable<A extends unknown[], R>(
    fn: (...args: A) => R,
    args?: A,
    { timeoutMs = 20_000, intervalMs = 1000, times = 3 }: WaitOptions & { times?: number } = {},
  ): Promise<Awaited<R>> {
    const deadline = Date.now() + timeoutMs;
    let previous: string | undefined;
    let same = 0;

    while (Date.now() < deadline) {
      const value = await this.run(fn, args);
      const current = JSON.stringify(value);

      same = current === previous ? same + 1 : 1;
      previous = current;

      if (same >= times) {
        return value;
      }
      await delay(intervalMs);
    }

    throw new Error(`waitForStable: result was still changing after ${timeoutMs}ms`);
  }

  async waitForLoad(timeoutMs = 30_000): Promise<void> {
    await this.waitFor(
      () =>
        document.readyState === "complete" &&
        /^https?:/.test(location.href) &&
        !(window as any).__bridge_leaving
          ? true
          : null,
      [],
      { timeoutMs },
    );
  }

  /**
   * Full page navigation. The flag lives in the old document only, so waitForLoad() can't mistake
   * the old page (still "complete") for the new one.
   */
  async goto(url: string): Promise<void> {
    await this.run(
      (u: string) => {
        (window as any).__bridge_leaving = true;
        // after the reply is sent, otherwise navigation could break it
        setTimeout(() => location.assign(u), 50);
        return true;
      },
      [url],
    );
    await this.waitForLoad();
  }

  /** Clicks the only element matching the selector, throws when there is none or more than one. */
  async click(selector: string): Promise<void> {
    await this.run(
      (sel: string) => {
        const found = document.querySelectorAll<HTMLElement>(sel);
        if (found.length !== 1) {
          throw new Error(`click: ${found.length} elements match ${sel}, expected 1`);
        }
        found[0].click();
        return true;
      },
      [selector],
    );
  }

  /** HTML reduced to what matters for AI: no scripts, styles, svg nor presentational attributes. */
  async html(selector = "body"): Promise<string> {
    return this.run(
      (sel: string) => {
        const root = document.querySelector(sel);
        if (!root) {
          throw new Error(`html: no element matches ${sel}`);
        }
        const copy = root.cloneNode(true) as Element;
        copy.querySelectorAll("script,style,svg,noscript,link,template").forEach((e) => e.remove());
        for (const e of [copy, ...copy.querySelectorAll("*")]) {
          for (const { name } of [...e.attributes]) {
            // values of form fields are private data of the user
            if (/^(class|style|src|srcset|sizes|value|d|on.*)$/.test(name)) {
              e.removeAttribute(name);
            }
          }
        }
        return copy.outerHTML.replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ");
      },
      [selector],
    );
  }

  async close(): Promise<void> {
    await closeTab(this.tabId);
  }
}

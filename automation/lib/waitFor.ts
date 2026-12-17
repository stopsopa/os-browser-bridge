/**
 * Waiting for something to appear in a tab, polling inside the page, so it does not survive navigation.
 * For new scripts prefer waitFor of Page (automation/prototype001/lib/page.ts), which polls from node.js.
 */
import { execute } from "./execute.ts";

/**
 * Factory that creates a waitFor function pre-configured with a polling
 * interval and a hard timeout.
 *
 * @param intervalMs - How often (ms) to retry the check function. Default 1000.
 * @param timeoutMs  - Max total time (ms) to wait before throwing. Default 10000.
 *
 * Usage:
 *   const waitFor = createWaitForFn({ intervalMs: 500, timeoutMs: 15000 });
 *   const value   = await waitFor(tabId, () => document.querySelector('#foo')?.innerHTML);
 *   // with args:
 *   const value   = await waitFor(tabId, (sel: string) => document.querySelector(sel)?.innerHTML, '#foo');
 */
export function createWaitForFn({
  intervalMs = 1000,
  timeoutMs = 10_000,
}: { intervalMs?: number; timeoutMs?: number } = {}) {
  return async function waitFor<T, A extends unknown[]>(
    tabId: string,
    fn: (...args: A) => T | null | undefined,
    ...args: A
  ): Promise<T> {
    /*
     * encode() uses JSON.stringify for every argument, so functions can't be
     * passed as args — they'd serialise to undefined and break the syntax.
     *
     * Instead we build the final browser-side code as a string ourselves:
     *   - fn is inlined via .toString()
     *   - only plain-JSON values (args, intervalMs, timeoutMs) are args
     */
    const fnStr = fn.toString();
    const argsJson = JSON.stringify(args || []);

    // First 120 chars of the check function shown in errors so failed waitFor calls are identifiable.
    // Newlines are collapsed to spaces — fnPreview is embedded inside a single-quoted JS string
    // in the generated browser code, and multi-line strings would cause a SyntaxError there.
    const fnPreview = (
      fnStr.length > 120 ? fnStr.slice(0, 720) + "…" : fnStr
    ).replace(/[\r\n]+/g, " ");

    const code = `(async function(__args, __intervalMs, __timeoutMs) {
  const __fn = ${fnStr};
  return new Promise(function(resolve, reject) {
    const deadline = Date.now() + __timeoutMs;
    (function run() {
      try {
        const value = __fn(...__args);
        if (value !== null && value !== undefined) {
          return resolve(value);
        }
      } catch(e) {}
      if (Date.now() >= deadline) {
        return reject(new Error('waitFor timed out after ' + __timeoutMs + 'ms | fn: ${fnPreview.replace(/'/g, "\\'")}'));
      }
      setTimeout(run, __intervalMs);
    })();
  });
})(${argsJson}, ${intervalMs}, ${timeoutMs})`;

    // Ensure server timeout is slightly longer than the client's wait timeout so client gets browser's timeout rejection instead of 504 drop
    const serverTimeoutMs = timeoutMs + 5000;

    try {
      return (await execute(tabId, code, { timeoutMs: serverTimeoutMs })) as T;
    } catch (err: any) {
      throw new Error(`${err?.message || err} | fn: ${fnPreview}`);
    }
  };
}

/**
 * Factory that creates a waitForSelector function pre-configured with a
 * polling interval and a hard timeout.
 *
 * The returned function polls document.querySelectorAll(selector) and resolves
 * once at least `count` matching elements are present in the DOM.
 *
 * @param intervalMs - How often (ms) to retry. Default 1000.
 * @param timeoutMs  - Max total time (ms) before throwing. Default 10000.
 *
 * Usage:
 *   const waitForSelector = createWaitForSelector({ intervalMs: 500, timeoutMs: 15000 });
 *   // wait for at least 1 element (default):
 *   const els = await waitForSelector(tabId, '.my-class');
 *   // wait for exactly 3 elements:
 *   const els = await waitForSelector(tabId, '.item', 3);
 */
export function createWaitForSelector({
  intervalMs = 1000,
  timeoutMs = 10_000,
}: { intervalMs?: number; timeoutMs?: number } = {}) {
  const waitFor = createWaitForFn({ intervalMs, timeoutMs });

  return async function waitForSelector(
    tabId: string,
    selector: string,
    count: number = 1,
  ): Promise<unknown> {
    return waitFor(
      tabId,
      // NOTE: no TypeScript type annotations here — this function is serialised
      // via .toString() and executed verbatim in the browser as plain JS.
      (sel, expectedCount) => {
        const els = [...document.querySelectorAll(sel)];
        console.log(
          `waitFor >${sel}< count ${els?.length} expected ${expectedCount}`,
        );
        return els?.length === expectedCount;
      },
      selector,
      count,
    );
  };
}

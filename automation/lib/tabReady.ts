import { delay } from "./delay.ts";
import { execute } from "./execute.ts";

export interface TabReadyResult {
  ready: boolean;
  readyState: string;
  title: string;
  url: string;
}

/**
 * Polls the tab until document.readyState is 'complete' and title/url are valid,
 * or until the specified timeout is reached.
 *
 * @param tabId     - The target tab ID.
 * @param timeoutMs - Max total time (ms) to wait before throwing. Default 5000.
 */
export async function tabReady(
  tabId: string,
  timeoutMs: number = 5000,
): Promise<TabReadyResult> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const data = await (execute(tabId, () => {
        const data = {
          readyState: document.readyState,
          title: document.title,
          url: location.href,
        };

        console.log("toReady", data);

        return data;
      }) as Promise<{ readyState?: unknown; title?: unknown; url?: unknown } | null>);

      const readyState = data?.readyState;
      const title = data?.title;
      const url = data?.url;

      const ready =
        readyState === "complete" &&
        typeof title === "string" &&
        typeof url === "string" &&
        /^https?:\/\//.test(url);

      if (ready) {
        return {
          ready,
          readyState: readyState as string,
          title: title as string,
          url: url as string,
        };
      }
    } catch (e) {
      let t = e;
      // Ignore evaluation errors during page transitions or loading
    }

    await delay(1000);
  }

  throw new Error(`tabReady timed out after ${timeoutMs}ms for tab ${tabId}`);
}

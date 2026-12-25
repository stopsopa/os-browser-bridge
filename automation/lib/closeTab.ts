import { bridgeFetch } from "./bridgeFetch.ts";
import { getBridgeServerUrl } from "./getBridgeServerUrl.ts";

/**
 * Closes a browser tab by its tab ID via the server's /close_tab endpoint.
 * This avoids the browser-context workaround of dispatching a custom event
 * and instead calls the server directly, which forwards close_tab to background.js.
 *
 * Usage:
 *   await closeTab("browserId_72785c1f_tabId_707556239");
 */
export async function closeTab(tabId: string): Promise<void> {
  const { PORT, connectHost } = getBridgeServerUrl();

  const url = `http://${connectHost}:${PORT}/close_tab/${encodeURIComponent(tabId)}`;

  const response = await bridgeFetch(url, {
    method: "POST",
  });

  let data: { success: boolean; error?: string };
  try {
    data = await response.json();
  } catch (parseError: any) {
    throw new Error(
      `Failed to parse response from ${url} (status: ${response.status} ${response.statusText}): ${parseError?.message}`,
    );
  }

  if (!response.ok || !data.success) {
    throw new Error(`closeTab error (status ${response.status}): ${data.error ?? JSON.stringify(data)}`);
  }
}

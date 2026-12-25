/**
 * fetch() for all calls from automation scripts to the bridge server. Every request goes through
 * a brand new connection ("Connection: close") instead of a connection kept alive from previous request.
 *
 * Why: native fetch of node.js keeps connections open and reuses them, the server closes idle connection
 * after about 5 seconds. When the script does nothing for longer than that (paused on a breakpoint
 * in the debugger, long delay(), waiting for the operator) next request could be sent through
 * a connection which is already dead and failed with "fetch failed" / "read ECONNRESET".
 * Requests here are rare and local, so lack of connection reuse costs nothing.
 *
 * Network error is rethrown with url and its real cause in the message (native one says only "fetch failed").
 *
 * Usage:
 *   const res = await bridgeFetch(`http://${connectHost}:${PORT}/allTabs`);
 *   const res = await bridgeFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
 */
export async function bridgeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);

  headers.set("Connection", "close");

  try {
    const response = await fetch(url, { ...init, headers });

    return response;
  } catch (networkError: any) {
    const cause = networkError?.cause ? ` (cause: ${networkError.cause?.message || networkError.cause})` : "";

    throw new Error(`Failed to reach server at ${url}: ${networkError?.message || networkError}${cause}`);
  }
}

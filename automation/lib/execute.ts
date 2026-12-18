/**
 * Runs code in a browser tab through the bridge. Everything else in this directory which touches
 * a page is built on it.
 */
import { encode } from "./encFn.ts";
import { getBridgeServerUrl } from "./getBridgeServerUrl.ts";

interface EvalResponse {
  success: boolean;
  result?: unknown;
  error?: string;
}

/**
 * Serialises fn with its args into a code string, sends it to the server's
 * /eval endpoint for the given tabId, and returns the result.
 *
 * Throws on network failure or if the server reports an error.
 *
 * Usage:
 *   const result = await execute(tabId, fn, ...args);
 *   const result = await execute(tabId, fn, ...args, { world: "MAIN" });
 *
 * The optional last argument can be an options object { world?: string }.
 * world defaults to the WORLD env var or "ISOLATED".
 * 
 * 
 *   // example 1
  // const result = await execute(
  //   tabId,
  //   async (str: string, num: number) => {
  //     await new Promise((resolve) => setTimeout(resolve, 2000));

  //     return {
  //       html: document.querySelector(`[id="${str}"]`)?.innerHTML,
  //       str: `test ${str}`,
  //       num: num + 10,
  //     };
  //   },
  //   "homeNormalJourney",
  //   7,
  // );

  // example 2
    const stuff = await execute(tabId, async (color) => {
      // document.body.style = `border: 3px solid ${color}`;
      location.href = location.href;
      // console.log('test')
      // return 'ttt' return primitive
      // return {ttt: 'tttt'} // this is fine too
      // throw new Error('wtf?;')
      // location.href = `file:///Users/szdz/Workspace/STOPSOPA__os-browser-bridge/STOPSOPA__os-browser-bridge/automation/test/appear_on_click.html`;
    }, 'green');
 */
export interface ExecuteOptions {
  world?: string;
  timeoutMs?: number;
}

export async function execute(
  tabId: string,
  fnOrCode: Function | string,
  ...rest: unknown[]
): Promise<unknown> {
  const { PORT, connectHost } = getBridgeServerUrl();

  let options: ExecuteOptions = {};
  let args = rest;

  if (
    rest.length > 0 &&
    typeof rest[rest.length - 1] === "object" &&
    rest[rest.length - 1] !== null &&
    ("world" in (rest[rest.length - 1] as any) ||
      "timeoutMs" in (rest[rest.length - 1] as any))
  ) {
    options = rest[rest.length - 1] as ExecuteOptions;
    args = rest.slice(0, -1);
  }

  const world: string = options.world || process.env.WORLD || "ISOLATED";

  let code: string | undefined;
  if (typeof fnOrCode === "string") {
    code = fnOrCode;
  } else {
    code = encode(fnOrCode, ...args);
  }

  if (!code) {
    throw new Error("Failed to encode eval code");
  }

  const url: string = `http://${connectHost}:${PORT}/eval`;

  const payload: Record<string, unknown> = { tabId, code, world };
  if (typeof options.timeoutMs === "number") {
    payload.timeoutMs = options.timeoutMs;
  }

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
  } catch (networkError: any) {
    const cause = networkError?.cause ? ` (cause: ${networkError.cause?.message || networkError.cause})` : "";
    throw new Error(
      `Failed to reach server at ${url}: ${networkError?.message || networkError}${cause}`,
    );
  }

  let data: EvalResponse;
  try {
    data = await response.json();
  } catch (parseError: any) {
    throw new Error(
      `Failed to parse response from ${url} (status: ${response.status} ${response.statusText}): ${parseError?.message}`,
    );
  }

  if (!response.ok || !data.success) {
    throw new Error(`Eval error (status ${response.status}): ${data.error ?? JSON.stringify(data)}`);
  }

  return data.result;
}

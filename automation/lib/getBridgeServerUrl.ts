import { getDefaultIfInvalid, getIntegerDefault } from "envprocessor";

/**
 * Address of the bridge server. 0.0.0.0 is valid only for listening, so it is replaced for connecting.
 */
export function getBridgeServerUrl(): { PORT: number; connectHost: string } {
  const PORT = getIntegerDefault("PORT", 4364);
  const HOST = getDefaultIfInvalid("HOST", "127.0.0.1", /\S/);
  const connectHost = HOST === "0.0.0.0" ? "127.0.0.1" : HOST;
  return { PORT, connectHost };
}

/**
 * Helper to retrieve server connection environment variables.
 */
export function getEnv(): { PORT: string | number; connectHost: string } {
  const PORT = process.env.PORT || 4364;
  const HOST = process.env.HOST || "127.0.0.1";
  const connectHost = HOST === "0.0.0.0" ? "127.0.0.1" : HOST;
  return { PORT, connectHost };
}

import { getBridgeServerUrl } from "./getBridgeServerUrl.ts";
import { getLandingPage } from "./getLandingPage.ts";

/**
 * Single entry point for the configuration every automation script needs at its start,
 * so scripts don't have to import and call each getter separately:
 *
 *   landingPage   url of the page used to get first connected tab (see getLandingPage.ts)
 *   bridgeOrigin  address of the bridge server (see getBridgeServerUrl.ts)
 *
 * Throws when env vars required by getLandingPage() are missing or empty.
 *
 * Usage:
 *   const { landingPage, bridgeOrigin } = getConfig();
 */
export function getConfig() {
  const landingPage = getLandingPage();

  const bridgeOrigin = getBridgeServerUrl();

  return { landingPage, bridgeOrigin };
}

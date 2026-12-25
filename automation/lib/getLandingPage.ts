import { getTrimmedThrow } from "envprocessor";

/**
 * Builds url of the landing page: the page which automation scripts look for among open tabs
 * (findTabs) or open themselves (openTab) to get first connected tab to work through.
 *
 * Kept in one place so every script composes it the same way from the same env vars:
 *   BRIDGE_TAB_PROTOCOL   e.g. "https:"  (with colon, like location.protocol)
 *   BRIDGE_TAB_HOST       e.g. "stopsopa.github.io"
 *   BRIDGE_TAB_PATHNAME   e.g. "/pages/services/browser_automation.html"
 *
 * Throws when any of them is missing or empty.
 *
 * Usage:
 *   const landingPage = getLandingPage(); // "https://stopsopa.github.io/pages/services/browser_automation.html"
 */
export function getLandingPage(): string {
  const landingPageProtocol = getTrimmedThrow("BRIDGE_TAB_PROTOCOL");
  const landingPageHost = getTrimmedThrow("BRIDGE_TAB_HOST");
  const landingPagePathname = getTrimmedThrow("BRIDGE_TAB_PATHNAME");

  return `${landingPageProtocol}//${landingPageHost}${landingPagePathname}`;
}

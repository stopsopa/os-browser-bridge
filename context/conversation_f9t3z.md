# Conversation Context

## Overview
Module `automation/lib/findTab.ts` - interactive replacement for `id.ts` usable from automation scripts.

## Current State
- `findTab(landingPage)` done: GET /allTabs (server from `getBridgeServerUrl()`), matches tab by protocol + host + pathname (query/hash ignored), returns `tab.tab || tab.id`; warns and picks first on multiple matches; prints "open page" message and `process.exit(1)` when none or server unreachable.
- `landingPage` in `automation/example001_selector.ts` = `${BRIDGE_TAB_PROTOCOL}//${BRIDGE_TAB_HOST}${BRIDGE_TAB_PATHNAME}`.
- example001_selector.ts still takes tab id from `ID` env var - not yet switched to findTab (not requested).
- `automation/lib/getBridgeServerUrl.ts` renamed to `automation/lib/getBridgeServerUrl.ts`; exported function still named `getBridgeServerUrl` (only the file was renamed).
- example001_selector navigates the findTab tab itself to targetUrl: `execute(tabId, url => setTimeout(() => location.href = url, 100), targetUrl)` (deferred so execute gets its response before unload), then `delay(1000)` + `tabReady(tabId, toReadyTimeout)`. Tab id stays the same across navigation. Private-tab flow (create_new_private_tab) is commented out.
- Caveat: after navigation the tab no longer shows landingPage, so the next findTab run won't find it.
- `automation/lib/openUrl.ts`: `openUrl(tabId, url, { incognito = false, timeoutMs = 20000 })` - same-tab navigation (deferred location.href + delay(1000) + tabReady) or new private tab via create_new_private_tab event (throws on missing "Allow in Incognito"); returns id of tab showing url. example001_selector uses it. Documented with findTab in AUTOMATION.md lib table.

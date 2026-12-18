# Conversation Context

## Overview
Module `automation/lib/findTab.ts` - interactive replacement for `id.ts` usable from automation scripts.

## Current State
- `findTab(landingPage)` done: GET /allTabs (server from `getBridgeServerUrl()`), matches tab by protocol + host + pathname (query/hash ignored), returns `tab.tab || tab.id`; warns and picks first on multiple matches; prints "open page" message and `process.exit(1)` when none or server unreachable.
- `landingPage` in `automation/example001_selector.ts` = `${BRIDGE_TAB_PROTOCOL}//${BRIDGE_TAB_HOST}${BRIDGE_TAB_PATHNAME}`.
- example001_selector.ts still takes tab id from `ID` env var - not yet switched to findTab (not requested).
- `automation/lib/getBridgeServerUrl.ts` renamed to `automation/lib/getBridgeServerUrl.ts`; exported function still named `getBridgeServerUrl` (only the file was renamed).

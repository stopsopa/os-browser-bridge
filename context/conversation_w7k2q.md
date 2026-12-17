# Conversation Context

## Overview

`id.ts` prints ids only of tabs with `browser_automation.html`, after telling the user to go to https://stopsopa.github.io/pages/services/browser_automation.html.

## Facts

- Tabs are matched by file name in the url path, so the page served from another host matches too.
- Each tab is printed as `export ID="<tabId>"`, ready to paste into the shell.
- It exits after listing; exit code 1 when there is no matching tab or the server is not reachable.
- Ids of other tabs are available from `GET /allTabs`.
- `.nvmrc` and `.tool-versions` don't exist in the project.

## Current State

- Implemented, not run against the live server.

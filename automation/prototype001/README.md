# prototype001 - scraping through the browser

Scripts which drive a real browser tab through OS Browser Bridge, step by step, and return data as `JobOffer[]`.

| File | Role |
| --- | --- |
| `types.ts` | output format, the only place where it is defined |
| `himalayas.ts` | himalayas.app scraper, template for other sites |
| `lib/page.ts` | `Page`: `open`, `goto`, `run`, `waitFor`, `waitForStable`, `click`, `html`, `close` |
| `lib/ai.ts` | `decide` (AI returns data), `recover` (what is on the page?), `generateFunction` (AI writes code, you approve it) |
| `lib/salary.ts` | salary text to numbers |

## Run

Bridge server running, extension connected, logged in to the site (needed for `applied`).

```bash
node id.ts   # open the page it points to and copy printed tab id, it becomes the control tab: only opens the new one

export ID="browserId_0bddaca4_tabId_707579357"

NODE_OPTIONS= node --env-file .env automation/prototype001/himalayas.ts "${ID}" --max-pages 2
```

Result: `var/prototype001/himalayas.json`. Other options: `--url`, `--out`.

## New site

1. Copy `himalayas.ts`, change url and `readList()` (it runs in the browser, so it can't use imports).
2. Return `JobOffer[]`. Use `textContent`, `innerText` is empty for elements which are not rendered.
3. Where fixed selectors are not enough:

```ts
const { selector } = await decide<{ selector: string }>(page, "find the link to the next page of results", {
  type: "object",
  properties: { selector: { type: "string" } },
  required: ["selector"],
  additionalProperties: false,
});
await page.click(selector);

await generateFunction(page, "expand all collapsed offers");
```

AI is called only when needed: `himalayas.ts` does it when offers don't show up. It sends HTML of the page
(without form values) to Claude API and needs `ANTHROPIC_API_KEY` and `CLAUDE_API_MODEL`.

## Notes

- `robots.txt` of himalayas.app disallows crawlers on addresses with `page=` and `q=`. Keep the runs small and rare.
- `tags` hold locations as printed on the list, e.g. `AL, AD + 50 more`.

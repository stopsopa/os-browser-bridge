/**
 * Runnable example of both ways of using AI from lib/ai.ts on a live page.
 *
 * Steps:
 *   1. open job list in a new tab
 *   2. decide(): AI finds the link to the next page, script clicks it
 *   3. generateFunction(): AI writes a function reading titles, it runs after you press Enter
 *   4. close the tab
 *
 * Run from project root in an interactive terminal (ID: node id.ts):
 *
 *   NODE_OPTIONS= node --env-file .env automation/prototype001/example_ai.ts "${ID}"
 *
 * Sends HTML of the page to Claude API twice, about 20k input tokens each.
 */
import { decide, generateFunction } from "./lib/ai.ts";
import { Page } from "./lib/page.ts";

const URL =
  "https://himalayas.app/jobs/countries/united-kingdom?src=adv&view=filters&q=node.js&markets=software-development&type=full-time%2Cpart-time%2Ccontractor&salary=53000%2C200000&experience=mid-level%2Csenior";

const controlTabId = process.argv[2];

if (!controlTabId) {
  console.error('Usage: node --env-file .env automation/prototype001/example_ai.ts "${ID}"');
  process.exit(1);
}

const hasOffers = () => (document.querySelector("main article") ? true : null);

const page = await Page.open(controlTabId, URL);

try {
  await page.waitFor(hasOffers);

  const { selector } = await decide<{ selector: string }>(page, "find the link to the next page of results", {
    type: "object",
    properties: { selector: { type: "string" } },
    required: ["selector"],
    additionalProperties: false,
  });
  
  console.log("next page selector:", selector);

  await page.click(selector);
  await page.waitFor(() => (new URLSearchParams(location.search).get("page") === "2" ? true : null));
  await page.waitFor(hasOffers);
  console.log("page 2 opened");

  const titles = await generateFunction(page, "return titles of all offers, only read, click nothing", "main");
  console.log("titles:", titles);
} finally {
  await page.close();
}

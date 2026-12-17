/**
 * Scrapes list of job offers from himalayas.app into JobOffer[] (types.ts).
 *
 * Purpose: first real script built on lib/page.ts, template for other sites. It uses the browser of the user through
 * the bridge because the site rejects plain HTTP clients and shows "Applied" only to a logged in user.
 * It only reads: never applies, never saves offers.
 *
 * Steps:
 *   1. open list in a new tab
 *   2. wait for offers, if they don't come ask AI what is on the page
 *   3. read offers, go to the next page, repeat
 *   4. close the tab, write JSON
 *
 * Examples (run from project root, id of the control tab: node id.ts):
 *
 *   NODE_OPTIONS= node --env-file .env automation/prototype001/himalayas.ts browserId_xxx_tabId_yyy
 *     default search, all pages (max 20), writes var/prototype001/himalayas.json
 *
 *   NODE_OPTIONS= node --env-file .env automation/prototype001/himalayas.ts browserId_xxx_tabId_yyy --max-pages 1
 *     only the first page
 *
 *   NODE_OPTIONS= node --env-file .env automation/prototype001/himalayas.ts browserId_xxx_tabId_yyy --url "https://himalayas.app/jobs/..." --out jobs.json
 *     other search, other file
 *
 * Exit code: 0 - file written, 1 - error, nothing written
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { delay } from "../lib/delay.ts";
import { recover } from "./lib/ai.ts";
import { Page } from "./lib/page.ts";
import { parseSalary } from "./lib/salary.ts";
import type { JobOffer } from "./types.ts";

const DEFAULT_URL =
  "https://himalayas.app/jobs/countries/united-kingdom?src=adv&view=filters&q=node.js&markets=software-development&type=full-time%2Cpart-time%2Ccontractor&salary=53000%2C200000&experience=mid-level%2Csenior";

const PAGE_DELAY = 3000;

interface RawOffer extends Omit<JobOffer, "salary" | "contract"> {}

interface ListPage {
  offers: RawOffer[];
  next: string | null;
  loggedIn: boolean;
}

/**
 * Runs in the browser.
 * textContent, not innerText: offers outside of the screen are not rendered (content-visibility) and innerText is empty
 */
function readList(): ListPage {
  const text = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();

  const offers = [...document.querySelectorAll("main article")].flatMap((card) => {
    const links = [...card.querySelectorAll<HTMLAnchorElement>('a[href^="/companies/"]')];
    // first link to the offer covers the whole card and says "View job", the last one is the title
    const title = links.filter((a) => /^\/companies\/[^/]+\/jobs\/[^/]+/.test(a.pathname)).at(-1);

    if (!title) {
      return [];
    }

    const company = links.find((a) => /^\/companies\/[^/]+\/?$/.test(a.pathname));
    const tagRow = card.querySelector("[data-signal-row]")?.previousElementSibling;
    const salary = [...card.querySelectorAll("*")]
      .map(text)
      .filter((t) => /^Salary:.*\d/.test(t))
      .at(-1);

    return [
      {
        job: text(title),
        link: title.href,
        company_name: text(company) || (card.querySelector("img")?.alt ?? "").replace(/ logo$/, ""),
        ...(company ? { company_link: company.href } : {}),
        tags: [...(tagRow?.children ?? [])].map(text).filter(Boolean),
        applied: [...card.querySelectorAll("[data-job-state]")].some((e) => text(e) === "Applied"),
        ...(salary ? { salary_text: salary.replace(/^Salary:\s*/, "") } : {}),
      },
    ];
  });

  const next = [...document.querySelectorAll<HTMLAnchorElement>('nav[aria-label="pagination"] a')].find(
    (a) => /Next page/.test(text(a)) && a.getAttribute("href"),
  );

  return {
    offers,
    next: next?.href ?? null,
    loggedIn: Boolean(document.querySelector('button[aria-label="Notifications"]')),
  };
}

const hasOffers = () => (document.querySelector('main article a[href*="/jobs/"]') ? true : null);

/** Returns false when the search has no results */
async function waitForOffers(page: Page): Promise<boolean> {
  try {
    await page.waitFor(hasOffers);
    return true;
  } catch (e) {
    console.error("Offers not found, asking AI what is on the page:", e instanceof Error ? e.message : e);
  }

  const { state } = await recover(page, "list of job offers");

  if (state === "no_results") {
    return false;
  }

  await page.waitFor(hasOffers);
  return true;
}

function toJobOffer(raw: RawOffer): JobOffer {
  const salary = parseSalary(raw.salary_text);

  return {
    ...raw,
    ...(salary ? { salary } : {}),
    contract: raw.tags.some((tag) => /^contract(or)?$/i.test(tag)),
  };
}

async function scrape(page: Page, maxPages: number): Promise<JobOffer[]> {
  // by link: the list can shift between pages and repeat an offer
  const jobs = new Map<string, JobOffer>();
  const visited = new Set<string>();

  for (let pageNo = 1; pageNo <= maxPages; pageNo += 1) {
    const found = await waitForOffers(page);

    if (!found) {
      break;
    }

    // "Applied" is added after the list is rendered
    const list = await page.waitForStable(readList);

    if (list.offers.length === 0) {
      throw new Error("Offers are on the page but none could be read, layout has changed: update readList()");
    }

    if (!list.loggedIn) {
      console.error("WARNING: not logged in to himalayas.app, 'applied' will always be false");
    }

    list.offers.forEach((raw) => jobs.set(raw.link, toJobOffer(raw)));
    console.error(`page ${pageNo}: ${list.offers.length} offers, ${jobs.size} unique so far`);

    if (!list.next || visited.has(list.next)) {
      break;
    }

    if (pageNo === maxPages) {
      console.error(`WARNING: stopped at --max-pages ${maxPages}, there are more pages`);
      break;
    }

    visited.add(list.next);
    await delay(PAGE_DELAY);
    await page.goto(list.next);
  }

  return [...jobs.values()];
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: "string", default: DEFAULT_URL },
    out: { type: "string", default: "var/prototype001/himalayas.json" },
    "max-pages": { type: "string", default: "20" },
  },
});

const controlTabId = positionals[0];
const maxPages = Number(values["max-pages"]);

if (!controlTabId || !Number.isInteger(maxPages) || maxPages < 1) {
  console.error("Usage: node --env-file .env automation/prototype001/himalayas.ts <controlTabId> [--max-pages n] [--url url] [--out file]");
  process.exit(1);
}

let page: Page | undefined;

async function closePage() {
  const opened = page;
  page = undefined;
  try {
    await opened?.close();
  } catch (e) {
    console.error("Can't close the tab:", e instanceof Error ? e.message : e);
  }
}

process.once("SIGINT", async () => {
  await closePage();
  process.exit(1);
});

try {
  page = await Page.open(controlTabId, values.url);
  const jobs = await scrape(page, maxPages);

  fs.mkdirSync(path.dirname(values.out), { recursive: true });
  fs.writeFileSync(values.out, `${JSON.stringify(jobs, null, 2)}\n`);
  console.error(`${jobs.length} offers written to ${values.out}`);
} catch (e) {
  console.error("Error:", e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await closePage();
}

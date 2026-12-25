import fs from "node:fs/promises";
import path from "node:path";

/**
 * Dumps of html to files in var/dumps, switched on from outside with env vars. Main technique of debugging
 * automation scripts: it lets anybody (especially AI) see what really was on the page at given
 * point of the script, without changing the script and without a browser at hand.
 *
 * How it works:
 * - every getHtml(tabId, name) call has its own name, unique in the script
 * - the script runs the same as always and writes nothing, unless env var DUMP_<name> is set:
 *   then html returned by that call is also saved to var/dumps/<name>.html
 * - var/dumps is cleared by runAutomation() at the start of every run, so files found there
 *   always come from the last run
 *
 *   node --env-file .env automation/example003_scrape.ts                           # no dumps
 *   DUMP_early=1 node --env-file .env automation/example003_scrape.ts              # var/dumps/early.html
 *   DUMP_early=1 DUMP_idle=1 node --env-file .env automation/example003_scrape.ts  # both files
 *
 * Rules:
 * - name can have only letters, digits and _ (it is part of env var name and of file name)
 * - the same name used twice in one run throws: second dump would overwrite the first one
 *   and it would not be clear which call the file comes from
 * - env var with empty value or "0" is taken as not set
 *
 * Functions here are used by getHtml() and runAutomation(), scripts don't call them directly.
 */
export const dumpsDir = path.resolve(import.meta.dirname, "..", "..", "var", "dumps");

const usedNames = new Set<string>();

// Removes everything from var/dumps (creates the directory when it is missing)
export async function cleanDumps(): Promise<void> {
  await fs.rm(dumpsDir, { recursive: true, force: true });

  await fs.mkdir(dumpsDir, { recursive: true });
}

// Validates the name and remembers it, throws when it was already used in this run
export function registerDumpName(name: string): void {
  if (typeof name !== "string" || !/^[a-zA-Z0-9_]+$/.test(name)) {
    throw new Error(`dump name has to be a string with only letters, digits and _, got: >${name}<`);
  }

  if (usedNames.has(name)) {
    throw new Error(`dump name >${name}< is used more than once in this script, every call needs its own name`);
  }

  usedNames.add(name);
}

// Saves content to var/dumps/<name>.html when env var DUMP_<name> is set, returns path of the file or null
export async function dump(name: string, content: string): Promise<string | null> {
  const flag = process.env[`DUMP_${name}`];

  const enabled = typeof flag === "string" && flag !== "" && flag !== "0";

  if (!enabled) {
    return null;
  }

  const file = path.join(dumpsDir, `${name}.html`);

  await fs.mkdir(dumpsDir, { recursive: true });

  await fs.writeFile(file, content);

  console.log(`DUMP_${name}: html saved to ${path.relative(process.cwd(), file)}`);

  return file;
}

import type { Salary } from "../types.ts";

/**
 * Turns salary printed on a page into numbers. Pure function, so it can be tested without a browser.
 *
 *   "$185K – $261K per year" -> [185000, 261000]
 *   "$65 – $120 per hour"    -> [65, 120]
 *   "£60,000 per year"       -> [60000]
 *   "Competitive"            -> undefined
 */
export function parseSalary(text: string | null | undefined): Salary | undefined {
  const found = [...(text ?? "").matchAll(/(\d[\d,]*(?:\.\d+)?)\s*([km])?\b/gi)];

  const numbers = found.map(([, digits, unit]) => {
    const multiplier = { k: 1_000, m: 1_000_000 }[unit?.toLowerCase()] ?? 1;
    return Math.round(Number(digits.replaceAll(",", "")) * multiplier * 100) / 100;
  });

  if (numbers.length === 0) {
    return undefined;
  }

  if (numbers.length === 1) {
    return [numbers[0]];
  }

  return [numbers[0], numbers[1]];
}

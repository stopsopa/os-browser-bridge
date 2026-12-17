/**
 * NODE_OPTIONS= node --test automation/prototype001/lib/salary.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert";
import { parseSalary } from "./salary.ts";

describe("parseSalary", () => {
  it("range in thousands", () => {
    assert.deepStrictEqual(parseSalary("$185K – $261K per year"), [185000, 261000]);
  });

  it("hourly range", () => {
    assert.deepStrictEqual(parseSalary("$65 – $120 per hour"), [65, 120]);
  });

  it("fixed amount with separators", () => {
    assert.deepStrictEqual(parseSalary("£60,000 per year"), [60000]);
  });

  it("decimals", () => {
    assert.deepStrictEqual(parseSalary("€1.5M"), [1500000]);
  });

  it("no numbers", () => {
    assert.strictEqual(parseSalary("Competitive"), undefined);
    assert.strictEqual(parseSalary(undefined), undefined);
  });
});

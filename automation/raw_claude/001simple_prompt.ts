/**
 * Smallest possible example of calling Claude API directly (no Claude Code, no agent).
 *
 * Purpose: use monthly API credits included in Claude Ultra plan ($200) from own scripts.
 * These credits are separate from Claude / Claude Code usage limits: they are spent only by requests
 * authenticated with API key of the Console organization linked to the plan.
 *
 * Setup (claiming credits, creating API key, filling .env): see 001simple_prompt.md
 *
 * Steps:
 *   1. read and validate env vars
 *   2. send one prompt
 *   3. print answer to stdout, token usage to stderr
 *
 * Examples (run from project root):
 *
 *   NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts
 *     sends default prompt
 *
 *   NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts "What is the capital of France?"
 *     sends given prompt
 *
 *   NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts "List 3 colors" > answer.txt
 *     only the answer lands in the file, usage is still visible in the terminal
 *
 * Exit code: 0 - answer printed, 1 - invalid env var, API error, refused or truncated answer
 */

import Anthropic from "@anthropic-ai/sdk";
import { getThrow } from "envprocessor";

/**
 * getThrow() from envprocessor checks only if variable is defined, empty value has to be rejected separately
 */
function getNotEmpty(name: string): string {
  const value = getThrow(name).trim();
  if (!value) {
    throw new Error(`env var ${name} is empty, see 001simple_prompt.md`);
  }
  return value;
}

const prompt =
  process.argv[2]?.trim() || "Explain in two sentences what an API is.";

try {
  // both throw when variable is missing, empty or contains only whitespace
  const apiKey = getNotEmpty("ANTHROPIC_API_KEY");
  const model = getNotEmpty("CLAUDE_API_MODEL");

  const client = new Anthropic({ apiKey });

  const response = await client.messages.create({
    model,
    max_tokens: 16000,
    messages: [{ role: "user", content: prompt }],
  });

  // content is a list of blocks of different types (thinking, text ...), only text is the answer
  for (const block of response.content) {
    if (block.type === "text") {
      console.log(block.text);
    }
  }

  const { input_tokens, output_tokens } = response.usage;

  console.error(
    `\nmodel: ${response.model}, input tokens: ${input_tokens}, output tokens: ${output_tokens}`,
  );

  // refusal and truncation are returned as HTTP 200, so they don't throw
  if (response.stop_reason === "refusal") {
    throw new Error(
      `Claude refused to answer, category: ${response.stop_details?.category}`,
    );
  }

  if (response.stop_reason === "max_tokens") {
    throw new Error("Answer truncated, increase max_tokens");
  }
} catch (err: unknown) {
  if (err instanceof Anthropic.AuthenticationError) {
    console.error("Invalid ANTHROPIC_API_KEY:", err.message);
  } else if (err instanceof Anthropic.NotFoundError) {
    console.error("Not found, check CLAUDE_API_MODEL:", err.message);
  } else if (err instanceof Anthropic.RateLimitError) {
    console.error("Rate limited, try later:", err.message);
  } else if (err instanceof Anthropic.APIError) {
    // exhausted or unclaimed credits land here: "Your credit balance is too low ..."
    console.error(`API error ${err.status ?? ""}:`, err.message);
  } else {
    console.error("Error:", err instanceof Error ? err.message : String(err));
  }
  process.exit(1);
}

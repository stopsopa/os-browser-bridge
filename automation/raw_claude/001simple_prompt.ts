/**
 * Smallest possible example of calling Claude API directly (no Claude Code, no agent).
 *
 * Purpose: use monthly API credits included in Claude Ultra plan ($200) from own scripts.
 * These credits are separate from Claude / Claude Code usage limits: they are spent only by requests
 * authenticated with API key of the Console organization linked to the plan.
 *
 * Setup (claiming credits, creating API key, filling .env): see 001simple_prompt.md
 *
 * Prompt is read from stdin, so it can be multiline, come from a file or from another program.
 *
 * Steps:
 *   1. read prompt from stdin
 *   2. read and validate env vars
 *   3. send the prompt
 *   4. print answer to stdout, token usage to stderr
 *
 * Examples (run from project root):
 *
 *   echo "What is the capital of France?" | NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts
 *     sends given prompt
 *
 *   NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts < prompt.txt
 *     sends content of the file
 *
 *   echo "List 3 colors" | NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts > answer.txt
 *     only the answer lands in the file, usage is still visible in the terminal
 *
 *   NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts
 *     nothing piped: prints usage and exits with 1
 *
 * Exit code: 0 - answer printed, 1 - no prompt, invalid env var, API error, refused or truncated answer
 */

import { text } from "node:stream/consumers";
import Anthropic from "@anthropic-ai/sdk";
import { getTrimmedThrow } from "envprocessor";

// without this check script started with no pipe would silently wait for keyboard input
if (process.stdin.isTTY) {
  console.error(
    'Usage: echo "prompt" | node --env-file .env automation/raw_claude/001simple_prompt.ts',
  );
  process.exit(1);
}

try {
  const prompt = (await text(process.stdin)).trim();

  if (!prompt) {
    throw new Error("prompt provided on stdin is empty");
  }

  // both throw when variable is missing, empty or contains only whitespace
  const apiKey = getTrimmedThrow("ANTHROPIC_API_KEY");
  const model = getTrimmedThrow("CLAUDE_API_MODEL");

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

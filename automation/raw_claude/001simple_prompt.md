# Claude API using credits from Claude Ultra plan

`001simple_prompt.ts` reads prompt from stdin, sends it to Claude API and prints the answer.

Ultra plan includes $200 of API credits per month, but they have to be claimed first.
They land in a **Claude Console organization** (platform.claude.com), which is separate from claude.ai.
The script authenticates with an API key created in that organization.

## 1. Claim the credits (once)

1. Open https://claude.ai in a web browser (not in the mobile app) and log in to the account with Ultra plan.
2. Go to **Settings > Billing**.
3. In the **API credits** section select the Console organization which should receive credits.
   If you don't have one, create it during this step or earlier at https://platform.claude.com.
   You need **Admin** or **Billing** role in it.
4. Accept the terms by linking.

> **Careful:** plan can be linked to only one organization and you can't change it later yourself, only support can.

No **API credits** section? New subscribers can claim after 7 days on the plan. After that contact support.

## 2. Check that credits arrived

Open https://platform.claude.com/spending/billing (make sure the linked organization is selected).
Credits are listed under **Promotional credits** with amount and expiry date. Payment method is not required.

## 3. Create API key

1. Open https://platform.claude.com/keys/api-keys in **the same organization** you linked in step 1.
   Key from any other organization will not use these credits.
2. Create a key, name it e.g. `os-browser-bridge`.
3. Copy it right away (starts with `sk-ant-`), the full value is shown only once.

## 4. Fill `.env` in the project root

```bash
ANTHROPIC_API_KEY="sk-ant-..."
CLAUDE_API_MODEL="claude-opus-5-5"
```

| variable            | required | where to get it                          |
| ------------------- | -------- | ---------------------------------------- |
| `ANTHROPIC_API_KEY` | yes      | step 3                                   |
| `CLAUDE_API_MODEL`  | yes      | pick from the table below                |

Script stops with an error if any of them is missing or empty.

| model               | input $ / 1M tokens | output $ / 1M tokens |
| ------------------- | ------------------- | -------------------- |
| `claude-fable-5-2`  | 8.00                | 40.00                |
| `claude-opus-5-5`   | 4.00                | 20.00                |
| `claude-sonnet-5-5` | 2.00                | 10.00                |
| `claude-haiku-5-5`  | 0.10 (prompts up to 100K tokens) | 0.50    |

Current prices: https://platform.claude.com/docs/en/about-claude/pricing

Variables already exported in the shell win over `--env-file`.
Don't export `ANTHROPIC_API_KEY` globally (`.zshrc` etc.): Claude Code can pick it up and bill the API
organization instead of using your plan.

## 5. Run

From the project root:

```bash
pnpm install

echo "What is the capital of France?" | NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts

# prompt from a file
NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts < prompt.txt

# multiline prompt
NODE_OPTIONS= node --env-file .env automation/raw_claude/001simple_prompt.ts <<'EOF'
Translate to French:
good morning
EOF
```

Spending: https://platform.claude.com/spending/cost

## The same without the script

```bash
(
  set -a; . ./.env; set +a
  curl https://api.anthropic.com/v1/messages \
    -H "x-api-key: $ANTHROPIC_API_KEY" \
    -H "anthropic-version: 2023-06-01" \
    -H "content-type: application/json" \
    -d '{
      "model": "claude-opus-5-5",
      "max_tokens": 16000,
      "messages": [{ "role": "user", "content": "What is the capital of France?" }]
    }'
)
```

## What the credits cover

- Covered: Claude API, Managed Agents, Claude Agent SDK, playground in the Console.
- Not covered: Claude Code, extra usage in Claude apps, Claude on AWS / Google Cloud / Azure.
- Unused credits expire at the end of each billing cycle, no rollover.
- When they run out, requests fail until the next cycle. Nothing is charged to the Claude plan.
  Only if you bought credits or turned on auto-reload in the Console, these are used next.

## Errors

| message                              | what to do                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------- |
| env var not defined or empty         | step 4, also check that you run it with `--env-file .env`                                   |
| `Invalid ANTHROPIC_API_KEY`          | key is wrong or deleted, create a new one (step 3)                                          |
| `Your credit balance is too low ...` | credits not claimed, used up, or the key belongs to a different organization (steps 1 - 3) |
| `Not found, check CLAUDE_API_MODEL`  | typo in the model name                                                                      |

## Sources

- https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers
- https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans

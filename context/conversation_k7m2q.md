# Conversation Context

## Overview

Example scripts in `automation/raw_claude/` calling Claude API directly, paid from API credits included in user's Claude Ultra plan ($200/month).

## Facts

- Credits are claimed on claude.ai (Settings > Billing > API credits) by linking one Console organization; only support can change the link. API key must come from that organization.
- Credits don't cover Claude Code and don't roll over. Source: https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers
- `.env` is tracked in this public repo on purpose: encrypted by git filter `gitz` (`filter.gitz.required=true`).

## Requirements

- Keys live in root `.env`, loaded with `node --env-file .env`, read with `envprocessor`, each validated as not empty with built-in `getTrimmedThrow` (no custom validation helpers when envprocessor has a method for it).
- envprocessor >= 1.12.0 is required; it has no `getIntegerThrowInvalid`, don't import it in `server/public/*.html`.
- `001simple_prompt.ts` takes the prompt from stdin only (no argument, no default prompt).
- Setup documented step by step in `.md` next to the script.

## Current State

- `001simple_prompt.ts` and `001simple_prompt.md` written; `ANTHROPIC_API_KEY` in `.env` is an empty placeholder for the user to fill.
- Not verified: real API request (needs the key).

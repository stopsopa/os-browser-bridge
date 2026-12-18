# Conversation Context

## Overview
Question (not project code): where Google keeps remembered "Signed out" accounts on the accounts.google.com "Choose an account" page, how to clear it, and how to change which account is default (first).

## Established Facts and Knowledge
- Remembered account list is stored in browser cookies of accounts.google.com (account chooser cookies, e.g. ACCOUNT_CHOOSER / LSOLH), not server-side; per browser profile.
- Removal: "Remove an account" on chooser page, or delete cookies for accounts.google.com / google.com.
- Default account (authuser=0) = first account signed in during session. To change: sign out of all, sign in preferred account first, then add others.

## Current State
Answered; no code changes.

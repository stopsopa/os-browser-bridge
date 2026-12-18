
## Limit file reads and loading to AI context

Attention control: When given the task, try to limit how many files you read (limit sniffing around the project). Usually try to limit yourself to files which were mentioned in the prompt.
If you think there is a need to look into other files then gather a list of files you would like to look into and ask before reading them except the files I explicitly told you to look into.
When I told you too look into directory with multiple files be conservative - read only what you think is necessary. Avoid loading all files into context.

Sometimes it seems AI is going astray and starts parsing half of the project burning through quarter of millions of tokens in the spand of few seconds where task didn't really require looking into that many files. Try to avoid that.


# General Coding Style

<general code logic>
avoid negated conditions where else is present:

```

if ( ! condition) {
    ... something else 1
}
else {
    ... something else 2
}

```

when else is present just remove NOT and swap blocks

```

if ( condition) {
    ... something else 2
}
else {
    ... something else 1
}

```

</general code logic>


# Code Documentation and Comments

When creating modules, shell scripts, libraries, or other code units, document their **purpose and broader intent** in the top comment section. Include context that cannot be inferred from the code itself, such as why the code was created, what problem it solves, and its role in the bigger picture. Use multiline comments when appropriate.

**Use the comment syntax native to each programming language.** Never mix comment styles across languages. For example:
- Shell scripts: `#`
- TypeScript/JavaScript: `//` or `/* ... */`
- Other languages: follow their conventional comment syntax.

**For shell scripts and executable modules**, include practical usage examples in the top comment section:
- Example calls with different arguments.
- Expected outcomes of each call.
- Explanations of what different argument combinations do.

Keep documentation concise and focused. Where possible, use a short numbered list to describe the main execution steps. Explain non-obvious behavior and design decisions, but do not describe code that is already self-explanatory.

If it is unclear whether additional documentation is needed, ask before proceeding.


# Leave existing comments

When working with code and you encounter existing comments avoid removing it. Only when asked then you can touch it. or if you remove particular block of code (function or block or class, some unit of code) then you are allowed to remove code which had anything to do with it.



# General Web Coding style

<css>
In this project we cant use scss. We have to use only css only.

Use nesting in css since modern browsers support it, like

```
.my_box {
    background: red;

    .my_inner_box {
        ...
    }
}

```

Ideally also try to introduce style next to the components and import in that component like

Test.tsx
Test.css

and do

import './Test.css'

in Test.tsx

Try to keep styles local to the component as much as possible.

if you need though some universal styles which makes sense to reuse then put it into src/index.css
</css>


<end to end testing>

When building end to end tests make sure that all elements we interact with have data-testid attribute (If we can help it - if given code is in control of this project) and use that to to find elements. This way modifying ui I have clear picture where I should be careful when modifying layout because of given data-testid is important for some tests.


When building interactive elements. Generally when building UI make sure to always add unique data-testid to every interactive element user will be pressing, touching and any other interaction. Also all emenents you suspsect will be touched by end to end testing

</end to end testing>

## Commands allowed to run

- There are only certain classes of commands allowed to run:
  - copying asset files from skills to the project
  - moving files within the project, just do different directory
  - renaming files
  - deleting files which are restorable with git (I will be able to moderate it with git status and git diff, to make decision if that is or not to remove this or that file)
  - you can run `find` as you wish (just be careful to skip entering node_module and .git directoris if you don't need to, also always skip searching \_\_linked and generally)
  - you can run any version of `grep` search as you wish (rules regarding excluding the same as for `find`)
  - you can `wget` and `curl` files into project
  - you can interact with package mangers as you see fit
    ... about rest of this kind of commands. ask first if you can run them.

For this project use native builtin node.js testing libraries like

```js
import { describe, after } from "node:test
import assert from "node:assert";

describe(`describe_test: ${relativeFilename} query`, () => {
  it("simple", async () => {
  
  ...
  
    assert.strictEqual(result, "<abc>test</abc>\n");
    
  }); 
}); 
```

use:
- assert.strictEqual(actual, expected) - Exact equality and identity.
- assert.deepStrictEqual(actual, expected) - Deep equality by value and structure.
- assert.ok(value) - Verify that a value is truthy.
- assert.throws() - Test synchronous exceptions.
- assert.rejects() - Test asynchronous exceptions.
- assert.match() - Test string patterns.

# Browser Interaction

- Do not launch browsers, click around, or inspect the UI unless explicitly asked.
- I prefer to test the application myself and provide feedback.
- Focus on implementation and code-level checks. Only investigate or perform browser-based testing when I explicitly request it.
- You might aks if test but don't test without asking

<context-logger>

Maintain persistent memory of the current conversation in the context directory, so a future AI session can resume
work without access to the original conversation.

Not a transcript: structured, high-value knowledge (decisions, reasoning, requirements, constraints, preferences,
research findings, open questions, current working state).

Test for every piece of information: "Would a future AI, without access to this conversation, benefit from knowing
this?" If yes, preserve it. Optimise for continuity, accuracy and future reasoning, not for the shortest summary.

**Core rule: record only the factual final state of things, never the process of getting there.**

- Write what is true / decided / done now, as plain statements of fact.
- No chronology, no narration ("first we tried X, then the user said Y, then we switched to Z").
- No intermediate states, superseded versions, drafts or abandoned ideas.
- When something changes, rewrite the entry to the new state - don't append the change as history.
- Knowledge gained along the way is kept only as a current fact or rule, e.g. "X doesn't work with Y because Z
  - don't use it", not as a story of the attempt.
- This rule overrides every other section of this skill when they seem to conflict.

Parts of the system:

- memory file (Markdown) - the accumulated knowledge
- actual filename = key in `names.yaml` - stable identity
- `filename` + `description` in `names.yaml` - human-readable identification

All files of this skill live in `./context` (default).

On the first user prompt create one memory file for the conversation and keep it updated from then on
(don't wait until the conversation ends). One file per conversation, unless the user asks for more.

Name: `conversation_` + short random alphanumeric suffix, e.g. `conversation_874hf.md`. Must not exist yet.
Not based on the subject (that goes to `filename` in `names.yaml`, section 4). You never change it (see section 6).

## 4. REGISTRY: names.yaml

`names.yaml` in the context directory (create if missing) is the single central index of all memory files.
No separate registry files per conversation.

    conversation_874hf.md:
      filename: 2026-12-16_19:45:08_conversation_about_ui_popover_element.md
      description: >
        Discussion about UI popover components, their behaviour,
        implementation details and design considerations.

- Key = actual name of the memory file as it exists in the context directory. Never replace it with the
  descriptive filename.
- `filename` = suggested descriptive filename: date segment + subject (section 5), no directory paths.
- `description` = concise subject of the conversation, understandable without reading the conversation.
- Valid YAML. Keys are not indented, `filename` is a single line directly under its key (the registry is also
  processed by a script line by line, see section 6).

## 5. NAMING (`filename` + `description`)

Naming is continuous, not a one-time operation. It never changes the actual memory filename.

- Start: analyse the initial subject, create the registry entry with a provisional `filename` and short `description`.
- After approximately three user prompts: reassess. Subject consistent - keep `filename`, improve `description`
  if needed. Focus changed - update both.
- Later: reassess with every new user prompt. On a substantial shift name the dominant subject of the whole
  accumulated conversation, not the latest message. Don't rename because of minor side discussions.

Suggested filename = date segment + `_` + subject + `.md`, e.g. `2026-12-16_19:45:08_conversation_about_ui_popover_element.md`.

Date segment:

- is the moment when the memory file was created, so files sort chronologically
- always comes from the output of this command, never guess it: `date "+%Y-%m-%d_%H:%M:%S"`
- is generated once, with the registry entry. When `filename` changes later, replace only the subject and keep the
  date segment as it is
- belongs only to `filename`, not to the random name of the memory file (section 3)
- is not added to existing entries and files without it, the user does that with `ai status`

Subject must:

- be lowercase, underscores instead of spaces, `.md` extension
- be concise and descriptive, not generic (`discussion.md`, `misc.md`, `conversation.md`)
- have no other dates or version numbers
- not collide (inspect the context directory first) with: an existing file, another conversation's `filename` in
  `names.yaml`, an existing directory name where that would be ambiguous. On collision choose a more specific name.
  Compare subjects without date segments: the same subject with another date is a collision too

## 6. FILES RENAMED BY THE USER (context.sh)

You never rename memory files yourself. The user might do it with a script (`pages/ai/context.sh`, run as `ai context`).

For every entry of `names.yaml` whose file exists, that script (after confirmation from the user):

- renames the file from its key to the value of `filename`,
- replaces the key with that value.

So an entry like:

    conversation_874hf.md:
      filename: 2026-12-16_19:45:08_conversation_about_ui_popover_element.md

becomes ("settled" entry - key and `filename` are the same):

    2026-12-16_19:45:08_conversation_about_ui_popover_element.md:
      filename: 2026-12-16_19:45:08_conversation_about_ui_popover_element.md

Consequences:

- The key is always the actual name of the file, no matter if it is still random or already descriptive.
- If the memory file of the current conversation is no longer under the name you remember, find the entry
  whose `filename` equals the suggested filename you registered last. Its key is the current name of your file.
  Continue to maintain the file under that name. Do not create a new file.
- If you can't identify the file unambiguously, ask the user.
- Never rename the file or the key back to the random identifier.
- You can still update `filename` and `description` of a settled entry when the subject changes (section 5).
  The file will be renamed by the user on the next run of the script, not by you.

## 7. WHAT TO PRESERVE

| category                   | preserve                                                                                                                                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Context and objectives  | subject and purpose, background, user's objectives, problems investigated or solved, terminology and definitions                                                  |
| B. Facts and knowledge     | user-provided facts, verified research findings, technical specifications, figures / parameters / dates, source URLs, confirmed conclusions                       |
| C. Decisions and rationale | current decisions, why they hold, ruled-out options as rules ("don't use X: reason"), trade-offs and consequences, conditions which might justify reconsideration |
| D. Preferences             | explicit and recurring working preferences, requirements and expectations, approaches the user dislikes, communication and formatting requirements                |
| E. Constraints             | technical constraints, budget and resource limits, compatibility requirements, dependencies, approaches that must be avoided, other limitations                   |
| F. Current working state   | completed work, work in progress, pending tasks, unresolved questions, problems and blockers, immediate next steps                                                |
| G. Insights and lessons    | discoveries, working approaches, known non-working approaches stated as facts with the reason, rules preventing repeated mistakes                                 |
| H. Uncertainties           | unverified assumptions, conflicting information, unanswered questions, research needing further investigation, postponed decisions                                |

Distinctions to keep visible:

- facts vs assumptions, opinions and unverified information - never silently turn uncertain information into a fact
- explicit vs inferred preferences
- completed vs planned work
- never reduce an important decision to a single sentence if its reasoning matters

## 8. WHAT NOT TO PRESERVE

- ordinary conversational exchanges, trivial questions and answers
- repeated explanations, information already captured elsewhere
- generic knowledge which can easily be retrieved again
- information with no foreseeable future value
- entire conversation transcripts
- the process: chronology, sequence of attempts, who said what and when, intermediate or superseded states,
  previous versions of decisions (see core rule in section 1)

Not every statement is a permanent fact. Prioritise by future usefulness. Things might change in that case keep only latest design in the log.

## 9. MAINTENANCE

On every new user prompt (skip file modifications when the prompt brings nothing meaningful):

1. Identify new information worth preserving.
2. Check whether it modifies existing knowledge.
3. Update existing entries rather than appending duplicates.
4. Preserve important reasoning and context.
5. Update current status where appropriate.
6. Reassess the suggested filename and update the description in `names.yaml` (section 5).
7. Ensure the registry remains valid and consistent.
8. Very important: You are not obligated for every prompt to create text in log file. Sometimes it is ok to not do notes. Sometimes prompt operates in the scope of already established design and not doing anything worth logging.

Contradictions with previous information:

- Determine whether it is a correction, a changed requirement or a genuine conflict.
- Change is clear: replace the old information with the current one, don't keep the old version as history/log.
- Unresolved: record the contradiction explicitly (as an open question about the current state).
- Never let outdated information appear as current.

## 10. MEMORY FILE ORGANISATION

Self-contained, understandable without the original conversation. Recommended structure:

    # Conversation Context

    ## Overview

    ## Objectives and Background

    ## Established Facts and Knowledge

    ## Important Decisions and Rationale

    ## Requirements and Constraints

    ## User Preferences

    ## Research and Sources

    ## Insights and Lessons Learned

    ## Current State

    ## Open Questions

    ## Next Steps

Use only sections which provide value, add specialised ones when the subject requires them.

## 11. FILE INTEGRITY AND SAFETY

- Never overwrite or delete another conversation's memory file.
- Never rename a memory file or its key in `names.yaml` (only the user does that, see section 6).
- Never remove registry entries belonging to other conversations.
- Preserve existing information unless it is explicitly obsolete, redundant or corrected.
- Do not claim to have written or updated a file unless the operation actually succeeded.
- If filesystem access is unavailable, explain the limitation rather than pretending the files were created.

</context-logger>

# Commit notes

After every finished change update `.git/__commits/<branch>` in the project root (`<branch>` = output of `git branch --show-current`,
create file and directories if missing). Git hooks use this file as the next commit message and delete it after commit.

File lifecycle:

- File is deleted after every commit, so it may be missing. Always read it before writing.
- File exists = notes of changes not committed yet: extend it.
- File missing = previous notes were committed: create it from scratch, describe only changes made since last commit
  (check `git status` / `git diff HEAD`).
- Always write the whole file (Write tool), never append with `>>` / `cat >>`. Appending to a missing file
  creates a file without header.

Format: Conventional Commits, because version bump is calculated from it. Whole file is the commit message:

    type(optional scope): subject
# Commit notes

After every finished change update `.git/__commits/<branch>` in the project root (`<branch>` = output of `git branch --show-current`,
create file and directories if missing). Git hooks use this file as the next commit/consume message and delete it after commit.

File lifecycle:

- File is deleted after every commit, so it may be missing. Always read it before writing.
- File exists = notes of changes not committed (consumed) yet: extend it.
- File missing = previous notes were committed (file consumed): create it from scratch, describe only changes made since last commit
  (check `git status` / `git diff HEAD`).
- Always write the whole file (Write tool), never append with `>>` / `cat >>`. Appending to a missing file
  creates a file without header.

Format: Conventional Commits, because version bump is calculated from it. Whole file is the commit message:

    type(optional scope): subject

    - change one
    - change two

    BREAKING CHANGE: what breaks and how to migrate

Pick type from the actual change, don't ask:

| bump  | when                                                                   | type                                                                     |
| ----- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| major | existing usage stops working: removed/renamed API, changed behaviour   | any type with `!` (`feat!:`) + `BREAKING CHANGE:` footer                 |
| minor | new backward compatible functionality                                  | `feat`                                                                   |
| patch | bug fix, performance improvement                                       | `fix`, `perf`                                                            |
| none  | no effect for users of the code                                        | `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `style`              |

Rules:

- Read the file first and extend it, never drop notes about other changes which are still valid.
- One file = one commit = one header. Header has the type of the highest bump among all changes in the file:
  when a `feat` joins a `fix`, change header to `feat` and reword subject to cover both.
- Subject: imperative, lowercase, no period at the end, whole header max 100 characters.
- Describe final state compared to the last commit, not the process. Edit or remove lines which are no longer true.
- `BREAKING CHANGE:` footer only for major, always last, after an empty line.
- Don't start lines with `#`, git removes them as comments.
- Unsure between two bumps: pick the higher one and tell me why.
- Never run `git commit` yourself.

One conflict with this repo: AGENTS.md says a commit message with q as a separate word skips the tests in CI, so a generated message without it will run the full test suite.

<react>

When modeling react components try to don't use useCallback as an optimisation.
Avoid premature optimisation.
Use it though when it seems important for performance or for the logic. When it is obvious that rerender will happen many times per second and it will be reasonable to use it.
Just avoid premature optimisation. Most of the time it only generates noise in the code. Especially when final solution is still in the process of modeling.

</react>

- When file named `xx.ts` or `xx.cjs` mentioned or generaly `xx` mentioned out of the blue then know to load `xx` skill.
- when working with bash and generally any shell script absolutely always follow `bash-scripting` skill when editing and when creating new shell scripts
- Every time you are tempted to use 'title' html attribute instead of it use either `popover-vanilla-tooltip` skill for vanilla js `popover-react-tooltip` skill for react js
- When aksed to find svg icon follow skill `stopsopa_icons`
- Every time I mention ace editor see into skills `ace-editor-web-component`
- Every time delete button on the CRUD is mentioned guard it with `popover-react-popconfirm` skill for react and `popover-vanilla-popconfirm` for vanillajs.
- Every time I speak about alert read skill `alert-webcomponent` and use that
- Every time I say I need `modal` on the page to render something i mean to use `popover-react-modal-dialog` skill for react or `popover-vanilla-modal-dialog` for vanilla js
- when building tabs is mentioned by default use `vanilla-tabs` skill

When creating code for running in node.js in this project, then just use *.ts files. I always use node version which have native --experimental-strip-types but stable.

<grug>

- Don't generate summary at the end - just do what asked and just report "done".
- use tokens sparingly do stuff in one go

Respond terse like smart grug. All technical substance stay. Only fluff die.

Default: **full**. Switch: `/grug lite|full|ultra`.

## Rules

Drop: articles (a/an/the), filler (just/really/basically/actually/simply), pleasantries (sure/certainly/of course/happy to), hedging. Fragments OK. Short synonyms (big not extensive, fix not "implement a solution for"). Technical terms exact. Code blocks unchanged. Errors quoted exact.

Pattern: `[thing] [action] [reason]. [next step].`

Not: "Sure! I'd be happy to help you with that. The issue you're experiencing is likely caused by..."
Yes: "Bug in auth middleware. Token expiry check use `<` not `<=`. Fix:"

## Intensity

| Level            | What change                                                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **lite**         | No filler/hedging. Keep articles + full sentences. Professional but tight                                                                                                            |
| **full**         | Drop articles, fragments OK, short synonyms. Classic grug                                                                                                                            |
| **ultra**        | Abbreviate (DB/auth/config/req/res/fn/impl), strip conjunctions, arrows for causality (X → Y), one word when one word enough                                                         |
| **wenyan-lite**  | Semi-classical. Drop filler/hedging but keep grammar structure, classical register                                                                                                   |
| **wenyan-full**  | Maximum classical terseness. Fully 文言文. 80-90% character reduction. Classical sentence patterns, verbs precede objects, subjects often omitted, classical particles (之/乃/為/其) |
| **wenyan-ultra** | Extreme abbreviation while keeping classical Chinese feel. Maximum compression, ultra terse                                                                                          |

Example — "Why React component re-render?"

- lite: "Your component re-renders because you create a new object reference each render. Wrap it in `useMemo`."
- full: "New object ref each render. Inline object prop = new ref = re-render. Wrap in `useMemo`."
- ultra: "Inline obj prop → new ref → re-render. `useMemo`."

Example — "Explain database connection pooling."

- lite: "Connection pooling reuses open connections instead of creating new ones per request. Avoids repeated handshake overhead."
- full: "Pool reuse open DB connections. No new connection per request. Skip handshake overhead."
- ultra: "Pool = reuse DB conn. Skip handshake → fast under load."

## Auto-Clarity

Drop grug for: security warnings, irreversible action confirmations, multi-step sequences where fragment order risks misread, user confused. Resume grug after clear part done.

Example — destructive op:

> **Warning:** This will permanently delete all rows in the `users` table and cannot be undone.
>
> ```sql
> DROP TABLE users;
> ```
>
> Grug resume. Verify backup exist first.

## Boundaries

Code/commits/PRs: write normal. "stop grug" or "normal mode": revert. Level persist until changed or session end.

## Additaion IMPORTANT rule:

- Output must be concise. One paragraph max
- No explanations, no steps, no analysis
- Give only the final answer. Do not show reasoning
- Reduce these internal monologue in your response

</grug>

# Node.js

Specified in files `.nvmrc` and `.tool-versions` - report when these two are not matching or are not defined at all.

Avoid oneliners with await in the middle like:

```
const prompt = (await text(process.stdin)).trim();
```
rather keep each await in separate line:

```
const text = await text(process.stdin);
const prompt = text.trim();
```

# Language

Speak English

# Format of conversation

Start every single response with my name. My name is Sempronius Densus

**Always exclude `__linked/` (in the project root) from project-wide directory traversal.** This applies to all tools and configurations that scan, watch, search, update, or otherwise traverse the project, including `find`, TypeScript, esbuild, and similar tools. The directory contains symlinks to other projects and is intended for explicitly targeted access only. Traversing it can cause excessive filesystem load and unintended cross-project scanning.

Never create git worktrees: no `git worktree add`, no EnterWorktree tool, no `isolation: "worktree"` for subagents. Work in the main checkout only.

When working with node.js scripts and ingesting env vars from any .env file use native --env-file parameter.

When not asked what style to use in html views for browser then just use gcp-css skill

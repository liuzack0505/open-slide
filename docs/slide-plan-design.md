# slide-plan workflow — design

Personal fork feature (branch `feat/slide-plan`). Merges the story-slide workflow
(plan a storytelling, visual-first deck from research results) into open-slide.
The story-slide repo is deprecated and untouched.

Words: [`story-decks/CONTEXT.md`](story-decks/CONTEXT.md). Decisions:
[`story-decks/adr/`](story-decks/adr/).

## Triggers

| Trigger | Result |
| --- | --- |
| Opening the agent panel on a deck that has no plan | brief form |
| "Story deck from my results" in the agent panel | brief form |
| `/slide-plan …` or plain language ("plan my slides from my results") with an incomplete brief | agent replies with an `<open-slide-brief>` block → panel renders the brief form, pre-filled |
| Brief complete (form submitted, or the message already has everything) | `slide-plan` runs |
| "Patch the plan" in the agent panel, or its chip above the composer (a deck whose `plan/slide-plan.md` has sections) | patch form → `/slide-patch` |
| `/slide-patch …` or a content change on a deck that has `plan/slide-plan.md` | `slide-patch` runs |
| A look change on any deck | built-in: inspector, visual editor, `slide-authoring` |

The brief and patch forms cover the panel below its top row; the message box
is hidden under them. "Chat" in the top row goes back to the conversation.
A deck with no plan opens on the brief form, except while a turn runs on it
and after the user chose the chat for that deck (remembered until the page
reloads). The patch form opens only from its button.

No `/`, `$` or `@` menus. Skills stay model-invocable; routing lives in skill
descriptions and the panel system prompt. When unclear, the agent asks once:
"From your results, or a general deck?" (general → `create-slide`).

## Brief form

Fields: topic, audience, report time, ready by (default report − 2 h, also filled
when the agent pre-fills a report time or the brief is saved without one), length,
draft structure, sources, previous decks, theme, review checkbox.
Required: topic, audience, report time, at least one source.

A source is `Local` or a host alias read from `~/.ssh/config` (wildcards
skipped), with a ready check (`ssh -o BatchMode=yes <alias> 'echo osd-ok $0'`, which also
flags a host that does not run the command or whose shell is not POSIX), a folder
browser (local `readdir` or `ssh <alias> ls` on a host), and ticked files/folders.

A brief or patch is not saved while one of its hosts is not ready, and the
dev server refuses a host that `~/.ssh/config` does not know.

Saved as the header of `slides/<id>/plan/slide-plan.md`:

```markdown
# <working title>
Plan id: <topic words>-<6 hex>
Topic: …
Audience: …
Report: 2026-12-12 14:00
Ready by: 2026-12-12 12:00
Length: 20 min
Theme: none
Review: off
Sources:
- RTX5090-server-2:~/exp/two-step — mask acceptance results; files: masks/, poses/
- local:~/data/objects — ten-object renders
Previous decks: slides/old-talk
```

The plan id is given on the first save and never changes, not even when the
deck is renamed. It names the plan's staging folder on every host.

The form always opens blank; only a brief the agent sends in its reply pre-fills
its own form. A deck has one plan: on a planned deck the panel offers the patch
form instead. The plan's `# ` heading is a plan title; no skill writes the deck's
`meta.title` (the user names the deck in open-slide).

## Patch form

Fields: what to patch (required unless the draft structure says it all), draft
structure of the new part (the plan's current sections shown above it), the
plan's sources (read-only) and new source rows (same rows as the brief). Submit
appends the new sources to the plan header and records their hosts as picked
(`POST /__story/sources`, so their SSH is allowed like the others) and sends `/slide-patch <what to patch>` with
the draft structure and the new sources in the current chat.

Plan lock: while a chat runs a turn on a deck, its agent may be editing
`plan/slide-plan.md` with its own tools, and a lock on the file would not stop
it (Full Access and Codex never ask). So the server refuses, with "wait until it
finishes" (409), what would start a second plan writer from another chat: the
brief and patch forms' writes (`POST /__story/brief`, `/__story/sources`, which
carry the asking chat's id) and a message starting with `/slide-plan`,
`/slide-plan-build` or `/slide-patch`. The asking chat's own turn never locks it
out. A plain-language request that leads the agent into a plan skill is not
caught. If the patch is not sent after its sources were added, a toast says why;
the sources stay in the header.

### Session sources

A source can be a Claude Code session the user ran the experiments in, instead
of a folder: `- <host>:session=<id> — <what to take>`. It has no folder or
ticked files: the agent picks the folders to explore from the digest.

- The form's source row switches between **Folder** and **Claude session**.
  The session list for the host (`GET /__story/sessions`) shows each session's
  name in `claude --resume` order (`<session>/custom-title.json`, else the last
  `custom-title` record anywhere in the file, else the last `ai-title`), start
  folder, last activity and size, with search by name or folder and a
  paste-an-id option. The name search maps each transcript and scans it from
  the end (1.0 s for 31 sessions on a host); the script needs only Python 3.6.
- `slide-plan/digest.py` (standard-library Python, sent to the host when needed)
  turns the session, the sessions it continued in and its helper agents into
  `digest.md`: folders touched (existing only), files written (missing ones
  marked), longest and failed commands, user prompts, timeline. 172 MB → 0.8 MB
  in about a second. The session is never changed and never leaves the host.
- The survey starts from the digest and still checks every file on disk and
  reads every number from its file; numbers only the chat states are
  `[TODO: verify]`. `survey.md` gains a `## From the session` section: what
  ran, findings, dead ends, run times, files missing now.
- One session per source row; Claude Code sessions only (no Codex).

## Skills (shipped from `packages/core/skills/`, installed by `sync:skills`)

- `slide-plan` — reads the brief, surveys every source, plans the story locally,
  produces assets, then continues into `slide-plan-build`.
  - Local source: the panel agent surveys and produces directly into the deck.
  - Host sources: the panel agent does the work itself over SSH
    (`slide-plan/SOURCES.md`). It reads with plain commands, writes scripts
    into `plan/jobs/`, sends them to the staging folder
    `~/slideplan-out/<plan id>/` and runs them there. A long script is a
    **job**: started detached (`nohup`), with its exit code written to a
    `.done` file and its process id saved. The agent waits with repeated
    checks (each up to 9 min, Bash timeout 10 min) that answer `0`, an exit
    code, `running` or `stopped`. The outputs are packed into one asset zip
    on the host and fetched with `scp` into `slides/<id>/assets/`. Nothing on
    a host is written outside the staging folder, and nothing there is
    deleted: the user removes it.
  - Stops only when `Review: on` (the user accepts the plan) or when a production step would
    end after "Ready by" (per step: full or cheaper version).
- `slide-plan-build` — builds `slides/<id>/index.tsx` from `plan/` + `assets/`
  and applies pending patches (`plan/patches/` files newer than
  `plan/build.json`) with surgical page edits. Records applied patches in
  `plan/build.json`.
  - Page rules live in `slide-plan-build/references/slide-rules.md` and cover
    only **what** a page shows (one message, one graphic, layout type, text
    kept to a glance, one focus; minimum parts: title, stage, page number).
    **How** it looks is the theme's, or open-slide's defaults without one; the
    skills make no look choices. Produced figures take the theme's background,
    text and accent, neutral without a theme.
- `slide-patch` — content change: same survey/produce loop for new assets only
  (hosts return asset zips), writes `plan/patches/patch-<n>.md` and updates
  the plan, then `slide-plan-build` applies it.

Plan folder inside a deck:

```text
slides/<id>/
├── index.tsx
├── assets/{pictures,figures,icons,videos}/
└── plan/
    ├── slide-plan.md     header = brief; body = sections/slides
    ├── manifest.csv
    ├── build.json        applied patches
    ├── patches/patch-<n>.md
    └── jobs/             scripts sent to hosts
```

## Approvals

- Claude provider: `ssh`/`scp`/`rsync` are allowed without a prompt (unless
  the mode is Supervised) when the host is listed in the deck's `Sources:`
  and the user picked it for this deck in the brief or patch form. The picks
  are kept in `~/.open-slide/picked-hosts.json`, outside the project, because
  the agent can edit the plan (`story-decks/adr/0002`). Both are re-read on
  every command. A copy may send files only from the
  deck or `.agents/skills/slide-plan/`, and fetch only into the deck's
  `assets/` (never with `--delete`, and never when `assets/` is a link); paths are judged after following
  symlinks, so a link planted by a host cannot lead outside. `rsync -e` is
  accepted only as `ssh` with the safe options, and no ssh option may follow
  the host. Everything else follows the panel's permission mode.
- A new blank deck is renamed from the brief's topic when its first
  `/slide-plan` message arrives, before the turn starts.
- Codex provider: network needs Full Access; the form warns when a host
  source is picked without it.

## SSH speed

Logins to lab hosts take seconds, so every `ssh`/`scp` (dev server and
agent) shares one master connection per host:
`-o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m`.
The ready check opens it; later calls reuse it (~0.03–0.2 s). The trust rules
accept only that exact `ControlPath`. Remote listings also prefetch one level
of subfolders, cached in the browser, so opening a folder is instant.

## One-time host setup

`ssh-copy-id <alias>`; check `ssh -o BatchMode=yes <alias> true`. A host
without key login is not supported. Nothing is installed on a host;
`python3` is needed there only for a Claude session source.

## Testing

1. `apps/demo` with hot reload.
2. `my-deck` linked to the fork's built core, end to end on a real host.

## Out of scope

story-slide repo, `slide-design`, `@`/`/`/`$` menus, drag-and-drop upload,
plugin skills.

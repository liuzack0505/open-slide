# slide-plan workflow — design

Personal fork feature (branch `feat/slide-plan`). Merges the story-slide workflow
(plan a storytelling, visual-first deck from research results) into open-slide.
The story-slide repo is deprecated and untouched.

## Triggers

| Trigger | Result |
| --- | --- |
| "Story deck from my results" in the agent panel (new blank deck or an existing deck) | brief form |
| `/slide-plan …` or plain language ("plan my slides from my results") with an incomplete brief | agent replies with an `<open-slide-brief>` block → panel renders the brief form, pre-filled |
| Brief complete (form submitted, or the message already has everything) | `slide-plan` runs |
| "Patch the plan" in the agent panel, or its chip above the composer (a deck whose `plan/slide-plan.md` has sections) | patch form → `/slide-patch` |
| `/slide-patch …` or a content change on a deck that has `plan/slide-plan.md` | `slide-patch` runs |
| A look change on any deck | built-in: inspector, visual editor, `slide-authoring` |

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
flags a server whose shell is not POSIX), a folder
browser (local `readdir` or remote `ssh <alias> ls`), and ticked files/folders.

Saved as the header of `slides/<id>/plan/slide-plan.md`:

```markdown
# <working title>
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

The form always opens blank; only a brief the agent sends in its reply pre-fills
its own form. A deck has one plan: on a planned deck the panel offers the patch
form instead. The plan's `# ` heading is a plan title; no skill writes the deck's
`meta.title` (the user names the deck in open-slide).

## Patch form

Fields: what to patch (required unless the draft structure says it all), draft
structure of the new part (the plan's current sections shown above it), the
plan's sources (read-only) and new source rows (same rows as the brief). Submit
appends the new sources to the plan header (`POST /__story/sources`, so their
SSH is approved like the others) and sends `/slide-patch <what to patch>` with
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
  the end (1.0 s for 31 sessions on a server); the script needs only Python 3.6.
- `slide-worker/digest.py` (standard-library Python, shipped with the worker)
  turns the session, the sessions it continued in and its helper agents into
  `digest.md`: folders touched (existing only), files written (missing ones
  marked), longest and failed commands, user prompts, timeline. 172 MB → 0.8 MB
  in about a second. The session is never changed and never leaves the server.
- The survey starts from the digest and still checks every file on disk and
  reads every number from its file; numbers only the chat states are
  `[TODO: verify]`. `survey.md` gains a `## From the session` section: what
  ran, findings, dead ends, run times, files missing now.
- One session per source row; Claude Code sessions only (no Codex).

## Skills (shipped from `packages/core/skills/`, installed by `sync:skills`)

- `slide-plan` — reads the brief, surveys every source, plans the story locally,
  produces assets, then continues into `slide-plan-build`.
  - Local source: the panel agent surveys and produces directly into the deck.
  - Remote sources: syncs `slide-worker` to the server's `~/.claude/skills/`,
    runs `ssh <alias> claude -p "/slide-worker <job file>"` detached (`nohup`)
    for the survey and then the produce job. One job per server covers every
    source on it, so its files are named by the host alone (no per-source
    suffixes) and one worker can connect a session with the folder it wrote.
    The agent waits with repeated checks (each up to 9 min, Bash timeout
    10 min) until the worker writes `DONE`; a saved process id tells a running
    job from a crashed one. The produce job writes an asset zip on the server,
    fetched with `scp` into `slides/<id>/assets/`.
  - Stops only when `Review: on` (plan approval) or when a production step would
    end after "Ready by" (per step: full or cheaper version).
- `slide-plan-build` — builds `slides/<id>/index.tsx` from `plan/` + `assets/`
  (or from a plan zip), and applies patches (pending `plan/patches/` files or a
  patch zip): surgical page edits, a zip patch always takes the next free deck
  number (renumbered without asking), the same patch (same hash as it arrived)
  skipped. Records applied patches in `plan/build.json` (source → deck number).
  - Page rules live in `slide-plan-build/references/slide-rules.md` and cover
    only **what** a page shows (one message, one graphic, layout type, text
    kept to a glance, one focus; minimum parts: title, stage, page number).
    **How** it looks is the theme's, or open-slide's defaults without one; the
    skills make no look choices. Produced figures take the theme's background,
    text and accent (`Colors:` in the produce job), neutral without a theme.
- `slide-patch` — content change: same survey/produce loop for new assets only
  (servers return asset zips), writes `plan/patches/patch-<n>.md` and updates
  the plan, then `slide-plan-build` applies it.
- `slide-worker` — internal, runs on servers only.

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
    └── jobs/             job files sent to servers
```

## Approvals

- Claude provider: `ssh`/`scp`/`rsync` whose remote host is listed in the
  deck's `Sources:` are auto-approved (unless the mode is Supervised). The
  sources are re-read on every command. A copy may send files only from the
  deck or `.agents/skills/slide-worker/`, and fetch only into the deck's
  `assets/` (never with `--delete`); paths are judged after following
  symlinks, so a link planted by a server cannot lead outside. `rsync -e` is
  accepted only as `ssh` with the safe options, and no ssh option may follow
  the host. Everything else follows the panel's permission mode.
- A new blank deck is renamed from the brief's topic when its first
  `/slide-plan` message arrives, before the turn starts, so server staging
  paths always use the final id.
- Codex provider: network needs Full Access; the form warns when a remote
  source is picked without it.
- Server agent (`claude -p`): fixed allow-list in the server's
  `~/.claude/settings.json` (setup checklist).

## SSH speed

Logins to the lab servers take seconds, so every `ssh`/`scp` (dev server and
agent) shares one master connection per host:
`-o ControlMaster=auto -o ControlPath=~/.ssh/osd-%C -o ControlPersist=10m`.
The ready check opens it; later calls reuse it (~0.03–0.2 s). The trust checker
accepts only that exact `ControlPath`. Remote listings also prefetch one level
of subfolders, cached in the browser, so opening a folder is instant.

## One-time server setup

1. `ssh-copy-id -i ~/.ssh/id_rsa.pub <alias>`; check
   `ssh -o BatchMode=yes <alias> true`. Servers without key login are not
   supported.
2. Install Claude Code on the server and sign in; `api.anthropic.com` reachable.
3. Allow-list in the server's `~/.claude/settings.json` (see
   `packages/core/skills/slide-worker/SETUP.md`).

## Testing

1. `apps/demo` with hot reload.
2. `my-deck` linked to the fork's built core, end to end on a real server.

## Out of scope

story-slide repo, `slide-design`, `@`/`/`/`$` menus, drag-and-drop upload,
plugin skills.

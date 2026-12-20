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
| "Patch the plan" in the agent panel, or its chip above the composer (a deck whose `plan/slide-plan.md` has sections; the chip is hidden while a review waits) | patch form → `/slide-patch` |
| `/slide-patch …` or a content change on a deck that has `plan/slide-plan.md` | `slide-patch` runs |
| A look change on any deck | built-in: inspector, visual editor, `slide-authoring` |
| "Section flow" in the top bar, beside Slide and Assets (a deck whose plan has sections) | section flow |
| The agent stops for a review | section flow opens once; its button shows a dot while the review waits |
| "Start building" in the section flow, or saying so in chat | the review ends; production and the build run |
| "Apply comments" chip above the composer | `apply-comments` runs over page and plan comments |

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
draft structure, sources, previous decks, theme.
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

The skills add `Review: waiting` to the header while a review waits and remove
it when the review ends. A plan that still has `Review: on` or `Review: off`
from an older version is read as having no review waiting.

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
`/slide-plan-build` or `/slide-patch`, and the message "Start building". The asking chat's own turn never locks it
out. A plain-language request that leads the agent into a plan skill is not
caught. If the patch is not sent after its sources were added, a toast says why;
the sources stay in the header.

## Review

Planning always stops once the plan is written, before production
(`story-decks/adr/0003`). The order is: brief → survey → gap check → asset plan
→ write the plan → **review** → produce assets → build.

- The first plan always stops. A patch stops only when it proposes a bridge.
- A bridge is a section or slide the agent proposes to close a gap. In the plan
  it carries a field, `Bridge: <what the listener lacked>`, in the section
  preamble or the slide block. The field exists only while the review waits:
  when the review ends it is dropped and the bridge is plain content.
- The user changes the structure only through chat or comments (below). A
  structure change during a review rewrites the plan and returns to review.
- "Start building" puts that message into the chat as if typed. It is enabled
  even when plan comments wait; they stay on their sections for a later apply.
- When the user drops a section, slide or bridge, the agent obeys, repairs the
  neighbors, and lists in its final message each gap the removal left open.
- While the agent waits, the panel shows a "Waiting for your review" chip that
  opens the section flow. The agent's review message says when the deck would
  be ready if the build started now; open-slide cannot know that time itself.

## Section flow

A third view beside Slide and Assets, shown only on a deck whose plan has
sections (a plan that holds only the brief has nothing to show). It
takes the place of the thumbnail rail and the page area; the agent panel stays.
The deck opens on it when a review waits or no page is built yet. Every
section is as wide as the longest title in the plan needs, up to a limit past
which a title wraps.

- Read from `plan/slide-plan.md`: sections left to right in order, joined by
  arrows and wrapping; each section lists its slides.
- While a review waits, bridges have their own color and show what the listener
  lacked. At a patch review three kinds are told apart: bridges, parts the patch
  added or changed (the `(patch <n>)` mark), and the rest. Outside a review
  every section has one color.
- It changes nothing by itself: no add, edit, delete or reorder controls.
- **Pick.** With Comment off, a click picks one section or slide, as the
  built-in element selection does on a page. The pick shows as a chip above the
  composer and goes with the next message, naming the section, or the section
  and slide title, as the plan has them.
- **Comment.** Comment mode works as it does on a page, with the same
  parts: the pointer becomes a speech bubble, the section or slide under it
  gets a dashed frame, and a click opens a floating box beside it. Posting
  saves the comment at once and leaves a pin on the section or slide; a
  click on the pin opens the comment again to edit or delete it. The pins
  show only in Comment mode, and the Comment button carries their count.

### Plan comments

Aligned with page comments (`apply-comments`):

| | Page comment | Plan comment |
| --- | --- | --- |
| Saved | marker inside the page's source, first child of its element | marker in `plan/slide-plan.md`, first line under the section or slide heading |
| Marker | `{/* @slide-comment id=… ts=… text=… */}` | `<!-- @plan-comment id="c-<8hex>" ts="<ISO>" text="<base64url JSON>" -->` |
| Applied | edited directly in the page | handed over as one content request |

- One chip above the composer counts both kinds; one click applies both and
  gives one report. The pill at the bottom of the section flow counts the
  plan's comments and applies both kinds too. Plan comments go first, since a plan change can rebuild a
  page that carries a comment.
- `apply-comments` reads the markers, removes the ones it applied, and never
  changes the plan's content itself. It passes all plan comments together: a plan revision while a review
  waits (then back to review), one `/slide-patch` on a built deck.
- On a story deck, a page comment that asks for a content change (what a page
  says, its assets, pages added or removed) joins the same `/slide-patch`; a
  look note is edited directly as before. Decks without a plan are unchanged.
- Posting, editing or deleting a plan comment writes the plan, so each is
  refused with "wait until it finishes" while a turn runs on the deck (plan
  lock).

## Assets view

Subfolders of a deck's `assets/` are shown as tiles that open, with a
breadcrumb path back, at any depth. An upload goes into the open folder.
Creating, renaming and deleting folders is not offered.

## Session sources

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
  writes the plan, stops for the review, then produces assets and continues
  into `slide-plan-build`.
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
  - Stops for the review, every time, and after it when a production step
    would end after "Ready by" (per step: full or cheaper version).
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
  the plan, then `slide-plan-build` applies it. Stops for a review before
  production when it proposes a bridge.
- `apply-comments` — applies page comments as before, and hands plan comments
  (and, on a story deck, content notes left on a page) to the plan skills.

Plan folder inside a deck:

```text
slides/<id>/
├── index.tsx
├── assets/{pictures,figures,icons,videos}/
└── plan/
    ├── slide-plan.md     header = brief; body = sections/slides, plan comments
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

---
name: slide-patch
description: Change the content of a deck planned with slide-plan (it has slides/<id>/plan/slide-plan.md) — more pictures or results on a slide, one more slide to explain a concept, new numbers, notes, a slide or section added, removed or moved. Writes the change as a patch, stops for the user's review when it proposes something they did not ask for, gathers new assets from the deck's local or SSH sources, then applies it with slide-plan-build. Also the skill for every message about a deck whose plan header says "Review: waiting (patch <n>)". Use when the user asks for such a change on a planned deck, or starts with /slide-patch. Not for look changes (size, position, color, crowding): those go to the inspector, the visual editor or slide-authoring.
argument-hint: "<what to change>"
---

# slide-patch

A deck was planned by `slide-plan` and built by `slide-plan-build`. Now the user wants its **content** changed. You change the plan, write the change as a patch, gather what the change needs from the deck's sources, and let `slide-plan-build` apply it to the pages — surgically, so the user's look changes elsewhere survive.

Read first:

- [`../slide-plan-build/references/handoff-schema.md`](../slide-plan-build/references/handoff-schema.md): the plan, the patch format, `build.json`.
- [`../slide-plan/SOURCES.md`](../slide-plan/SOURCES.md): surveying and producing from local and host sources.

The plan in `slides/<id>/plan/` is the truth for content: what a slide is about, its assets, its notes. How the pages look is outside the plan and outside this skill.

## 1. Inputs

- **Deck**: `slides/<id>/`, from the turn's context or the request. It must have `plan/slide-plan.md`; without one, this is not a planned deck — use `slide-authoring` instead.
- **Request**: what the user wants patched, in their words: a new section or slide, or a change to existing ones. A slide named loosely ("the metrics slide", "page 12") is found in the plan by section and title; a page number maps to a slide through `index.tsx`'s page order.
- **From `apply-comments`**, the request is a list of `<section> / <title>: <note>` lines: the comments the user left in the section flow, and content notes left on pages. Treat the whole list as one request and write one patch for it. While this deck's patch is under review (step 5), the list is a change to that patch instead.
- **From the patch form**, the request may carry two more parts:
  - `Draft structure of the new part:` an outline of what to add, in any form. Plan it as the new part's sections and slides, placed where the request says, or where it fits the story.
  - `New sources, already added to the plan header:` folders or Claude sessions for this patch. They are in `Sources:` already; survey them first (`SOURCES.md`), and they come before the plan's older sources for the new content.

Read `plan/slide-plan.md`, `plan/manifest.csv`, `plan/build.json` and `plan/patches/`. The patch number `<n>` is one more than the highest of `plan/patches/patch-*.md` and the header's `Patched:` line, or 1. A header with no `Plan id:` line (an older plan) gets one now, by the rule in `slide-plan` step 1, before any command on a host.

## 2. Scope the request

- **Content**: it changes what a slide is about, its assets, its information, its notes or its title, or the list of slides and sections. This is yours.
- **Look**: size, position, arrangement, color, crowding ("make the picture bigger"). Leave it out and say in the finish message that it is a look change for the inspector or a plain edit request.

Dividing a slide because it must say more is content: two slides with their own titles. Dividing a slide that looks crowded is look.

New sources: when the request names a folder or host that is not in the header's `Sources:`, add it to the list (host `local` or an alias from `~/.ssh/config`). open-slide trusts only the hosts the user picked in the brief or patch form, so every command to a host you add yourself waits for the user to allow it. Say so once, and that adding the host in the patch form removes the waits.

## 3. Plan the change

Turn the content request into **operations**: add, change, remove or move a slide; add, remove or move a section. Plan each added and changed slide as `slide-plan` plans a slide: one message, a short noun-phrase title unique within its section, one `main` graphic, assets chosen in the order native figure → existing results → produced from results → text, and nothing about position or color.

Survey the sources the new content needs (`SOURCES.md`); the manifest's `source` column shows where the plan's assets came from — look there first. Reuse the plan's vocabulary.

Read each change as the audience would, with the slides around it. A change can open a **gap** (a new term used before its definition): add a bridge as one more operation.

**Removals.** When the user asks to remove a section or slide, obey: remove it and repair its neighbors (a transition, a reference to it in the Notes). Never add a bridge that puts back what they removed. Keep a list of each gap the removal leaves open, for the finish message. A bridge is something the user did not ask for, so the patch then waits for their review (step 5).

Do not stop to ask: the user asked for this change. Stop only when the request is ambiguous in a way that changes which slides are removed or replaced — then ask one question.

## 4. Write the patch and update the plan

Nothing is produced yet: an asset that does not exist is planned under the path it will have in `assets/`, and a number that production will compute is written `[TODO: verify]`.

1. Write `plan/patches/patch-<n>.md` in the schema's patch format, **before** editing the plan: every operation names its target as the plan has it now, with the first sentence of the current notes for change and remove, and both neighbors for add and move. Every added and changed slide has a whole block.
2. Apply the same operations to `plan/slide-plan.md`: blocks in whole at their place, origin marks ` (patch <n>)`, header `Patched: patch <n>` and the new `Slides:` count. A bridge you added gets its `Bridge:` line in the plan, not in the patch file.
3. Verify: every operation has a block when it needs one; every title an operation uses existed before this patch; and the plan still passes the checks of `slide-plan` step 5.

## 5. Review (only when the patch proposes a bridge)

A patch with no bridge holds nothing the user did not ask for: skip this step.

Otherwise add `Review: waiting (patch <n>)` to the plan header and end your turn with this message, nothing after it:

```text
Patch <n> ready for review: <one line per operation>, <n> bridges.
Ready about <date and time> if the build starts now.
Check it in the section flow. Ask here for any change, or say "Start building".
```

As long as the header says `Review: waiting (patch <n>)`, your next message in this deck is one of two things:

- **A change to the patch**: change, add or drop one of its operations, or drop a bridge. A section or slide the user picked in the section flow arrives in the turn's context, and comments the user left there arrive through `apply-comments` as one list of such changes. Write the patch file and the plan again for what changed (steps 3–4), keep the `Review:` line, and end your turn with what changed and the same last two lines. Never produce or apply in this turn.
- **"Start building"**, or the same in other words: the review ends. Delete every `Bridge:` line and the `Review:` line from the plan, then go on with step 6.

When the user drops a bridge or anything else in the patch, obey as **Removals** in step 3 says: remove its operation and its block, repair the neighbors, and keep the gap it leaves open for the finish message.

**Coming back.** When you start and the header already says `Review: waiting (patch <n>)`, that patch is written and its review is open: treat the user's message as the review's next message.

## 6. Produce assets

Estimate each production step against `Ready by`; for late steps, ask full or cheaper exactly as `slide-plan` step 7 does.

Produce the new assets by the rules of `slide-plan` step 7: host sources through scripts and detached jobs (their zip is fetched into `slides/<id>/assets/` and unpacked as an asset zip), local sources directly. The scripts of earlier steps are in `plan/jobs/` and still on the host: change and run one again when that is all a patch needs. Trace every new number to a `number` row and write it into the plan and the patch file in place of its `[TODO: verify]`; one you cannot trace stays `[TODO: verify]`.

`manifest.csv` gains the new rows; the `slides` column follows the change. Files stay in `assets/` even when no slide uses them.

Verify: every asset path in a block exists, and every number has a manifest row or is `[TODO: verify]`.

## 7. Apply

Continue directly with `slide-plan-build` on this deck: it finds the pending patch and applies it in patch mode. Add above its finish message, once:

```text
Patch <n>: <one line per operation>
Gaps left open by what you removed: <…> (omit when none)
Look requests left for you: <…> (omit when none)
```

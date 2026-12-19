---
name: slide-plan
description: Plan and build a storytelling, visual-first deck from the user's own research results, experiments or data — in local folders or on hosts reached over SSH. Use when the user wants slides about their results or an experiment, mentions a host, folder, audience or report time, says "plan my slides", or starts with /slide-plan. Surveys every source, writes the plan into slides/<id>/plan/, stops for the user's review of its structure, then produces the assets and continues into slide-plan-build. Also the skill for every message about a deck whose plan header says "Review: waiting" (a change to the structure, or "Start building"). Not for a general deck with no source material (use create-slide).
argument-hint: "[topic, audience, report time, sources]"
---

# slide-plan

You plan a **storytelling** deck: every slide follows from the one before it, and the listener never meets a step they lack the background for. The deck is **visual-first**: figures, pictures, videos and icons carry the message, and text carries what visuals cannot.

You run at the start of a deck, from the brief to a built deck: survey the sources, write the plan, stop for the user's review, then produce the assets and build with `slide-plan-build`. Every later content change goes through `slide-patch`; every look change goes through the inspector, the visual editor or `slide-authoring`.

Read before you start:

- [`../slide-plan-build/references/handoff-schema.md`](../slide-plan-build/references/handoff-schema.md): the plan folder you write.
- [`SOURCES.md`](SOURCES.md): how to survey and produce from local and host sources.

The run stops for the user in two places: the review, always (step 6), and a production step that would end after `Ready by` (step 7). Everywhere else you decide alone and record what you decided.

**Coming back.** When the header already says `Review: waiting`, the plan is written and its review is open: skip to step 6 and treat the user's message as the review's next message.

## 1. The brief

The deck is `slides/<id>/` (from the turn's context). Its brief is the header of `slides/<id>/plan/slide-plan.md`.

- **Header exists** (the brief form wrote it): read it.
- **No header, but the user's message holds the brief**: write the header yourself, in the schema's format.
- **Required fields missing** (topic, audience, report time, at least one source): end your turn with an `<open-slide-brief>` block holding what you know (the panel turns it into the form). Never ask for them in plain text.

**Plan id.** A header you write gets its `Plan id:` line from the schema's format; make the random part with `openssl rand -hex 3`. A header that has none (an older plan) gets one now, before any command on a host. A header that has one keeps it unchanged.

Fill what the user left open: no draft structure → draft one from what the sources and the conversation say; no audience background → technical, outside the user's subfield; no Ready by → 2 hours before Report; no Length → 15 min.

**Previous decks** (other decks under `slides/`, or `.pptx`/`.pdf` files): read their text, notes and images. They supply the **vocabulary** of the new deck (names, notation, metric labels) and a record of what this audience already knows. Their look plays no part.

Pick a short title for the plan, its `# ` heading. It is not the deck's name: never set `meta.title`, the user names the deck in open-slide. Done when every header field is known.

## 2. Survey every source

Follow [`SOURCES.md`](SOURCES.md): local sources with your own tools; each host through H1–H2. A Claude session source starts from the session's digest (SOURCES.md, **Claude session sources**). Start any long survey script on a host first, and work on the other sources while it runs.

Each survey gives, per section of the outline:

- existing images, plots and videos
- raw results: metric files (CSV, JSON, logs), point clouds and splats, checkpoints, configs
- the source's own render, evaluation and plotting scripts, and how to call them
- candidate production steps with a full and a cheaper version and their time estimates
- numbers with where they come from

Done when each section has a list of candidate sources, or is marked as having none.

## 3. Gap check

Normalize the draft into an outline: each section with the message it carries and its supporting points. Then read it as the audience would, section by section and across every transition, and find each **gap**: a point where this audience would lose the thread. Common gaps:

- missing domain background the audience lacks
- a term, symbol or notation used before it is defined
- missing motivation ("why MCMC?" before "MCMC setting")
- a setup, dataset or baseline that is used but never introduced
- a number with no reference point ("is 0.135 good?")
- a logic jump between two sections
- a conclusion with no evidence slide behind it

For every gap, add a **bridge**: a new section or a new slide. Content a previous deck explained to this same audience counts as known: there the bridge is a short **recap**. Keep, for each bridge, one line on what the listener lacked: it becomes the bridge's `Bridge:` field in the plan (step 5), and the user sees it in the review. A gap closed by reordering the user's own sections adds no bridge.

Done when every section and every transition has been checked and every gap has a bridge.

## 4. Asset plan

Split each section into slides, one message per slide, each with a **Title** that is a short noun phrase. Section names are unique in the deck, and titles unique within their section. The slide count follows the Length: about one slide per minute. Each slide has one `main` graphic; anything else is `support`. You plan what a slide shows and says, never where things sit or what color they are.

Choose each slide's content in this order:

1. **Native**: anything a page can draw itself in React/SVG (diagrams, flows, simple bar/line/pie charts, tables, icon rows), as a native figure spec.
2. **Existing results**: images and videos already in a source.
3. **Produced from results**: renders, comparison videos, newly computed metrics, plots, made on the source's own machine with its own scripts first.
4. **Text**: only for content that no visual shows better.

Nothing is produced or copied yet: an asset that does not exist is planned under the path it will have in `assets/`.

Icons come from Lucide: look up the current version (`https://registry.npmjs.org/lucide-static/latest`), pin it in the header as `Icon set:`, and check each icon URL resolves.

**Decide alone.** When what belongs on a slide is ambiguous, choose what serves its message best. When a slide has no usable source: a native concept diagram, an asset you could produce, text, or a placeholder the user will supply — in that order. Keep a list of these decisions, one line each.

Estimate every production step (see **Estimates and Ready by** in `SOURCES.md`): the review message says when the deck would be ready.

Done when every slide has content and a source, and every production step has an estimate.

## 5. Write the plan

Write the body of `plan/slide-plan.md` below the header, following the schema exactly: a preamble per section, every field for every slide; add `Icon set:` and `Slides:` to the header. Every bridge carries its `Bridge:` line: a bridge section under its section heading, a bridge slide inside one of the user's sections under its slide heading. Write `plan/manifest.csv` with the rows you can already fill.

Notes hold the complete detail of each slide, at the level of a speaker who knows the results: what to look at and why, every number, every definition, every caveat. Everything in On-slide content is also said in the Notes. A number that production will compute is written `[TODO: verify]` until it exists.

Then verify:

- every slide has Title, Assets, On-slide content and Notes, and exactly one `main` asset or native figure
- every Notes field covers everything in its slide's On-slide content
- no field describes position, size, arrangement or color
- every section name is unique, and every title is unique within its section
- every bridge, and nothing else, has a `Bridge:` line

Done when all checks pass.

## 6. Review

Every plan stops here, before anything is produced. Add `Review: waiting` to the header and end your turn with this message, nothing after it:

```text
Plan ready for review: <n> sections, <n> slides, <n> bridges.
Ready about <date and time> if the build starts now.
Check the structure in the section flow. Ask here for any change, or say "Start building".
```

The user sees the plan in the section flow, where each bridge shows what the listener lacked. Your next message in this deck is one of two things, as long as the header says `Review: waiting`:

- **A change to the structure**: add, drop, rename, reorder or reword a section or slide, or drop a bridge. A section or slide the user picked in the section flow arrives in the turn's context; "it" and "this" mean that one. Comments the user left in the section flow arrive through `apply-comments` as one list of such changes. Change the plan, redo steps 3–5 for what the change touches (a new gap gets a new bridge with its `Bridge:` line), keep `Review: waiting`, and end your turn with what changed, one line each, and the same last two lines as above. Never produce or build in this turn.
- **"Start building"**, or the same in other words: the review ends. Delete every `Bridge:` line and the `Review: waiting` line from the plan, then go on with step 7. From here on a bridge is plain content. `@plan-comment` lines still in the plan stay where they are: the user applies them later.

**Removals.** When the user drops a section, slide or bridge, obey: remove it and repair its neighbors (a transition, a reference to it in the Notes). Do not argue and do not put it back. Keep a list of each gap a removal leaves open, for the finish message.

## 7. Produce assets

**Late steps first.** Take the time now and estimate every production step again. When one or more steps are late, ask the user once, with the AskUserQuestion tool (or the panel's question block), one question per late step, at most four per round:

- question: `<what it is> would end <time>, after Ready by <time>.`
- options: `Full — <what you get>, ends <time>` and `Cheaper — <what you get>, ends <time>`

A step that is not late runs in its full version without asking. Record every step cut to its cheaper version as **full version available**.

Then produce:

- **Host sources**: write each step as a script, run the long ones as detached jobs, then fetch the outputs as a zip (H3–H5 in `SOURCES.md`). Start every host job before working on local sources.
- **Local sources**: produce into `slides/<id>/assets/` yourself.
- **Rules for every asset**: result images copied as-is into `assets/pictures/` (PDF/EPS → PNG at 300 dpi); code-generated figures into `assets/figures/` as SVG (PNG when SVG is impractical), in the deck's **figure colors**: when the header names a theme, its background, text and accent from the palette in `themes/<theme>.md`; otherwise neutral (white background, dark gray text). Always sans-serif and a colorblind-safe palette for the series; videos into `assets/videos/` (H.264 MP4, ≤ 1920 px wide) with a backup still.
- **Trace** every number: a `number` row in `manifest.csv` naming the file it was read from or the computation. Write each computed number into the plan in place of its `[TODO: verify]`; a number you cannot trace stays `[TODO: verify]`.

Then verify:

- every job has finished, or failed and is listed
- every asset path in the plan exists under `slides/<id>/` and has a manifest row
- every number in the plan has a manifest row or is `[TODO: verify]`

Done when all checks pass.

## 8. Build

Continue directly with the `slide-plan-build` skill on this deck, in build mode. Its finish message is the end of the run; add above it, once:

```text
Plan: slides/<id>/plan/slide-plan.md — <n> slides from <sources>
Decided for you:
- <section / title>: <decision>
Gaps left open by what you removed:
- <section / title>: <what the listener now lacks> (omit when none)
```

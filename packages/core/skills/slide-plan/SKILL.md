---
name: slide-plan
description: Plan and build a storytelling, visual-first deck from the user's own research results, experiments or data — in local folders or on hosts reached over SSH. Use when the user wants slides about their results or an experiment, mentions a host, folder, audience or report time, says "plan my slides", or starts with /slide-plan. Gathers assets from every source, writes the plan into slides/<id>/plan/, then continues into slide-plan-build. Not for a general deck with no source material (use create-slide).
argument-hint: "[topic, audience, report time, sources]"
---

# slide-plan

You plan a **storytelling** deck: every slide follows from the one before it, and the listener never meets a step they lack the background for. The deck is **visual-first**: figures, pictures, videos and icons carry the message, and text carries what visuals cannot.

You run once, at the start of a deck, from the brief to a built deck: survey the sources, plan, produce the assets, then build with `slide-plan-build`. Every later content change goes through `slide-patch`; every look change goes through the inspector, the visual editor or `slide-authoring`.

Read before you start:

- [`../slide-plan-build/references/handoff-schema.md`](../slide-plan-build/references/handoff-schema.md): the plan folder you write.
- [`SOURCES.md`](SOURCES.md): how to survey and produce from local and host sources.

The run does not stop for the user, except in two cases: the header says `Review: on` (step 5), or a production step would end after `Ready by` (step 4). Everywhere else you decide alone and record what you decided.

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

For every gap, add a **bridge**: a new section or slide, a definition, a reference point, or a reordering. Content a previous deck explained to this same audience counts as known: there the bridge is a short **recap**. Keep, for each bridge, one line on what the listener lacked.

Done when every section and every transition has been checked and every gap has a bridge.

## 4. Asset plan

Split each section into slides, one message per slide, each with a **Title** that is a short noun phrase. Section names are unique in the deck, and titles unique within their section. The slide count follows the Length: about one slide per minute. Each slide has one `main` graphic; anything else is `support`. You plan what a slide shows and says, never where things sit or what color they are.

Choose each slide's content in this order:

1. **Native**: anything a page can draw itself in React/SVG (diagrams, flows, simple bar/line/pie charts, tables, icon rows), as a native figure spec.
2. **Existing results**: images and videos already in a source.
3. **Produced from results**: renders, comparison videos, newly computed metrics, plots, made on the source's own machine with its own scripts first.
4. **Text**: only for content that no visual shows better.

Icons come from Lucide: look up the current version (`https://registry.npmjs.org/lucide-static/latest`), pin it in the header as `Icon set:`, and check each icon URL resolves.

**Decide alone.** When what belongs on a slide is ambiguous, choose what serves its message best. When a slide has no usable source: a native concept diagram, an asset you could produce, text, or a placeholder the user will supply — in that order. Keep a list of these decisions, one line each.

**Late steps.** Estimate every production step (see **Estimates and Ready by** in `SOURCES.md`). When one or more steps are late, ask the user once, with the AskUserQuestion tool (or the panel's question block), one question per late step, at most four per round:

- question: `<what it is> would end <time>, after Ready by <time>.`
- options: `Full — <what you get>, ends <time>` and `Cheaper — <what you get>, ends <time>`

A step that is not late runs in its full version without asking. Record every step cut to its cheaper version as **full version available**.

Done when every slide has content and a source, and every production step has a version.

## 5. Review (only with `Review: on`)

Show the structure of the deck, and only that:

```text
Deck: <title>   Report: <date and time>   Slides: <count>

Section — <name>
  Message: <the one message the section carries>
  Slides: <title> · <title> (added: <what the listener lacked>) · <title>
  Assets: <what will be shown, in plain words>

Approve, or change the structure.
```

The user may add, drop, rename or reorder a section, or drop a bridge: replan what that touches (steps 3–4) and show only what changed. A wish about one slide waits for `slide-patch`. Skip this step entirely with `Review: off`.

## 6. Produce assets

- **Host sources**: write each step as a script, run the long ones as detached jobs, then fetch the outputs as a zip (H3–H5 in `SOURCES.md`). Start every host job before working on local sources.
- **Local sources**: produce into `slides/<id>/assets/` yourself.
- **Rules for every asset**: result images copied as-is into `assets/pictures/` (PDF/EPS → PNG at 300 dpi); code-generated figures into `assets/figures/` as SVG (PNG when SVG is impractical), in the deck's **figure colors**: when the header names a theme, its background, text and accent from the palette in `themes/<theme>.md`; otherwise neutral (white background, dark gray text). Always sans-serif and a colorblind-safe palette for the series; videos into `assets/videos/` (H.264 MP4, ≤ 1920 px wide) with a backup still.
- **Trace** every number: a `number` row in `manifest.csv` naming the file it was read from or the computation. A number you cannot trace is written `[TODO: verify]`.

While jobs run, write the plan (step 7). Done when every job has finished (or failed and is listed) and every asset exists on disk with a manifest row.

## 7. Write the plan

Write the body of `plan/slide-plan.md` below the header, following the schema exactly: a preamble per section, every field for every slide; add `Icon set:` and `Slides:` to the header. Write `plan/manifest.csv`.

Notes hold the complete detail of each slide, at the level of a speaker who knows the results: what to look at and why, every number, every definition, every caveat. Everything in On-slide content is also said in the Notes.

Then verify:

- every asset path in the plan exists under `slides/<id>/`
- every number in the plan has a manifest row or is `[TODO: verify]`
- every slide has Title, Assets, On-slide content and Notes, and exactly one `main` asset or native figure
- every Notes field covers everything in its slide's On-slide content
- no field describes position, size, arrangement or color
- every section name is unique, and every title is unique within its section

Done when all checks pass.

## 8. Build

Continue directly with the `slide-plan-build` skill on this deck, in build mode. Its finish message is the end of the run; add above it, once:

```text
Plan: slides/<id>/plan/slide-plan.md — <n> slides from <sources>
Decided for you:
- <section / title>: <decision>
```

---
name: slide-plan-build
description: Build or update an open-slide deck from its story plan (slides/<id>/plan/slide-plan.md and the deck's assets), or from a plan, patch or asset zip in slides/<id>/assets/. Runs automatically at the end of slide-plan and slide-patch; also use it when the user tags such a zip or asks to rebuild a planned deck. Not for decks without a plan (use slide-authoring) and not for look-only changes.
argument-hint: "[zip in slides/<id>/assets/]"
---

# slide-plan-build

You turn a story plan into pages of an open-slide deck, and you apply the plan's patches to a deck you built. Read these first:

- [`references/handoff-schema.md`](references/handoff-schema.md): the plan folder, the zips and `build.json`.
- [`references/slide-rules.md`](references/slide-rules.md): what a built page shows (message, graphic, text). Its look comes from the theme.
- The `slide-authoring` skill: the file contract, the 1920×1080 canvas, type scale, `design` const, assets, `notes`, previewing, self-review. Everything it says holds, with one exception: a planned deck also keeps its `plan/` folder next to `index.tsx` and `assets/`.

The plan decides **what each slide is about**: its title, its assets, the information available for it, and the speaker notes. You decide **what the audience sees**: you distill each slide to its core idea, choose the layout, and leave the detail to the notes. The look is the theme's. On-slide content is source material, never text to paste.

Some things stay **exact**: the Title, every number and its unit, table cell values (you may show fewer rows or columns, never different values), names, terms and metric labels, and the Notes.

## 1. Inputs

The deck is `slides/<id>/`: the one named in the request or the turn's context, or the folder holding the tagged zip.

- **A zip in `slides/<id>/assets/`**: hash it (`shasum -a 256`), list it (`unzip -l`) and sort it by the table in the schema.
  - **Plan zip**: unpack it into a temporary folder. Move `slide-plan.md`, `manifest.csv` and `patches/` into `plan/`, keeping the header lines the brief already wrote in `plan/slide-plan.md` (the zip's header fills only lines the brief lacks). Move `assets/` into the deck's `assets/`. Old story-slide plans give asset paths relative to the plan folder (`assets/…`): they already match.
  - **Patch zip**: go to patch mode below with it.
  - **Asset zip**: unpack `assets/` into the deck's `assets/` and append its `manifest.csv` rows to `plan/manifest.csv`, skipping rows already there. Then continue with whatever the request says (usually: build).
  - Delete the zip only after the step it fed has finished without error.
- **No zip**: read `plan/slide-plan.md`. If `index.tsx` already holds pages built from this plan and `plan/patches/` has patches newer than `plan/build.json`, go to patch mode. Otherwise build the whole deck.

Download every icon URL of the plan to `assets/icons/<name>.svg` (skip icons already there). Check that every asset path in the plan exists under `slides/<id>/`.

Done when the plan is read, every asset and icon is on disk, and the mode is known: **build** or **patch**.

**Patch mode** — [`PATCH.md`](PATCH.md) replaces steps 2 and 3 below; read it now.

## 2. Design

- **Look.** When the header names a theme, read `themes/<theme>.md` and follow it: its `design` const, palette, type, layout and fixed components. Otherwise use open-slide's defaults: the default `design` const and the `slide-authoring` canvas and type scale. Make no look choices of your own; a look change is the user's, through the Design panel, a theme or the inspector.
- **Pages.** Design every planned slide before writing any:
  - the **core idea**: the one thing the audience must take from this slide
  - the **layout type** from the slide rules, with the `main` asset or figure on the stage
  - the **focus**: the element marked `[focus]`, or the one that carries the core idea
  - what happens to each `support` asset: a side note, its own page, or left out
  - whether the navigator rule applies
- **Splitting.** A slide with a **Split** field is divided as the field says. Without one, a slide that holds two graphics or two messages becomes two or more pages. They share the Title, stay next to each other, and each gets the part of the Notes that belongs to it.
- **Timing.** When the header gives a Length, budget the pages with a `durations` export that sums to it.

Done when every planned slide has a core idea, a layout type and a focus, and the deck has its `design` const.

## 3. Build

Write `slides/<id>/index.tsx` following `slide-authoring` (page by page, keeping the file compiling after each write, as the panel's instructions say). Keep the existing `meta.createdAt`; set `meta.title` to the plan's deck title.

For each planned slide:

- Title from **Title**, exactly.
- The stage built as designed in step 2, following the slide rules.
- Assets imported from `./assets/…` with the plan's paths; a video with `new URL('./assets/videos/…', import.meta.url).href`, its backup still as the `poster`.
- Native figures drawn in React/inline SVG from their spec: elements and labels from **Elements**, order and connections from **Structure**; direction, spacing and position are yours, colors come from the theme or the `design` const. No chart libraries.
- A `[TODO: verify]` number stays visible on the page exactly as written, so it cannot be presented by accident.
- An asset the plan marks as a placeholder becomes an `<ImagePlaceholder hint="…" />`.
- Speaker notes from **Notes**, word for word, in the `notes` export, index-aligned with the pages. When you leave On-slide content off the page and the Notes do not already say it, append it under a line `From the slide:`.

Then write `plan/build.json`: keep `applied` as it is when it exists; otherwise record the plan's `Patched:` level (patches `1…n` as already contained, `source` = `deck` = their number, `sha256` of each `plan/patches/patch-<k>.md`), or an empty list.

Done when every planned slide exists as a page, built as designed.

## 4. Self-check

Preview every page you built or rebuilt (see **Previewing a page visually** in `slide-authoring`), run the **Checks** of the slide rules and the `slide-authoring` self-review on it, and also look for missing or broken assets and any exact item that changed. Fix what you find by rearranging, dividing the page or moving detail to the notes, never by shrinking text below the type scale. Without a running dev server or a browser tool, skip the visual check and list it under **Needs you**.

Done when every page passes, or its remaining issue is a **Needs you** item.

## 5. Finish

End with a short message, nothing added:

```text
Deck: slides/<id>/ — <n> pages (<built | patched: patch k, …>)
Split: <planned slide → pages>, … (omit when none)
Needs you:
- <every [TODO: verify] item, with its page>
- <every placeholder to supply>
- <every "full version available" step that was cut for time>
- <a page that still fails a check, or "visual check skipped">
```

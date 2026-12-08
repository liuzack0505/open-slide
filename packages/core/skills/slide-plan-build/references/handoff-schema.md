# Handoff schema

The contract between the skills that write content (`slide-plan`, `slide-patch`, and `slide-worker` on servers) and the one that builds pages (`slide-plan-build`). Everything lives inside the deck folder; paths in the plan are relative to it.

```text
slides/<id>/
├── index.tsx              the deck, built by slide-plan-build
├── assets/
│   ├── pictures/          result images, as-is or converted (PDF/EPS → PNG 300 dpi)
│   ├── figures/           code-generated figures, SVG (PNG when SVG is impractical)
│   ├── icons/             Lucide SVGs, downloaded from the pinned URLs
│   └── videos/            videos and their backup stills
└── plan/
    ├── slide-plan.md      the plan as it is now: header (the brief) + body
    ├── manifest.csv       every asset and every traced number, with its source
    ├── build.json         which patches the deck already has
    ├── patches/           patch-<n>.md, one per content change
    └── jobs/              job files sent to servers (working files)
```

An asset path in the plan, such as `assets/figures/accepted_masks.svg`, is the same path relative to `slides/<id>/`, so a page imports it as `./assets/figures/accepted_masks.svg`.

## slide-plan.md

The **header** is the brief: written by the brief form (or by the agent from the user's message), then extended by `slide-plan`. Everything before the first `## ` line is the header.

```markdown
# <Plan title>

Topic: <one line>
Audience: <who, and what background they have>
Report: <YYYY-MM-DD HH:mm>
Ready by: <YYYY-MM-DD HH:mm, default 2 h before Report>
Length: <talk length, e.g. 20 min>
Theme: <themes/<id>.md basename, or none>
Review: <on | off>
Draft structure:
  <sections in any form, indented two spaces>
Sources:
- <local | ssh alias>:<folder> — <what to take from it>; files: <ticked entries, comma-separated>
- <local | ssh alias>:session=<Claude Code session id> — <what to take from it>
Previous decks: <paths, or none>
Icon set: lucide-static@<exact version>
Slides: <count>
Patched: patch <n>
```

`Icon set`, `Slides` and `Patched` are added by the skills; the form keeps them when it rewrites the header. A `local` source is on this Mac; any other host is an alias from `~/.ssh/config`. A `session=` source is a Claude Code session the user ran the experiments in (see `slide-plan/REMOTE.md`).

The **body** follows:

```markdown
## Section — <section name>
<Preamble: context shared by every slide in the section, e.g. "Bold = better of the
two models", "Both videos: left = w/o MCMC, right = w/ MCMC; same camera path".>

### Slide — <title>
Title: <short noun phrase, e.g. "Result metrics", "Why MCMC?">
Split: <optional; what part 1 holds> | <what part 2 holds>
Assets:
- <path relative to the deck folder> (<kind>, <metadata: resolution, duration, size>) <main | support>; <what it shows>
- icon: <https://unpkg.com/lucide-static@<version>/icons/<name>.svg> <meaning>
On-slide content:
<the information this slide is about: text, table data, native figure spec>
Notes:
<speaker notes: the complete detail of the slide; every number here is traced in manifest.csv>
```

Field rules:

- **Names are the addresses.** Sections and slides carry no numbers; their order is their order in the file. Section names are unique in the plan, and slide titles are unique within a section, so "section / title" names exactly one slide.
- **Origin mark.** A heading with no mark comes from the original plan. `slide-patch` adds ` (patch <n>)` to the heading of a section it added, and to the heading of a slide it added or last changed inside an older section. The mark is not part of the name or the title.
- **Title** is a short noun phrase naming what the slide introduces, never a full sentence.
- The plan says **what** a slide is about, never **where** things go. Positions, sizes, arrangement and colors belong to `slide-plan-build`.
- **Split**: the slide is divided over several pages because one cannot show it comfortably. The parts share one title, one message and one set of Notes.
- **Assets** lists every file the slide uses. Exactly one asset or native figure per slide is `main`. The others are `support`. A video lists its backup stills. A comparison states which side is which.
- **On-slide content** is source material. `slide-plan-build` distills it to the slide's core idea and shows only that. Tables are Markdown tables, with the part that matters stated ("focus: the 'Better with MCMC' column").
- **Notes** go into the `notes` export word for word, and hold the complete detail: everything in On-slide content is also said here, in full.
- **Exact items**: `slide-plan-build` keeps the Title, every number and unit, table cell values, names, terms, metric labels and the Notes exactly as written.
- A number that could not be traced is written `[TODO: verify]`.

## Native figure spec

Used whenever the page should draw the figure itself in React/SVG (diagrams, flows, simple charts, tables, icon rows).

```markdown
Figure (native): <diagram | chart | table | icon row>
Elements:
- <id>: <shape/element> "<exact label>" [focus]
Structure: <order, grouping and what connects to what, e.g. "e1 -> e2 -> e3; e4 feeds e2">
Connectors: <e.g. "arrow e1 -> e2 labelled 'sample'">
Chart (charts only): <type: bar | line | pie | scatter>; series and data as a Markdown table; axis titles; focus
```

- **`[focus]`** marks the one element, bar or cell the audience must see first. At most one per figure.
- **Structure** states meaning only. Name a group only when the grouping is itself information; `slide-plan-build` shows each named group as one group with its name visible (how is the theme's) and groups nothing else.
- The spec names no colors.

## manifest.csv

Columns: `item, kind, path, source, slides, note`

- `kind` is one of `picture`, `figure`, `video`, `still`, `icon`, `number`.
- `path` is relative to the deck folder (empty for a number).
- `source` is `<host>:<original path>` (host `local` for this Mac), the command or computation that produced it, `previous deck <file>, slide N`, or the icon URL.
- `slides` names each slide that uses the item as `<section> / <title>`, several separated by `;`.
- Every number in `slide-plan.md` has a `number` row whose `source` names the file it was read from or the computation that produced it.

## Patch

A change to the content of a planned deck. `slide-patch` writes `plan/patches/patch-<n>.md` and, in the same run, updates `slide-plan.md`, `manifest.csv` and `assets/` to the state after the patch. `slide-plan-build` applies every patch the deck has not had yet, in order, and records it in `build.json`.

```markdown
# Patch <n> — <Plan title>

Icon set: lucide-static@<exact version>

## Operations
- in "<section>": add "<title>" after "<title before>", before "<title after>"
- in "<section>": change "<title>" (notes begin: "<first sentence of its notes before this patch>")
- in "<section>": remove "<title>" (notes begin: "<first sentence of its notes>")
- move "<title>" from "<section>" to "<section>", after "<title before>", before "<title after>"
- add section "<name>" after section "<name before>", before section "<name after>"
- remove section "<name>" (slides: "<title>", "<title>", ...)
- move section "<name>" after section "<name before>", before section "<name after>"

## Section — <name>
<Preamble>

### Slide — <title>
<Title, Assets, On-slide content, Notes: the same fields as in a plan>
```

- **Operations** are listed in the order to apply them. Titles in an operation are the ones before this patch. A neighbor that does not exist is written `start of section`, `end of section`, `start of deck` or `end of deck`.
- **Slide blocks.** Every added and changed slide has a whole block. A changed slide is never written as a difference.
- Assets are never deleted from `assets/`.

## Zips

Three kinds of zip may arrive in `slides/<id>/assets/` (fetched from a server, or put there by the user). `slide-plan-build` tells them apart by their content:

| Zip holds | Kind | Comes from |
|---|---|---|
| `slide-plan.md` at its root | **plan zip** | the older story-slide plugin, or a hand-made export |
| `patch-<n>.md` at its root | **patch zip** | a patch made elsewhere |
| only `assets/…` and `manifest.csv` | **asset zip** | `slide-worker` on a server |

Paths inside every zip are relative to the deck folder (`assets/figures/x.svg`), so the zip unpacks straight into place. A zip's `manifest.csv` holds only the rows for the files it carries.

## build.json

```json
{
  "applied": [
    { "source": 1, "deck": 1, "sha256": "…" },
    { "source": 4, "deck": 2, "sha256": "…" }
  ]
}
```

- `source` is the number the patch arrived with; `deck` is the number it has in this deck's `plan/patches/`. They differ when a gap was renumbered.
- `sha256` is the hash of the patch file as it arrived (before any renumbering), so the same patch is never applied twice.

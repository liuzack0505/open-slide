# Handoff schema

The contract between the skills that write content (`slide-plan` and `slide-patch`) and the one that builds pages (`slide-plan-build`). Everything lives inside the deck folder; paths in the plan are relative to it.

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
    └── jobs/              scripts run on the sources (kept as a record)
```

An asset path in the plan, such as `assets/figures/accepted_masks.svg`, is the same path relative to `slides/<id>/`, so a page imports it as `./assets/figures/accepted_masks.svg`.

## slide-plan.md

The **header** is the brief: written by the brief form (or by the agent from the user's message), then extended by `slide-plan`. Everything before the first `## ` line is the header.

```markdown
# <Plan title>

Plan id: <topic in lowercase words joined by hyphens, at most 32 characters>-<6 random hex characters>
Topic: <one line>
Audience: <who, and what background they have>
Report: <YYYY-MM-DD HH:mm>
Ready by: <YYYY-MM-DD HH:mm, default 2 h before Report>
Length: <talk length, e.g. 20 min>
Theme: <themes/<id>.md basename, or none>
Draft structure:
  <sections in any form, indented two spaces>
Sources:
- <local | ssh alias>:<folder> — <what to take from it>; files: <ticked entries, comma-separated>
- <local | ssh alias>:session=<Claude Code session id> — <what to take from it>
Previous decks: <paths, or none>
Icon set: lucide-static@<exact version>
Slides: <count>
Patched: patch <n>
Review: waiting
```

`Plan id` is written once, when the brief is first saved, and never changes after that: not when the topic changes, and not when the deck is renamed. It holds only `a-z`, `0-9` and `-`, and names the plan's folders and files on every host (see `slide-plan/SOURCES.md`). `Icon set`, `Slides`, `Patched` and `Review` are added by the skills; the brief form keeps them when it rewrites the header. `Review: waiting` is there only while the plan waits for the user's review; a patch under review writes `Review: waiting (patch <n>)`. The line is removed when the review ends, and a plan with `Review: on` or `Review: off` (an older plan) has no review waiting. A `local` source is on this Mac; any other host is an alias from `~/.ssh/config`. A `session=` source is a Claude Code session the user ran the experiments in (see `slide-plan/SOURCES.md`).

The **body** follows:

```markdown
## Section — <section name>
Bridge: <what the listener lacked; only on a bridge, only while its review waits>
<Preamble: context shared by every slide in the section, e.g. "Bold = better of the
two models", "Both videos: left = w/o MCMC, right = w/ MCMC; same camera path".>

### Slide — <title>
Bridge: <what the listener lacked; only on a bridge, only while its review waits>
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
- **Bridge.** A section or slide the agent proposes to close a gap carries a `Bridge:` line under its heading, before the preamble or the first field and after any comment lines, saying in one line what the listener lacked. A bridge section marks the section, not its slides. The line exists only while the review waits: when the review ends every `Bridge:` line is deleted and the bridge is plain content. `slide-plan-build` never sees one.
- **Title** is a short noun phrase naming what the slide introduces, never a full sentence.
- The plan says **what** a slide is about, never **where** things go. Positions, sizes, arrangement and colors belong to `slide-plan-build`.
- **Split**: the slide is divided over several pages because one cannot show it comfortably. The parts share one title, one message and one set of Notes.
- **Assets** lists every file the slide uses. Exactly one asset or native figure per slide is `main`. The others are `support`. A video lists its backup stills. A comparison states which side is which.
- **On-slide content** is source material. `slide-plan-build` distills it to the slide's core idea and shows only that. Tables are Markdown tables, with the part that matters stated ("focus: the 'Better with MCMC' column").
- **Notes** go into the `notes` export word for word, and hold the complete detail: everything in On-slide content is also said here, in full.
- **Exact items**: `slide-plan-build` keeps the Title, every number and unit, table cell values, names, terms, metric labels and the Notes exactly as written.
- A number that could not be traced is written `[TODO: verify]`.

## Plan comments

A line `<!-- @plan-comment id="c-<8hex>" ts="<ISO>" text="<base64url(JSON)>" -->` under a section or slide heading is a comment the user left there in the section flow. It is not part of the plan's content.

- Only open-slide writes these lines, when the user posts, edits or deletes a comment in the section flow, and `apply-comments` removes the ones it applied. No other skill adds or removes one.
- Every skill that rewrites or moves a block keeps its comment lines as the first lines under the block's heading. When a block is removed, its comment lines go with it.
- `slide-plan-build` ignores them.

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
- `source` is `<host>:<original path>` (host `local` for this machine), the command or computation that produced it, `previous deck <file>, slide N`, or the icon URL.
- `slides` names each slide that uses the item as `<section> / <title>`, several separated by `;`.
- Every number in `slide-plan.md` has a `number` row whose `source` names the file it was read from or the computation that produced it.

## Patch

A change to the content of a planned deck. `slide-patch` writes `plan/patches/patch-<n>.md` and updates `slide-plan.md`, `manifest.csv` and `assets/` to the state after the patch. A patch that proposes a bridge waits for the user's review between writing the patch and producing its assets; a patch file never holds a `Bridge:` line. `slide-plan-build` applies every patch the deck has not had yet, in order, and records it in `build.json`.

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

## Asset zip

A host's outputs arrive in `slides/<id>/assets/` as an **asset zip**, fetched from the host's staging folder: it holds only `assets/…` and, sometimes, a `manifest.csv` with the rows for the files it carries. Paths inside it are relative to the deck folder (`assets/figures/x.svg`), so it unpacks straight into place.

## build.json

```json
{
  "applied": [
    { "source": 1, "deck": 1, "sha256": "…" },
    { "source": 2, "deck": 2, "sha256": "…" }
  ]
}
```

- `source` and `deck` are both the patch's number in `plan/patches/`.
- `sha256` is the hash of the patch file, so the same patch is never applied twice.

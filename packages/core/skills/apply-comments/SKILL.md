---
name: apply-comments
description: Apply pending comments the user left in open-slide — @slide-comment markers written by the inspector inside `slides/<id>/index.tsx`, and @plan-comment markers written in the section flow inside `slides/<id>/plan/slide-plan.md`. Use when the user asks to "apply comments", "process slide comments", "apply the inspector comments" or "apply the plan comments", or references either kind of marker.
---

# Apply slide comments

The open-slide editor has a comment mode that lets the user click a rendered page element, or drag across a region of the page, and attach a textual comment (e.g. *"make this red"*, *"change to 'Open Slide Rocks'"*). Each comment is persisted as an in-source JSX marker inside `slides/<slideId>/index.tsx`.

Your job: read those markers, perform the described edits, and delete the markers.

> **Before making any page edit**, consult the **`slide-authoring`** skill — it is the technical reference for how `slides/<id>/index.tsx` is structured (canvas, type scale, palette, assets, file contract). A comment like *"make this bigger"* or *"change the accent colour"* should be applied in a way that stays consistent with those rules.

## Story decks first

A deck with `slides/<slideId>/plan/slide-plan.md` is a **story deck**: its plan is the truth for content, and its pages are built from the plan. Before the procedure below, read [Plan comments](#plan-comments) and do what it says. A deck with no plan file skips that section.

## Marker format

```
{/* @slide-comment id="c-<8hex>" ts="<ISO>" text="<base64url(JSON)>" */}
```

- Sits as the **first child inside** the JSX element it refers to (i.e. between that element's opening `>` and its other children). The marker is dropped *into* its target, not floated above it. Newly written markers get a line of their own; older ones may share a line with the content that follows them.
- `text` is base64url-encoded JSON: `{"note": "...", "hint"?: "...", "rect"?: {"x", "y", "w", "h"}, "page"?: n}`.
  - `rect` is present when the comment was left on a dragged region rather than on an element. Values are pixels on the 1920×1080 page canvas, measured from the page's top-left corner. The marker still sits inside the deepest element that contains the region, but the note refers to what is *inside* that region — possibly several children, or only part of the enclosing element.
  - `page` is the 0-based index (into the default export array) of the page the comment was left on.
- Detection regex (authoritative — use exactly this):

  ```
  /\{\/\*\s*@slide-comment\s+id="(c-[a-f0-9]+)"\s+ts="([^"]+)"\s+text="([A-Za-z0-9_\-]+={0,2})"\s*\*\/\}/g
  ```

## Procedure

1. **Identify the target slide(s).**
   - If the user names one (`getting-started`, `q2-roadmap`, etc.), work on that single `slides/<slideId>/index.tsx`.
   - If they say "all" or don't specify, scan every `slides/*/index.tsx`. Process each slide one at a time.

2. **Read the file and find all markers.**
   - Run the regex above against the whole file.
   - For each match, base64url-decode `text` and `JSON.parse` it to get `{ note, hint?, rect?, page? }`.
   - Record each hit as `{ id, lineIndex (0-based), note, hint, rect, page }`.
   - If there are no markers, tell the user and stop.

3. **Understand each comment in context.**
   - The targeted JSX element is the **enclosing** element of the marker — i.e. read upward from the marker line until you reach the unclosed JSX opening tag whose body the marker lives in. That element is the target. (For self-closing elements like `<img />`, the inspector hoists the marker to the nearest non-self-closing ancestor; in that case the comment usually refers to a child of the enclosing element rather than the enclosing element itself — use the `note` text to disambiguate.)
   - Read enough surrounding code (parent element, sibling elements, inline styles) to apply the change faithfully. A comment inside a `<div>` with an inline `background` style usually refers to that element's styling, for example.
   - When the payload has a `rect`, work out which children of the enclosing element fall inside that region (compare their positions and sizes against the rect on the 1920×1080 canvas) and apply the note to those — not to the whole enclosing element.
   - If the `note` is ambiguous, do the smallest reasonable interpretation and mention the assumption in your summary.

4. **Apply edits in reverse line order.**
   - Sort markers by descending `lineIndex` and process one at a time, using the `Edit` tool.
   - Processing top-down would invalidate line numbers for later markers as the file shrinks/grows.

5. **Remove each marker after applying its edit.**
   - Delete the marker token. If nothing else is left on that line, delete the whole line including its trailing `\n`; if content shares the line, keep that content.
   - Never leave a marker behind for an edit you applied — that signals a failure. Markers deliberately skipped per the edge cases below stay in place.

6. **Verify.**
   - After all edits, re-read the file and confirm the only remaining markers are ones you reported as skipped.
   - Confirm the edited JSX is well-formed (balanced tags, no dangling attributes). If the project's `package.json` has typecheck/lint scripts, run them with the project's package manager; scaffolded projects ship neither TypeScript nor a linter — there, rely on the running dev server (or the `build` script) to surface compile errors. Fix any errors you introduced.
   - If the dev server is running, screenshot each edited page via `/s/<id>/preview?p=N` to confirm the change looks right — see **Previewing a page visually** in `slide-authoring`.

7. **Report.**
   - Summarise: `N applied, M skipped` plus a one-line description of each change (including the slide id).

## Plan comments

In the section flow the user can leave a comment on a section or a slide of the plan. Each one is a line in `slides/<slideId>/plan/slide-plan.md`:

```
<!-- @plan-comment id="c-<8hex>" ts="<ISO>" text="<base64url(JSON)>" -->
```

- It sits under the heading it is about: a `## Section — <name>` or a `### Slide — <title>` heading. Read upward from the marker to the nearest heading to find its target.
- `text` is base64url-encoded JSON: `{"note": "..."}`.
- Detection regex: `/^<!--\s*@plan-comment\s+id="(c-[a-f0-9]+)"\s+ts="([^"]+)"\s+text="([A-Za-z0-9_\-]+={0,2})"\s*-->\s*$/gm`

You never change the plan's content yourself. You collect, hand over, and remove the markers:

1. **Collect.** Read every plan marker with its target (`<section>` or `<section> / <title>`) and its note. On a story deck, also read the page markers and sort each note:
   - **look** (size, position, arrangement, color, crowding): it stays a page comment and is applied by the procedure above.
   - **content** (what a page says, its assets, numbers or notes, a page added, removed or moved): it joins the plan comments, with the plan slide its page was built from as the target (find it by the page's title).
2. **Hand over, as one request.** Write all collected notes as one list, `<target>: <note>`, in the order the plan has them. Then:
   - the header says `Review: waiting` (with or without a patch number): the review is open. Give the list to the skill that stopped, `slide-plan`, or `slide-patch` when the line names a patch, as a change asked for during the review. It changes the plan (a patch under review: its patch file too) and keeps the review open.
   - otherwise: run `slide-patch` once with the whole list as its request. Never run it once per comment.

   **When that skill stops for a review**, it tells you to end your turn with its review message and nothing after it. Do not end the turn yet: once the plan is changed, do steps 3 and 4 first, then end the turn with your report followed by that review message as the last thing.
3. **Remove the markers** of every comment you handed over, plan markers and the content page markers alike, once that skill has taken the request into the plan. Delete each marker's whole line. A marker whose target no longer exists, or whose note you could not hand over, stays and is reported as skipped.
4. **Then** apply the remaining page comments by the procedure above. Plan comments always go first: a plan change can rebuild a page that carries a comment, so read the page markers again after the plan skill has finished.

Report once, at the end: `N applied, M skipped`, counting both kinds together, with one line per change.

## base64url decoding helper

```js
function decode(s) {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  return Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8');
}
```

You can run this inline via `node -e '...'` if you need to inspect a payload; otherwise just reason about the decoded string.

## Edge cases

- **Marker with no enclosing JSX element** (shouldn't happen — the inspector won't write one — but if you find one): delete it and note as orphan.
- **Multiple markers stacked on consecutive lines inside the same element**: they all refer to that enclosing element. Read their notes in source order to understand the combined intent, then apply and delete them bottom-up per step 4.
- **Comment asks for something outside the target element's scope** (e.g. "add a new page"): do the closest-reasonable edit and mention the scope expansion in your summary.
- **Can't resolve the comment** (e.g. truly ambiguous, or the file changed shape such that the target element doesn't exist): leave the marker in place and report it as skipped. Don't guess.

## Do not

- Do not touch `package.json`, `open-slide.config.ts`, or files outside `slides/`.
- Do not add dependencies.
- Do not re-introduce markers or leave `TODO` breadcrumbs — the user already has a record in git.

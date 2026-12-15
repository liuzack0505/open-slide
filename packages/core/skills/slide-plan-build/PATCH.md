# Patch mode

How `slide-plan-build` brings a built deck up to date with its plan. The patch format is the **Patch** section of [`references/handoff-schema.md`](references/handoff-schema.md). These steps replace steps 2 and 3 of the skill; steps 4 and 5 follow as written.

Since the build, the user may have changed pages with the inspector, the visual editor, or by asking for look changes. Those edits are theirs: **edit surgically**. Change only what a patch operation names, and keep the page's layout and styling wherever the new content allows.

## P1. Pending patches

The **pending** patches are the files in `plan/patches/` whose number is above the last `deck` number in `build.json`. Take them in order, one at a time, through P2 and P3. With none pending, tell the user the deck is up to date and stop.

## P2. Place every operation

Read the deck: `grep -n ": Page = " slides/<id>/index.tsx`, each page's title and its `notes` entry.

- **change, remove, move a slide**: the page with that title in that section, whose notes agree with the `notes begin` sentence. A run of adjacent pages sharing the title is one planned slide that was split: the whole run is the target.
- **add a slide, and the destination of a move**: the gap between the two named neighbors.
- **a section**: its section page, if the deck has one, and every page in it.

When a place is uncertain (nothing fits, or two places fit), choose the most likely one and list it under **Needs you** with what you found. Do not stop to ask.

## P3. Apply

Apply the operations in the order the patch lists them:

- **add**: design the page as step 2 of the skill describes, matching its neighbors' look (fonts, colors, title position, figure style), and insert it at its place. Insert its `notes` (and `durations`) entry at the same index.
- **change**: edit the existing page in place. Replace what changed in the block — title, assets, figure, text — and keep the page's layout, sizes and styling where the new content still fits them. Replace its `notes` entry with the block's Notes, word for word. Rebuild the page from scratch only when the new content cannot fit the old layout, and say so in the finish message.
- **remove**: delete the page component, its entry in the default export, and its `notes`/`durations` entries.
- **move**: move the page's entry in the default export and its `notes`/`durations` entries, unchanged.
- **section operations**: the same, for every page of the section.

Every page the patch does not name stays exactly as it is. Keep `notes` and `durations` index-aligned after every edit.

Then append to `plan/build.json`: `{ "source": <n>, "deck": <n>, "sha256": "<hash of plan/patches/patch-<n>.md>" }`, with the patch's number for both.

Done when every operation is applied and recorded. Then take the next pending patch.

## Finish

Step 4 of the skill checks the pages you added and changed. In step 5, the first line says `patched: patch <n>` for each patch applied.

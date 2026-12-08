# Slide rules

How `slide-plan-build` turns a planned slide into a page that reads at a glance. These rules decide **what** a page shows: its message, its graphic, how much text. **How** it looks (colors, type, margins, chrome, geometry, the theme's own Title and Footer components) comes from the deck's theme, or from open-slide's defaults when there is none; where a theme says something about look, it wins. Apply the rules by looking at the rendered page (see **Previewing a page visually** in `slide-authoring`) and judging it the way a person in the audience would.

## Core idea

One page = one message = one graphic.

The audience listens to the speaker and only glances at the page. So the page shows the thing, and the speaker says the details. A page that carries a paragraph competes with the speaker. Everything the page does not show is still in the `notes` export.

## Page anatomy

Every page has at least these parts; a theme may add more (a footer, a source line, a logo):

| Part | Content |
|---|---|
| Title | The planned Title. |
| Stage | One graphic: the page's message. |
| Page number | Via `useSlidePageNumber()`. |

The graphic is large enough to read from the back of the room.

## Layout types

Choose one type for each page.

1. **Center stage**: one diagram, picture, video or chart in the center. The default.
2. **Stage + side note**: the graphic takes the larger left part. On the right: one large number with one small line, or a few short numbered steps whose numbers match markers in the graphic.
3. **Flow row**: input → process → output, left to right, a handful of nodes with arrows between them.
4. **Pair**: two images or two states side by side with one arrow or "vs" between them. For before/after and cause/effect.
5. **Panel strip**: a few panels of equal size, a label above each, in sequence left to right.
6. **Evidence**: the table or chart, one highlight on the cell, row or bar that matters, and the key number shown large at the side. Definitions of abbreviations go in a small note below.
7. **Row list**: a few rows, label on the left, value on the right. Only when no graphic is possible.
8. **Section page**: the title and one line.

When a flow, a strip or a list has so many items that each one becomes small, it is two pages, not one.

## From plan content to graphic

| Content | Graphic |
|---|---|
| Procedure, pipeline | Flow row |
| Loop, repeat | Flow with a return arrow |
| Cause and effect, before and after | Pair |
| Comparison of options | Panel strip, or bars |
| One important quantity | Large number + one small line |
| Many quantities | One bar chart with one bar marked; the other numbers stay in the notes |
| Result table | Evidence |
| Structure, relations | Node and line diagram |
| Conditions, rules | Row list |
| Long quote, prompt, code | The few key actions as a flow; the full text stays in the notes |
| Status table, to-do | Row list, or a timeline with marks |

## Text on the page

- **Readable at a glance.** Apart from the title, the labels inside the graphic and the cells of a table, a page carries a short phrase or two: the core idea, nothing more. No paragraphs. No bullets that are sentences.
- **Short labels.** A label is a few words, placed next to the item it names. Use a legend only when direct labels are impossible.
- **Too much content: divide the page or leave the detail to the notes. Never shrink text below the type scale or squeeze spacing to make it fit.**

## Focus

- **One focus.** Each page has one element the audience must see first: the element the plan marks `[focus]`, or the one that carries the page's message. Mark only that element; how it is marked is the theme's.
- **Same thing, same picture.** A thing keeps the same shape, icon and color everywhere in the deck.
- **Named groups.** A group the plan's `Structure` names reads as one group, with its name visible. How it is shown is the theme's.

## Arrangement

- **Reading direction.** Left to right, then top to bottom. Input on the left, result on the right.
- **Even rhythm.** Equal items have equal size and equal gaps, and their edges line up. Repeated items are explicit component instances (see `slide-authoring`).
- **Room to breathe.** Text never touches or overlaps an image or other text.

## Navigator

Use a navigator only when the deck contains an overview flow or diagram page, and three or more later pages each explain one node of it. The navigator is that same overview, shrunk into a corner of each of those pages, with the current node marked. Never invent one.

## Checks

Look at the screenshot of each page, not only at the code.

- Can a person get the message in about three seconds?
- Is there one graphic and one focus?
- Is the text a glance, not a read?
- Do edges align, and are gaps between equal items equal?
- Does anything touch, overlap, or sit near the canvas edge?

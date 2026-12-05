# Layout rules

How `slide-plan-build` turns a planned slide into a page that looks calm and reads at a glance. These rules describe a taste, not a measurement: apply them by looking at the rendered page (see **Previewing a page visually** in `slide-authoring`) and judging it the way a person in the audience would. The canvas, type scale and vertical budget come from `slide-authoring`; these rules decide what goes on the page.

## Core idea

One page = one message = one graphic.

The audience listens to the speaker and only glances at the page. So the page shows the thing, and the speaker says the details. A page that carries a paragraph competes with the speaker. Everything the page does not show is still in the `notes` export.

## Page anatomy

Top to bottom, a page has at most these zones on the 1920×1080 canvas:

| Zone | Where | Content |
|---|---|---|
| Margins | left and right edges | Empty, and generous (at least the `slide-authoring` padding). Every zone aligns to these two edges. |
| Title | top-left, one line | The planned Title. |
| Navigator | top-right corner, small | Only under the navigator rule below. |
| Stage | the large middle area | One graphic. Centered, or left with a side note. |
| Footer | bottom edge, small | Page number via `useSlidePageNumber()`, source line, logo from the theme. |

The theme (when the brief names one) decides the title style, the logo and the footer.

The graphic is large enough to read from the back of the room, and it still leaves clear empty space around it: roughly a third of the stage stays empty. A stage filled edge to edge is too tight; so is a small graphic lost in the middle.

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
- **Too much content: divide the page or leave the detail to the notes. Never shrink text below the `slide-authoring` type scale or squeeze spacing to make it fit.**

## Focus and color

- **One focus.** Each page has one element the audience must see first: the element the plan marks `[focus]`, or the one that carries the page's message. Mark only that element, with the accent color, a highlight, or size.
- **Base color.** The base colors come from the deck's `design` const (or the theme): its text color, its background, and what it uses for lines and secondary text. Ordinary elements are drawn in the base color.
- **Three levels.** Ordinary elements take the base color. Elements that step back take a lighter version of the base. The one focus takes the accent.
- **One accent, chosen once.** Pick the accent and at most one second color for the whole deck, in the `design` const. The second color appears only when the figure's meaning needs it (better against worse, two categories). A page never shows more than these two besides the base.
- **Container colors.** Two group containers may take the deck's two colors, one each, as outline and tint. Three or more containers all take the base color and are told apart by their labels.
- **Same picture, same color, for the same thing** across the deck.

Result pictures, plots and videos keep their own colors; these rules cover what you draw.

## Arrangement

- **Boxes must mean something.** Group with space and alignment first. A box is drawn only when the box is the content (a node in a flow), for a group the plan's `Structure` names (thin outline, very light tint, the group's name on its top edge, never nested), or as a thin frame around a picture whose edge blends into the background. Never a card around each bullet, never one box around everything.
- **Reading direction.** Left to right, then top to bottom. Input on the left, result on the right.
- **Even rhythm.** Equal items have equal size and equal gaps, and their edges line up. Repeated items are explicit component instances (see `slide-authoring`).
- **Room to breathe.** Text never touches or overlaps an image or other text.

## Navigator

Use a navigator only when the deck contains an overview flow or diagram page, and three or more later pages each explain one node of it. The navigator is that same overview, shrunk into the top-right corner of each of those pages, drawn in the lighter base with the current node in the accent color. Never invent one.

## Checks

Look at the screenshot of each page, not only at the code.

- Can a person get the message in about three seconds?
- Is there one graphic and one focus?
- Is the text a glance, not a read?
- Is there clear empty space around the graphic and inside the margins?
- Do edges align, and are gaps between equal items equal?
- Does anything touch, overlap, or sit near the canvas edge?
- Are the colors the deck's base plus one accent (two at most, for a reason)?
- Does every box mean something?

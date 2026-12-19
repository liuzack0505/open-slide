# Planning always stops for review, before production

Planning adds bridges the user never asked for, and the user could see them only as a text list in chat, and only when the brief had `Review: on`. Planning now always stops once the plan is written, and the user checks the structure in the section flow before anything is produced or built. Production moved from before the plan is written to after the review, because production is the slow part (jobs on hosts) and a section or bridge the user drops at review should cost nothing.

A patch stops the same way, but only when it proposes a bridge: a patch that opens no gap holds nothing the user did not ask for.

## Considered options

- **Keep the choice in the brief (`Review: on/off`).** Lets a deck be planned and built unattended. Rejected: the bridges are the part of the plan the user did not write, and with review off they reached the deck unseen.
- **Review after production, before the build.** The plan would be written with every asset on disk, as before. Rejected: the assets of whatever the user drops are wasted, and a structure change during review may need a second production run.
- **Review on a block the agent sends in chat, before the plan is written.** No change to the order of the steps. Rejected: the structure would live in one chat and be lost on a reload, and the section flow would need two readers.

## Consequences

- A brief sent by a user who then leaves produces nothing until they come back, however close "Ready by" is. The panel must say plainly that a review waits.
- The plan is written before its assets exist, so the check that every asset path exists runs after production, and the question about late production steps (full or cheaper version) comes after the review.
- A waiting review is a line in the plan header, `Review: waiting`, so it survives a reload and is seen from any chat. A plan that still carries `Review: on` or `Review: off` is read as having no review waiting.
- A bridge is marked only while its review waits. When the review ends the mark is dropped and the plan keeps no record of which parts were bridges.
- A structure change asked for during a review returns to review. Only "Start building", or saying so in chat, ends it.

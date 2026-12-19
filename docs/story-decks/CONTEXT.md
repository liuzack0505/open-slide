# Story decks

The part of this fork that plans a visual, story-first deck from research results. It exists so a researcher can go from results on their own machine or a lab machine to a finished deck without writing the pages by hand. The words below are the ones to use in interface text, skills and docs; where open-slide's code has another name for the same thing, the entry says so.

## Language

### Decks and plans

**Deck**:
One presentation: a folder under `slides/`. The code calls its id `slideId`.
_Avoid_: Slide (for a whole presentation), presentation

**Page**:
One screen of a deck. The plan's own format is the one exception: a plan file says "slide" for a page it plans (`Slides:`, a slide block, "add a slide"), and the planning skills follow it when they speak of the plan.
_Avoid_: Slide (for one screen, outside the plan's format)

**Story deck**:
A deck that has a plan.
_Avoid_: Story teller, story slide, planned deck

**Plan**:
The single written account of what a story deck will say, page by page, together with the brief it was made from. A deck has at most one.
_Avoid_: Slide plan, outline, storyboard

**Plan id**:
The permanent name of a plan, given when its brief is first saved. It stays the same when the deck is renamed and is what a host knows the plan by.
_Avoid_: Deck id, slide id

**Planning**:
The work of turning a brief and its sources into a plan and then into a story deck.
_Avoid_: Story telling, slide-plan workflow

**Brief**:
What the user states before planning starts: topic, audience, report time, length, draft structure and sources. The brief form collects it.
_Avoid_: Prompt, request

**Section**:
A named run of pages in a plan that carries one message.
_Avoid_: Chapter, module, part

**Draft section**:
A section that comes from the draft structure the user gave in the brief or in a patch.
_Avoid_: User section, original section

**Gap**:
A point in the story where the audience would lose the thread.

**Bridge**:
A section or page the agent proposes to close a gap. It exists only until the review ends: a bridge still in the plan when the review ends becomes plain content.
_Avoid_: Gap section, agent section, added section

**Section flow**:
The view that takes the place of the page and shows a plan's sections in order, with bridges told apart from the rest while a review waits. It changes nothing by itself: the user picks sections or pages there, and the next chat message is about what is picked.
_Avoid_: Slide design, canvas, story map, outline

**Review**:
The stop between the written plan and the build, where the user checks the structure in the section flow and asks in chat for what to change. Planning and patches both stop for it.
_Avoid_: Approval, sign-off

**Plan comment**:
A note the user leaves on a section or page in the section flow, kept with the plan until the agent applies it.
_Avoid_: Section comment, flow comment

**Patch**:
A content change to a story deck that already has a plan.
_Avoid_: Edit, update, revision

**Plan lock**:
The rule that only one chat at a time may change a deck's plan.

### Sources

**Source**:
A place the results for a story deck come from. It is either a folder source or a Claude session source.
_Avoid_: Input, data, result folder

**Folder source**:
A source that is a folder of result files, on the user's machine or on a host.

**Claude session source**:
A source that is a Claude Code session in which the user ran the experiments.
_Avoid_: Session, session source

**Digest**:
A condensed account of a Claude session source: the folders it touched, the files it wrote, what ran and what failed.

**Host**:
A remote machine that holds sources, named by its SSH alias.
_Avoid_: Server, remote, machine

**Ready check**:
The test that a host can be used as a source: it can be reached, logged in to without a password, and runs shell commands. A host that fails it cannot be picked.
_Avoid_: Host check, connection test

### Work on a host

**Staging folder**:
The one folder on a host that planning writes into, named by the plan id. Sources are only read.

**Job**:
A script the agent starts on a host and leaves running, then checks on until it ends.
_Avoid_: Worker, remote agent

**Survey**:
Reading the sources to learn what results exist and what they show.

**Production**:
Making the pictures and figures the plan calls for from the sources.
_Avoid_: Rendering, generation

### open-slide

**Dev server**:
The local process that serves open-slide while the user works.
_Avoid_: Server

**Agent panel**:
The side panel where the user talks to the agent. The brief form and the patch form open inside it.
_Avoid_: Dock, assistant

**Chat**:
One conversation in the agent panel. The code calls it a session.
_Avoid_: Session, thread

**Allow**:
What the user, or open-slide for them, does to let the agent run a command. The modes are Supervised, Auto-accept edits, Auto and Full access.
_Avoid_: Approve, auto-approve

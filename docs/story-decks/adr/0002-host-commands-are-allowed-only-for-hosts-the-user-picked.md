# Host commands are allowed only for hosts the user picked

Planning from a host makes the agent run dozens of `ssh`, `scp` and `rsync` commands, and the agent panel asks the user to allow each one. The agent runner allows the safe ones itself, outside Supervised mode: the host is in the deck's plan, the user picked that host for that deck in the brief or patch form, the SSH config knows it, a copy sends files only from the deck or the planning skill, and a fetch lands only in the deck's assets, judged after following symlinks. Anything else is left to the panel's normal prompt.

The first version read the trusted hosts from the plan alone. The agent edits the plan, and the patch skill tells it to add a new host there, so an agent that wrote a host into the plan was allowed to use it without the user seeing it. The hosts the user picks are now recorded in `~/.open-slide/picked-hosts.json`, outside every project, by the two requests the forms send. A write to that file from the agent is a command the user is asked about.

## Considered options

- **A fixed allow rule for every `ssh` command.** One line, but it lets the agent run any command on any host without asking. Rejected outright.
- **No automatic allowing.** Always safe, but dozens of prompts per deck.
- **The picks inside the project.** Simpler to find and to share, but the agent edits project files without asking, which is the hole this closes.

## Consequences

- A host that the agent adds, or that the user types into the plan by hand, asks every time until it is added in a form. A deck planned before this rule has no picks and asks until its brief or a patch is saved once.
- The picks follow a deck when open-slide renames it. They are per machine and per project folder: moving the project, or cloning it elsewhere, starts with none.
- A fetch is allowed only into an assets folder that is a real folder, not a link.
- The planning requests refuse a host that the SSH config does not know, and refuse a request that another site made the browser send, for reads as well as writes.
- The picks of a deck are dropped when the deck is deleted, and when a deck is made or copied under its id, so a new deck never starts with another deck's hosts.
- This is not a wall against the agent. A request to the dev server from a command line, such as `curl`, is taken like one from the forms, so an agent that may run that command without a prompt can record a pick itself. The user is asked about it in Supervised and Auto-accept edits; in Auto the provider's own judgement decides, and in Full access nothing asks. The rule stops the quiet path, an edit to the plan, not a determined one.
- Only the Claude provider is covered. Codex users allow by hand or use Full access.

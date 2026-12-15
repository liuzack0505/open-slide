# The local agent does all host work over SSH; hosts need only login

Planning must survey sources and produce assets on a host. The first design ran a second agent there, the worker: Claude Code on the host, started headless with a job file, with its permissions granted in advance. We dropped it. The agent on the user's machine now does everything itself: read commands, scripts it writes and sends, long scripts started detached and checked on until they end, and one zip fetched back.

The worker asked each host for Claude Code installed and signed in, on the PATH of an SSH command, with allow rules in its settings and a route to Anthropic's API. Many lab machines cannot meet that, and a stranger who must do it before a first deck will give up. It was also the unproven half: the one real deck made with this feature, a first plan and nine patches, used direct commands only, on a host where Claude Code was not installed. And it moved the real work to a place open-slide cannot see.

## Considered options

- **The worker only.** Heavy work runs next to the data with no round trips, but every host needs the full setup and nothing had shown it working.
- **Both, with direct mode as the fallback.** Two sets of instructions to keep and test, one of them still unproven.

## Consequences

- A host needs login without a password, and `python3` only for a Claude session source. The ready check tests the login and that the host's shell runs POSIX commands, which every job needs; it asks for nothing to be installed.
- Every host command is a plain `ssh` or `scp` that open-slide reads before it allows it, and the user sees each one in the agent panel.
- A long step survives a closed lid because it is detached, but the deck is finished only when the local agent checks on it again. Nothing on the host reports back by itself.
- Surveying a very large source costs more round trips and more of the local agent's context than a worker would.
- The scripts are kept in the deck's `plan/jobs/` and on the host, so a patch can read or rerun them.
- A worker can return later as an option for hosts that have Claude Code. It must not become a requirement.

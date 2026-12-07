# Server setup for slide-plan (one time per server)

`slide-plan` and `slide-patch` run a Claude Code agent on each SSH source with the `slide-worker` skill. Each server needs the following once.

## 1. Password-free SSH from the laptop

```bash
ssh-copy-id -i ~/.ssh/id_rsa.pub <alias>          # asks the password one last time
ssh -o BatchMode=yes <alias> true && echo OK      # must print OK with no prompt
```

The brief form shows each host as **ready** or **needs login**. A server that accepts no SSH key (password or one-time code only) cannot be used as a source.

## 2. Claude Code on the server

The server must reach `api.anthropic.com`.

```bash
ssh <alias>
curl -fsSL https://claude.ai/install.sh | bash     # or: npm install -g @anthropic-ai/claude-code
claude                                             # sign in once, then /exit
claude --version
```

`claude` must be on the `PATH` of a non-interactive SSH command: check with `ssh <alias> 'command -v claude'` from the laptop. If it prints nothing, add the install folder (often `~/.local/bin`) to `PATH` in `~/.bashrc` above its "if not interactive, return" line, or in `~/.profile` / `~/.zshenv`.

## 3. What the worker may do

A headless run cannot ask for approval, so its tools are allowed up front. Add to the server's `~/.claude/settings.json` (merge with what is there):

```json
{
  "permissions": {
    "allow": [
      "Read",
      "Glob",
      "Grep",
      "Edit(~/slideplan-out/**)",
      "Write(~/slideplan-out/**)",
      "Bash(ls:*)",
      "Bash(find:*)",
      "Bash(du:*)",
      "Bash(df:*)",
      "Bash(wc:*)",
      "Bash(head:*)",
      "Bash(tail:*)",
      "Bash(cat:*)",
      "Bash(date:*)",
      "Bash(hostname:*)",
      "Bash(nvidia-smi:*)",
      "Bash(mkdir:*)",
      "Bash(cp:*)",
      "Bash(touch:*)",
      "Bash(zip:*)",
      "Bash(unzip:*)",
      "Bash(python:*)",
      "Bash(python3:*)",
      "Bash(conda run:*)",
      "Bash(ffmpeg:*)",
      "Bash(ffprobe:*)",
      "Bash(pdftoppm:*)"
    ]
  }
}
```

Anything else is denied, and the worker reports it in its `progress.md` as `denied: <command>`. Add the commands your own scripts need (e.g. `"Bash(bash scripts/render.sh:*)"`) when a run reports them.

## 4. Check

From the laptop:

```bash
ssh -o BatchMode=yes <alias> 'command -v claude && claude --version && python3 --version'
```

`python3` (any 3.x, standard library only) runs the session digest for session sources.

The `slide-worker` skill itself is copied to the server's `~/.claude/skills/` automatically at the start of every run.

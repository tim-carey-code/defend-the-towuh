For any game-development task, load the `router` skill first and follow the skill it points to.

## Working in several sessions at once

Several Claude Code sessions may work on this repo at the same time. Each job has its own folder (git worktree) and branch.

| Folder | Branch | Job |
| --- | --- | --- |
| `defend-the-towuh` | `feature/sell-floors-splat-pixel-art` | PR #1, merged 2026-12-19. Free for the next job on a new branch from `main` |
| `defend-the-towuh-phone` | `feature/phone-layout` | Phone, touch, hosting and tips (PR #2) |
| `defend-the-towuh-<job>` | `feature/<job>` | Any other job |

- One session per folder, one branch per folder. For a new job, run `git worktree add ../defend-the-towuh-<job> -b feature/<job> <base>`, then `npm install` in `prototypes/elevator`. Add a row above.
- Before editing, run `git status` and `git worktree list`. Changes you did not make belong to someone else: ask first.
- Never edit, switch, stash or clean another session's folder. Leave worktrees under `/tmp` alone.
- Give each folder its own dev server port with `--strictPort`: 5173 for `defend-the-towuh`, 5174 for `defend-the-towuh-phone`, then 5175 and up.
- Commit when a piece of work is done and checked. Push or open a pull request only when the user asks.
- Merge pull requests with a merge commit, not a squash, while another branch is built on them.

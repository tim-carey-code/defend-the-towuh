For any game-development task, load the `router` skill first and follow the skill it points to.

## Working in several sessions at once

Several Claude Code sessions may work on this repo at the same time. Each job has its own folder (git worktree) and branch.

| Folder | Branch | Job |
| --- | --- | --- |
| `defend-the-towuh` | `feature/release-prep` | Release prep: post-merge review fixes, playtest recorder, polish, release docs. Dev port 5173 |
| `defend-the-towuh-m3` | `feature/m3-new-content` | PR #3, merged 2026-12-21. Its last review fixes are in `feature/release-prep`; remove once that merges |
| `defend-the-towuh-ui-cleanup` | `feature/ui-cleanup` | PR #4, merged 2026-12-21. Its last review fixes are in `feature/release-prep`; remove once that merges |
| `defend-the-towuh-<job>` | `feature/<job>` | Any other job |

- One session per folder, one branch per folder. For a new job, run `git worktree add ../defend-the-towuh-<job> -b feature/<job> <base>`, then `npm install` in `game`. Add a row above.
- Before editing, run `git status` and `git worktree list`. Changes you did not make belong to someone else: ask first.
- Never edit, switch, stash or clean another session's folder. Leave worktrees under `/tmp` alone.
- Give each folder its own dev server port with `--strictPort`: 5173 for `defend-the-towuh`, then 5174 and up for other folders.
- Commit when a piece of work is done and checked. Push or open a pull request only when the user asks.
- Merge pull requests with a merge commit, not a squash, while another branch is built on them.

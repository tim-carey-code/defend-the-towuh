For any game-development task, load the `router` skill first and follow the skill it points to.

## Working in several sessions at once

Several Claude Code sessions may work on this repo at the same time. Each job has its own folder (git worktree) and branch.

| Folder | Branch | Job |
| --- | --- | --- |
| `defend-the-towuh` | `main` | Free for the next job on a new branch from `main` (PR #1 and #2 merged) |
| `defend-the-towuh-m0` | `feature/m0-quick-fixes` | M0 quick fixes, now part of PR #3 |
| `defend-the-towuh-m1` | `feature/m1-teach-the-mechanic` | M1 teach the mechanic, now part of PR #3 |
| `defend-the-towuh-m2` | `feature/m2-campaign-engine` | M2 campaign engine, now part of PR #3 |
| `defend-the-towuh-m3` | `feature/m3-new-content` | PR #3: M0-M6, campaign, endless, new shops, `game/` move |
| `defend-the-towuh-ui-cleanup` | `feature/ui-cleanup` | PR #4: UI cleanup (wave board, tips, camera fit). Stacked on PR #3. Dev port 5175 |
| `defend-the-towuh-phone` | `feature/phone-layout` | Phone, touch, hosting and tips (PR #2, merged) |
| `defend-the-towuh-<job>` | `feature/<job>` | Any other job |

- One session per folder, one branch per folder. For a new job, run `git worktree add ../defend-the-towuh-<job> -b feature/<job> <base>`, then `npm install` in `game`. Add a row above.
- Before editing, run `git status` and `git worktree list`. Changes you did not make belong to someone else: ask first.
- Never edit, switch, stash or clean another session's folder. Leave worktrees under `/tmp` alone.
- Give each folder its own dev server port with `--strictPort`: 5173 for `defend-the-towuh`, 5174 for `defend-the-towuh-phone`, then 5175 and up.
- Commit when a piece of work is done and checked. Push or open a pull request only when the user asks.
- Merge pull requests with a merge commit, not a squash, while another branch is built on them.

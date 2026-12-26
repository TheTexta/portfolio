# GitHub issues

Use `gh` from this checkout. Before filing the first issue in a session,
verify `gh repo view --json nameWithOwner` returns `TheTexta/portfolio`.
If it differs, confirm the target with the user before writing.

Track requests and specs in issues. Exclude pull requests from triage.
GitHub numbers both together. For an ambiguous number, try `gh pr view <n>`
before `gh issue view <n>`. Post the resolution before closing the issue
so the comment appears even if someone already closed it.

## Relationships

- Link a child with `gh issue create --parent <parent>` or
  `gh issue edit <parent> --add-sub-issue <child>`. If unavailable,
  put `Part of #<parent>` at the top of the child and list it on the parent.
- Use `gh issue edit <child> --add-blocked-by <blocker>` for dependencies.
  If unavailable, start the child body with `Blocked by: #<n>, #<n>`.
- Count open blockers with
  `gh api repos/{owner}/{repo}/issues/<n> --jq .issue_dependencies_summary.blocked_by`.
  For text dependencies, check each linked issue. All blockers must be closed.

## Wayfinding operations

Use one `wayfinder:map` issue with Notes, Decisions so far and Fog.
Link child issues labelled `wayfinder:<type>` for research, prototype,
grilling or task. In map order, pick the first open, unassigned child
with no open blockers. Claim it with `gh issue edit <n> --add-assignee @me`
as the first write. Comment with the answer, close the child and link
the decision under Decisions so far on the map.

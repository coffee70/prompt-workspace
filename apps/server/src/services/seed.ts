import fs from "node:fs";
import path from "node:path";

const starters: Array<{ relativePath: string; content: string }> = [
  {
    relativePath: "Debugging/resurfacing-check.prompt",
    content: `---
name: Resurfacing Check
description: Determine whether a change may reintroduce a historical issue
tags:
  - debugging
  - regressions
fields:
  commit_hash:
    label: Commit Hash
    type: text
    required: true
  component:
    label: Component
    type: text
  past_issues:
    label: Past Issues
    type: textarea
    required: true
---

Investigate whether this change may be resurfacing a previously seen issue.

Commit: {{ commit_hash }}
Component: {{ component }}

Past issues:
{{ past_issues }}
`,
  },
  {
    relativePath: "Reviews/pr-review.prompt",
    content: `---
name: PR Review
description: Review a pull request with structured findings
fields:
  pr_summary:
    label: PR Summary
    type: textarea
    required: true
  changed_files:
    label: Changed Files
    type: textarea
  risk_level:
    label: Risk Level
    type: select
    options: [low, medium, high]
    default: medium
---

Review this pull request.

Summary:
{{ pr_summary }}

Changed files:
{{ changed_files }}

Risk level: {{ risk_level }}
`,
  },
];

export function seedTemplatesIfEmpty(promptRoot: string) {
  const entries = fs.readdirSync(promptRoot, { withFileTypes: true });
  if (entries.length > 0) {
    return;
  }

  for (const starter of starters) {
    const absolutePath = path.join(promptRoot, starter.relativePath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, starter.content, "utf8");
  }
}

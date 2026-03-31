# Prompt Workspace

Local-first prompt authoring workspace for `.prompt` files backed by a mounted host directory.

## MVP features

- Filesystem-backed prompt library under `~/.prompts`
- Three-pane UI: file tree, editor, fields/preview/history
- YAML frontmatter parsing and field schema support
- Inferred fields from `{{ variables }}`
- Nunjucks-based rendering for variables, `if`, and `for`
- Autosave, recent templates, last-used values, and run history in SQLite
- Docker packaging for localhost deployment

## Local development

```bash
pnpm install
pnpm dev
```

Default local paths when running outside Docker:

- prompts: `.local/prompts`
- app DB: `.local/app/app.db`

## Docker

```bash
mkdir -p ~/.prompts ~/.prompts-app
docker compose -f docker/docker-compose.yml up --build
```

The app binds to `http://127.0.0.1:3000`.

If port `3000` is already taken on the host:

```bash
HOST_PORT=3001 docker compose -f docker/docker-compose.yml up --build
```

Mounted paths:

- host `~/.prompts` -> container `/data/prompts`
- host `~/.prompts-app` -> container `/data/app`

## Prompt format

```prompt
---
name: Example
description: Demo template
fields:
  repo:
    label: Repo
    type: text
    required: true
---

Review {{ repo }}
```

Supported field types:

- `text`
- `textarea`
- `boolean`
- `select`
- `list`

Supported template syntax:

- `{{ variable }}`
- `{% if condition %}...{% endif %}`
- `{% for item in items %}...{% endfor %}`

## Verification

```bash
pnpm check
pnpm build
```

## Notes

- Prompt files remain the source of truth. The database stores only app state.
- The server uses Node 22's built-in SQLite driver, so no external database service is required.
- On first run, starter templates are seeded if the prompt root is empty.

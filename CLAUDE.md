# Instructions for AI assistants

- Do **not** modify `AI-usage-notes.md` unless the user explicitly asks you to update it. Never update it automatically as part of other changes.
- Keep 100% statement and branch coverage in both apps:
  - backend: tests go through the HTTP API only (`rest_framework.test.APIClient`), in `backend/tests/`.
  - frontend: tests are screen tests (render a page, query with `screen`), in `frontend/__tests__/`.
- Game rules and assumptions live in `backend/game/config.py`; record new assumptions in the README's "Decisions and assumptions" table.
- One class per file: every class (model, view, serializer, throttle, dataclass, exception, ...) lives in its own module, named after the class in snake_case. Module-level functions and constants may share a file.

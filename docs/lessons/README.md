# Lessons

Things our checks missed before. Builders and reviewers read them all before starting: `cat docs/lessons/*.md`.

Each lesson is its own small file, so two pull requests never edit the same lines.

- **Add one** when the owner reports something we should have caught and no test covers it yet: a new file `docs/lessons/YYYY-MM-DD-HHMM-short-name.md` (UTC time, as for decisions) holding one bullet. Say who should have caught it, what to check, and what went wrong.
- **Delete it** in the pull request that adds a test for it.
- Keep it to about 20 lessons. When there are more, turn some into tests first.
- This repository is public: no names, personal details or real bookmarks.

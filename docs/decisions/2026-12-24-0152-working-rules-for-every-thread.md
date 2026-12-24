**2026-12-24: Every thread follows the same steps from request to hand-over, and what our checks miss is kept in a short lessons list.** The owner kept finding basic problems that passing tests hadn't caught: quick filters vanished once one was picked, a bar covered part of the list, and category suggestions didn't fit new sites. Some screens were also built first and corrected afterwards. The owner agreed to these rules, now in CLAUDE.md:

- One change per thread, so nothing gets buried in a long one. Downside: more threads to look through.
- Agree what "done" means before building, with a clickable mock-up and a short list. Downside: more for the owner to look at first, and building starts later.
- Use the change the way the owner would, read real results one by one, and have reviewers who didn't build it check it. Downside: each change takes longer.
- After a miss, find the gap and add a test. What a test cannot fully cover yet becomes a lesson.

Lessons are one file each in `docs/lessons/`, like the decision files, so pull requests don't clash. There is no joined-up page to rebuild, because the list stays short. A lesson is deleted once a test covers it.

# pdfannot

Plan and decisions: `.agents/pdf-annotation-plan.md`. Tasks live as kanban cards in `.devtool/features/`.

## Workflow

- Only work on cards whose frontmatter `status` is `in-progress`. Never start a card in backlog, todo, review or done.
- The user reviews cards and moves them to in-progress themselves. If nothing is in-progress, ask which card to start.
- Don't move cards between columns, with one exception: when a task is finished, move its card from in-progress to `review` yourself (set `status: "review"`). Never move it to done; the user confirms that.
- Before moving a card to review, attach evidence on the card under an `## Evidence` section:
  - the exact commands to reproduce, runnable from the project root
  - the real output of those commands (captured by running them, not written from memory)
  - a short note on what the output proves
- Then tell the user the card is ready for review.
- Git setup (`git init`, commits, remotes) is done by the user.
- Keep project rules like these in this file, not in Claude's user-level memory.

## Code style

The user is new to JS and wants to fully understand every line. Write for a beginner.

- Plain, explicit code. Prefer named variables over clever one-liners and deep destructuring.
- Fine to use: anonymous/arrow functions, lambdas, higher-order functions (`map/filter/reduce`) and ternaries. Keep ternaries to one level (no nesting) and chains short.
- Descriptive names (`highlightedText`, not `ht`). One function does one thing.
- Avoid advanced features unless needed: no generics gymnastics, decorators, proxies or heavy async tricks. If one is needed, explain it in the reply.
- Small focused modules.
- Comments: as few as possible. No docstrings. Let names explain the code. Comment only the non-obvious "why", never the "what".
- When introducing a JS/TS concept the user may not know (async/await, ESM imports, Buffer, Uint8Array), explain it briefly in the reply, not in the code.

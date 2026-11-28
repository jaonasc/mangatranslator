const assert = require("node:assert/strict");
const { recoverQueue } = require("./queue-state");
const source = {
  books: [
    {
      id: "b",
      chapters: [
        {
          id: "c",
          files: ["done", "working", "waiting", "failed"],
          pages: {
            done: { status: "concluída", output: "saved" },
            working: { status: "traduzindo", output: "old" },
            waiting: { status: "fila" },
            failed: { status: "erro", output: "previous" },
          },
        },
      ],
    },
  ],
  progress: { pageStarted: 123, step: "EraseText" },
};
recoverQueue(source);
assert.equal(source.books[0].chapters[0].pages.done.status, "concluída");
assert.equal(source.books[0].chapters[0].pages.working.status, "fila");
assert.equal(source.books[0].chapters[0].pages.working.output, "old");
assert.equal(source.progress.pageStarted, null);
assert.equal(source.recovery.pending, 2);
assert.equal(source.recovery.failed, 1);
console.log(
  "Recuperação preserva páginas concluídas e resultados anteriores: OK",
);

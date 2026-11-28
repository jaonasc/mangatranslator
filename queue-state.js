function recoverQueue(state) {
  let pending = 0,
    failed = 0;
  const jobs = [];
  for (const b of state.books)
    for (const c of b.chapters)
      for (const file of c.files) {
        const page = c.pages[file];
        if (page?.status === "traduzindo") page.status = "fila";
        if (page?.status === "fila") {
          pending++;
          jobs.push({ bookId: b.id, chapterId: c.id, file });
        }
        if (page?.status === "erro") failed++;
      }
  if (state.progress) {
    state.progress.pageStarted = null;
    state.progress.step = null;
    state.progress.paused = true;
  }
  if (pending && !state.progress)
    state.progress = { pages: jobs, paused: true };
  if (state.progress) state.progress.pages ||= [];
  if (state.progress)
    for (const job of jobs)
      if (
        !state.progress.pages.some(
          (p) =>
            p.bookId === job.bookId &&
            p.chapterId === job.chapterId &&
            p.file === job.file,
        )
      )
        state.progress.pages.push(job);
  state.recovery = { pending, failed };
}
module.exports = { recoverQueue };

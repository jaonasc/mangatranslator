let state,
  view = "library",
  bookId = null,
  chapterId = null,
  readerIndex = 0,
  readerMode = "translated";
const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  fileUrl = (p) =>
    "file:///" +
    p
      .replace(/\\/g, "/")
      .split("/")
      .map(encodeURIComponent)
      .join("/")
      .replace("%3A", ":");
function book() {
  return state.books.find((x) => x.id === bookId);
}
function chapter() {
  return book()?.chapters.find((x) => x.id === chapterId);
}
function stats(c) {
  let p = Object.values(c.pages);
  return `${c.files.length} páginas · ${p.filter((x) => ["concluída", "revisada"].includes(x.status)).length} traduzidas`;
}
function heading(k, title, desc, buttons = "") {
  return `<div class="heading"><div><div class="eyebrow">${k}</div><h1>${esc(title)}</h1><p>${desc}</p></div><div class="actions">${buttons}</div></div>`;
}
function render() {
  if (!state) return;
  const count = state.books
    .flatMap((b) => b.chapters)
    .flatMap((c) => Object.values(c.pages))
    .filter((p) => ["fila", "traduzindo"].includes(p.status)).length;
  $("#queue-count").textContent = count || "";
  const progress = state.progress;
  const panel = $("#translation-progress");
  const pages = (progress?.pages || [])
    .map(
      (job) =>
        state.books
          .find((b) => b.id === job.bookId)
          ?.chapters.find((c) => c.id === job.chapterId)?.pages[job.file],
    )
    .filter(Boolean);
  panel.hidden = !pages.length;
  if (pages.length) {
    const done = pages.filter(
      (p) => !["fila", "traduzindo"].includes(p.status),
    ).length;
    const errors = pages.filter((p) => p.status === "erro").length;
    const percent = Math.round((done * 100) / pages.length);
    const working = pages.some((p) => p.status === "traduzindo");
    const label = working
      ? "Traduzindo página"
      : progress.paused && done < pages.length
        ? "Fila pausada"
        : done === pages.length
          ? "Processamento concluído"
          : "Aguardando tradução";
    panel.innerHTML = `<div class="progress-label"><strong>${label}</strong><span>${done} de ${pages.length} páginas processadas · ${percent}%${errors ? ` · ${errors} com erro` : ""}</span></div><progress max="${pages.length}" value="${done}" aria-label="Páginas processadas"></progress>${working ? "<small>Processando a página atual; o progresso avança ao terminá-la.</small>" : ""}`;
  }
  $("#quick-language").value = state.source;
  document
    .querySelectorAll("nav button")
    .forEach((x) => x.classList.toggle("active", x.dataset.view === view));
  let html = "";
  if (view === "library" && !bookId) {
    $("#crumb").textContent = "Seu espaço / Biblioteca";
    html = heading(
      "Seu espaço de leitura",
      "Minha biblioteca",
      "Suas histórias, organizadas em um só lugar.",
      '<button class="button secondary" id="add-files">Adicionar imagens</button><button class="button" id="add">＋ &nbsp; Adicionar pastas</button>',
    );
    html +=
      '<div class="toolbar">Suas obras <div class="actions"><input id="search" placeholder="Buscar obra" aria-label="Buscar obra"><span>' +
      state.books.length +
      " obras</span></div></div>";
    html += state.books.length
      ? '<div class="grid">' +
        state.books
          .map((b) => {
            const f = b.chapters[0]?.files[0];
            return `<button class="book" data-book="${b.id}"><div class="cover ${f ? "" : "empty"}">${f ? `<img src="${fileUrl(f)}">` : "▧"}</div><div class="book-info"><b>${esc(b.name)}</b><p>${b.chapters.length} capítulos</p></div></button>`;
          })
          .join("") +
        "</div>"
      : '<div class="empty-state"><div class="symbol">▧</div><h2>Sua próxima história começa aqui</h2><p>Adicione uma pasta de HQ ou mangá para organizar os capítulos e preparar a tradução.</p><button class="button" id="add-empty">＋ &nbsp; Adicionar pastas</button></div>';
  } else if (view === "library" && bookId && !chapterId) {
    const b = book();
    if (!b) {
      bookId = null;
      return render();
    }
    $("#crumb").textContent = "Biblioteca / " + b.name;
    html = heading(
      "Sua biblioteca",
      b.name,
      `${b.chapters.length} capítulos na sua coleção`,
      `<button class="button secondary" id="back">← Biblioteca</button><button class="button" id="translate-book">Traduzir obra</button>`,
    );
    html +=
      '<div class="toolbar">Capítulos <span>Ordem pelo nome do arquivo</span></div>' +
      b.chapters
        .map(
          (c) =>
            `<div class="chapter"><div class="chapter-icon">▤</div><div class="chapter-main"><b>${esc(c.name)}</b><p>${stats(c)}</p></div><div class="actions"><button class="button secondary small" data-read="${c.id}">Ler</button><button class="button secondary small" data-chapter="${c.id}">Ver páginas</button><button class="button small" data-translate="${c.id}">Traduzir</button></div></div>`,
        )
        .join("") +
      `<p><button class="button secondary small" id="remove">Remover da biblioteca</button></p>`;
  } else if (view === "library" && chapterId) {
    let c = chapter();
    if (!c) {
      chapterId = null;
      return render();
    }
    $("#crumb").textContent = `Biblioteca / ${book().name} / ${c.name}`;
    html = heading(
      "Capítulo",
      c.name,
      stats(c),
      `<button class="button secondary" id="back-chapter">← Capítulos</button><button class="button secondary" id="read-chapter">Ler capítulo</button><button class="button secondary" id="export">Exportar</button><button class="button" id="translate-chapter">Traduzir capítulo</button>`,
    );
    html +=
      '<div class="toolbar">Páginas <span>Clique para ler</span></div><div class="pages">' +
      c.files
        .map(
          (f, i) =>
            `<div class="page"><button class="page-preview" data-page="${i}"><img src="${fileUrl(c.pages[f]?.output || f)}"><b>${esc(f.split(/[\\/]/).pop())}</b><small>${esc(c.pages[f]?.status || "Original")}</small></button><div class="reorder"><button data-move="${i}" data-direction="-1" aria-label="Mover página para trás">←</button><button data-move="${i}" data-direction="1" aria-label="Mover página para frente">→</button></div></div>`,
        )
        .join("") +
      "</div>";
  } else if (view === "queue") {
    $("#crumb").textContent = "Seu espaço / Fila de tradução";
    let jobs = [];
    for (const b of state.books)
      for (const c of b.chapters)
        for (const f of c.files) {
          const p = c.pages[f];
          if (p) jobs.push({ b, c, f, p });
        }
    html = heading(
      "Atividade",
      "Fila de tradução",
      "Acompanhe o progresso das suas páginas.",
      '<button class="button secondary" id="pause">Pausar</button><button class="button" id="resume">Continuar</button>',
    );
    html += jobs.length
      ? jobs
          .map(
            ({ b, c, f, p }) =>
              `<div class="chapter"><div class="chapter-icon">◷</div><div class="chapter-main"><b>${esc(f.split(/[\\/]/).pop())}</b><p>${esc(b.name)} · ${esc(c.name)}${p.message ? " · " + esc(p.message) : ""}</p></div><span class="status">${esc(p.status)}</span></div>`,
          )
          .join("")
      : '<div class="empty-state"><div class="symbol">◷</div><h2>A fila está vazia</h2><p>Escolha um capítulo na biblioteca para começar.</p></div>';
  } else {
    $("#crumb").textContent = "Seu espaço / Ajustes";
    html = heading(
      "Preferências",
      "Ajustes",
      "Defina como suas páginas serão traduzidas.",
    );
    html += `<div class="settings-card"><h3>Tradução local</h3><p class="muted">Escolha o idioma das páginas originais. A tradução será para português.</p><label class="field">Idioma original<select id="source"><option value="ja">Japonês</option><option value="en">Inglês</option><option value="ko">Coreano</option><option value="zh">Chinês</option></select></label><label class="field">Modelo de tradução<select id="translator"><option value="gemma">TranslateGemma · precisão</option><option value="qwen">Qwen · contexto</option><option value="nllb">NLLB · padrão</option></select></label><label class="field">Pasta do motor<div class="actions"><input id="engine-path" value="${esc(state.enginePath)}" style="flex:1"><button class="button secondary small" id="choose-engine">Procurar</button></div></label><button class="button" id="save-settings">Salvar ajustes</button></div>`;
  }
  $("#content").innerHTML = html;
  bind();
}
function bind() {
  if ($("#search"))
    $("#search").oninput = (e) => {
      const q = e.target.value.toLocaleLowerCase("pt-BR");
      document
        .querySelectorAll(".book")
        .forEach(
          (card) =>
            (card.hidden = !card
              .querySelector("b")
              .textContent.toLocaleLowerCase("pt-BR")
              .includes(q)),
        );
    };
  document
    .querySelectorAll("[data-move]")
    .forEach(
      (e) =>
        (e.onclick = () =>
          api.movePage(
            bookId,
            chapterId,
            Number(e.dataset.move),
            Number(e.dataset.direction),
          )),
    );
  const on = (s, fn) => {
    let e = $(s);
    if (e) e.onclick = fn;
  };
  on("#add", () => api.import());
  on("#add-files", () => api.importFiles());
  on("#add-empty", () => api.import());
  document.querySelectorAll("[data-book]").forEach(
    (e) =>
      (e.onclick = () => {
        bookId = e.dataset.book;
        render();
      }),
  );
  document.querySelectorAll("[data-chapter]").forEach(
    (e) =>
      (e.onclick = () => {
        chapterId = e.dataset.chapter;
        render();
      }),
  );
  document
    .querySelectorAll("[data-translate]")
    .forEach((e) => (e.onclick = () => api.queue(bookId, e.dataset.translate)));
  document.querySelectorAll("[data-read]").forEach(
    (e) =>
      (e.onclick = () => {
        chapterId = e.dataset.read;
        readerIndex = 0;
        readerMode = "translated";
        render();
        openReader();
      }),
  );
  on("#read-chapter", () => {
    readerIndex = 0;
    readerMode = "translated";
    openReader();
  });
  document.querySelectorAll("[data-page]").forEach(
    (e) =>
      (e.onclick = () => {
        readerIndex = +e.dataset.page;
        readerMode = "translated";
        openReader();
      }),
  );
  on("#back", () => {
    bookId = null;
    render();
  });
  on("#back-chapter", () => {
    chapterId = null;
    render();
  });
  on("#translate-book", () => api.queue(bookId, null));
  on("#translate-chapter", () => api.queue(bookId, chapterId));
  on("#export", () => api.export(bookId, chapterId));
  on("#remove", async () => {
    await api.remove(bookId);
    bookId = null;
    render();
  });
  on("#pause", () => api.pause());
  on("#resume", () => api.resume());
  if ($("#source")) $("#source").value = state.source;
  if ($("#translator")) $("#translator").value = state.translator || "gemma";
  on("#choose-engine", async () => {
    let p = await api.engine();
    if (p) $("#engine-path").value = p;
  });
  on("#save-settings", () =>
    api.settings({
      source: $("#source").value,
      translator: $("#translator").value,
      enginePath: $("#engine-path").value,
    }),
  );
}
let readerFit = "width";
function openReader() {
  let c = chapter(),
    f = c.files[readerIndex],
    p = c.pages[f],
    translated = p?.output || f;
  $("#modal").classList.remove("hidden");
  $("#modal").innerHTML =
    `<div class="modal-top"><span>${esc(c.name)} · ${readerIndex + 1} / ${c.files.length}${p?.output ? "" : " · tradução indisponível"}</span><div class="reader-controls"><button id="prev">← Anterior</button><button id="original">Original</button><button id="translated">Tradução</button><button id="compare">Lado a lado</button><button id="fit">${readerFit === "width" ? "Ajustar à tela" : "Ajustar à largura"}</button><button id="review">Revisar página</button><button id="direction">${book().direction === "rtl" ? "Mangá ←" : "HQ →"}</button><button id="next">Próxima →</button><button id="close">Fechar ✕</button></div></div><div class="reader ${readerFit === "width" ? "fit-width" : "fit-screen"} ${readerMode === "compare" ? "compare" : ""}">${readerMode === "compare" ? `<img src="${fileUrl(f)}"><img src="${fileUrl(translated)}">` : `<img src="${fileUrl(readerMode === "original" ? f : translated)}">`}</div>`;
  $("#close").onclick = () => $("#modal").classList.add("hidden");
  $("#prev").onclick = () => {
    readerIndex = Math.max(0, readerIndex - 1);
    openReader();
  };
  $("#next").onclick = () => {
    readerIndex = Math.min(c.files.length - 1, readerIndex + 1);
    openReader();
  };
  $("#fit").onclick = () => {
    readerFit = readerFit === "width" ? "screen" : "width";
    openReader();
  };
  $("#review").onclick = async () => {
    const info = await api.reviewLoad(bookId, chapterId, f);
    if (!info) {
      alert(
        "Esta página ainda não possui dados de revisão. Traduza-a novamente para criá-los.",
      );
      return;
    }
    window.startReview({
      info,
      bookId,
      chapterId,
      source: f,
      onClose: () => openReader(),
    });
  };
  $("#direction").onclick = async () => {
    await api.direction(bookId, book().direction === "rtl" ? "ltr" : "rtl");
    openReader();
  };
  for (let mode of ["original", "translated", "compare"])
    $("#" + mode).onclick = () => {
      readerMode = mode;
      openReader();
    };
}
document.querySelectorAll("nav button").forEach(
  (e) =>
    (e.onclick = () => {
      view = e.dataset.view;
      bookId = null;
      chapterId = null;
      render();
    }),
);
api.onState((s) => {
  state = s;
  render();
});
api.get().then((s) => {
  state = s;
  render();
});
document.addEventListener("keydown", (e) => {
  if ($("#modal").classList.contains("hidden")) return;
  if (e.key === "Escape") $("#close")?.click();
  if (e.key === "ArrowRight")
    $(book()?.direction === "rtl" ? "#prev" : "#next")?.click();
  if (e.key === "ArrowLeft")
    $(book()?.direction === "rtl" ? "#next" : "#prev")?.click();
});

document
  .querySelector("#quick-language")
  .addEventListener("change", (e) => api.language(e.target.value));

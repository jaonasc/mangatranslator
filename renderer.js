let state,
  view = "library",
  bookId = null,
  chapterId = null,
  readerIndex = 0,
  readerMode = "translated",
  engineReady = null;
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
function renderProgress() {
  if (!state) return;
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
    const stageNames = {
      LoadImage: "Abrindo imagem",
      NormalizeImage: "Preparando imagem",
      ConvertToRGB: "Preparando imagem",
      ResizeImage: "Preparando imagem",
      DetectText: "Detectando texto",
      RecognizeText: "Reconhecendo texto (OCR)",
      TranslateText: "Traduzindo falas",
      EraseText: "Limpando imagem",
      RenderText: "Montando página",
      SavePage: "Salvando página",
    };
    const duration = (ms) => {
      const seconds = Math.floor(Math.max(0, ms) / 1000);
      return `${Math.floor(seconds / 60)}min ${String(seconds % 60).padStart(2, "0")}s`;
    };
    const elapsed =
      (progress.elapsed || 0) +
      (working && progress.pageStarted ? Date.now() - progress.pageStarted : 0);
    const durations = progress.durations || [];
    const remaining = pages.length - done;
    const estimate =
      working && durations.length >= 2 && remaining > 0
        ? ` · Restante estimado: ${duration((durations.reduce((a, b) => a + b, 0) / durations.length) * remaining)}`
        : "";
    const details = `${working ? (stageNames[progress.step] || "Preparando") + " · " : ""}Decorrido: ${duration(elapsed)}${estimate}`;
    panel.innerHTML = `<div class="progress-label"><strong>${label}</strong><span>${done} de ${pages.length} páginas processadas · ${percent}%${errors ? ` · ${errors} com erro` : ""}</span></div><progress max="${pages.length}" value="${done}" aria-label="Páginas processadas"></progress><small>${details}</small>`;
  }
}
setInterval(renderProgress, 1000);
function render() {
  if (!state) return;
  const count = state.books
    .flatMap((b) => b.chapters)
    .flatMap((c) => Object.values(c.pages))
    .filter((p) => ["fila", "traduzindo"].includes(p.status)).length;
  $("#queue-count").textContent = count || "";
  renderProgress();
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
    if (engineReady === false)
      html +=
        '<div class="setup-notice"><div><strong>Prepare os modelos para começar</strong><p>O motor está instalado, mas faltam arquivos de tradução. O download exige conexão e espaço em disco.</p></div><button class="button small" id="open-model-settings">Abrir ajustes</button></div>';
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
              `<div class="page"><button class="page-preview" data-page="${i}"><img src="${fileUrl(c.pages[f]?.output || f)}"><b>${esc(f.split(/[\\/]/).pop())}</b><small>${esc(c.pages[f]?.status || "Original")}</small>${c.pages[f]?.status==='revisar'?`<small class="review-error">${esc(c.pages[f].message || 'Conferir tradução')}</small>`:''}</button><div class="reorder"><button data-move="${i}" data-direction="-1" aria-label="Mover página para trás">←</button><button data-move="${i}" data-direction="1" aria-label="Mover página para frente">→</button></div></div>`,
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
    html += `<div class="settings-card"><h3>Tradução local</h3><p class="muted">Escolha o idioma das páginas originais. A tradução será para português.</p><label class="field">Idioma original<select id="source"><option value="ja">Japonês</option><option value="en">Inglês</option><option value="ko">Coreano</option><option value="zh">Chinês</option></select></label><label class="field">Modelo de tradução<select id="translator"><option value="gemma">TranslateGemma · precisão</option><option value="qwen">Qwen · contexto</option><option value="nllb">NLLB · padrão</option></select></label><label class="field">Pasta do motor<div class="actions"><input id="engine-path" value="${esc(state.enginePath)}" style="flex:1"><button class="button secondary small" id="choose-engine">Procurar</button></div></label><button class="button" id="save-settings">Salvar ajustes</button><hr><h3>Modelos do motor</h3><p class="muted" id="engine-status">Verificando componentes...</p><p class="muted">A preparação baixa vários gigabytes. Arquivos concluídos são aproveitados se você retomar.</p><button class="button secondary" id="prepare-models">Baixar e preparar modelos</button><p class="muted" id="setup-progress"></p></div>`;
  }
  if (state.recovery?.pending || state.recovery?.failed)
    html =
      `<div class="setup-notice"><div><strong>Há trabalho para retomar</strong><p>${state.recovery.pending} páginas pendentes · ${state.recovery.failed} com falha. As páginas concluídas foram preservadas.</p></div><button class="button small" id="recover-resume">Retomar pendentes</button>${state.recovery.failed ? '<button class="button secondary small" id="recover-failed">Recolocar falhas na fila</button>' : ""}</div>` +
      html;
  if (view === "settings") {
    const diagnostic = state.diagnostics;
    html += `<div class="settings-card"><h3>Contexto entre páginas</h3><label class="field"><span><input type="checkbox" id="cross-page-context" ${state.crossPageContext !== false ? 'checked' : ''}> Usar falas das duas páginas anteriores</span></label><p>TranslateGemma e Qwen podem usar falas anteriores do mesmo capítulo e idioma como referência para pronomes, gênero e tom. NLLB não usa essa referência. Páginas com alertas e traduções antigas sem ordem/idioma registrados são ignoradas. O contexto pode influenciar uma tradução incorretamente; desligue a opção para comparar.</p><button class="button secondary" id="save-context">Salvar opção de contexto</button><p id="context-status">Referência enviada na última página: ${diagnostic?.contextPairs || 0} falas anteriores. Correções humanas exatas continuam tendo prioridade.</p></div>`;
    const samples = state.performanceHistory || [];
    const totals = {};
    for (const sample of samples) for (const t of sample.timings || []) totals[t.step] = (totals[t.step] || 0) + t.seconds;
    const slowest = Object.entries(totals).sort((a,b)=>b[1]-a[1]);
    html += `<div class="settings-card"><h3>Memória de correções</h3><p>Correções humanas são reutilizadas para o mesmo texto e idioma dentro da obra. Não retreina o modelo. Você pode editar ou apagar cada correção.</p><label class="field">Obra<select id="memory-book"><option value="">Escolha uma obra</option>${state.books.map(b=>`<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></label><div id="memory-entries"></div></div>`;
    html += `<div class="settings-card"><h3>Histórico de desempenho</h3><p>Últimas ${samples.length} páginas (até 50). Tempo acumulado por etapa:</p>${slowest.map(([step,seconds])=>`<p>${esc(step)}: ${seconds.toFixed(2)}s</p>`).join('') || '<p>Traduza páginas para medir o desempenho real.</p>'}<p id="gpu-status">Consultando GPU...</p><p>Backend da última página: ${esc(diagnostic?.providers?.join(', ') || 'ainda não medido')}. A tradução llama.cpp usa CPU. GPU requer um backend compatível e validação antes da ativação.</p></div>`;
    html += `<div class="settings-card"><h3>Desempenho e diagnóstico</h3><label class="field">Processamento ONNX na CPU<select id="cpu-threads"><option value="0">Automático (padrão)</option><option value="2">2 threads</option><option value="4">4 threads</option><option value="6">6 threads</option></select></label><p class="muted">Aplicado ao próximo lote. Mantém os modelos e a resolução. O teste compara a limpeza em uma imagem sintética, não a tradução completa.</p><button class="button secondary" id="benchmark">Comparar configurações</button><p id="benchmark-status" class="muted"></p>${state.benchmark?.rows ? `<table><tr><th>Threads</th><th>Tempo médio</th><th>Pixels iguais ao padrão</th></tr>${state.benchmark.rows.map((r) => `<tr><td>${r.threads || "Auto"}</td><td>${r.seconds.toFixed(2)}s</td><td>${r.equivalent ? "Sim" : "Não"}</td></tr>`).join("")}</table><p>Mais rápida entre as equivalentes no teste: ${state.benchmark.recommended || "Automático"}. Valide também com suas páginas antes de adotar.</p>` : ""}<h3>Última página: ${esc(diagnostic?.file || "nenhuma")}</h3>${diagnostic?.timings?.map((t) => `<p>${esc({ LoadImage: "Abrir imagem", NormalizeImage: "Normalizar", ConvertToRGB: "Converter cores", ResizeImage: "Ajustar tamanho", DetectText: "Detecção", RecognizeText: "OCR", TranslateText: "Tradução", EraseText: "Limpeza", RenderText: "Montagem", SavePage: "Salvar" }[t.step] || t.step)}: ${t.seconds.toFixed(2)}s</p>`).join("") || '<p class="muted">Os tempos aparecerão após uma tradução.</p>'}<details><summary>Arquivos do motor</summary><div id="model-files"></div></details></div>`;
  }
  $("#content").innerHTML = html;
  bind();
}
function bind() {
  if ($('#memory-book')) $('#memory-book').onchange = async () => {
    const bid=$('#memory-book').value, container=$('#memory-entries');
    const entries=await api.memoryList(bid);
    if (!container.isConnected || $('#memory-book').value!==bid) return;
    container.innerHTML=entries.length ? entries.map(e=>`<div class="memory-entry"><p>${esc(e.language)} · ${esc(e.original)}</p><textarea data-memory-text="${esc(e.id)}" rows="2">${esc(e.text)}</textarea><button class="button secondary small" data-memory-save="${esc(e.id)}">Salvar correção</button><button class="button secondary small" data-memory-delete="${esc(e.id)}">Apagar</button></div>`).join('') : '<p>Nenhuma correção lembrada nesta obra.</p>';
    container.querySelectorAll('[data-memory-save]').forEach(button=>button.onclick=async()=>{
      try { await api.memoryEdit(bid,button.dataset.memorySave,container.querySelector(`[data-memory-text="${button.dataset.memorySave}"]`).value); button.textContent='Salva'; }catch(e){alert(e.message);}
    });
    container.querySelectorAll('[data-memory-delete]').forEach(button=>button.onclick=async()=>{
      await api.memoryRemove(bid,button.dataset.memoryDelete);$('#memory-book').onchange();
    });
  };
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
  on('#save-context', () => api.settings({source:state.source,translator:state.translator || 'gemma',enginePath:state.enginePath,threads:state.threads || 0,crossPageContext:$('#cross-page-context').checked}));
  on("#open-model-settings", () => {
    view = "settings";
    render();
  });
  on("#recover-resume", () => api.resume());
  on("#recover-failed", () => api.retryFailed());
  if ($("#cpu-threads")) $("#cpu-threads").value = String(state.threads || 0);
  on("#benchmark", async () => {
    $("#benchmark").disabled = true;
    $("#benchmark-status").textContent =
      "Comparando quatro configurações. O teste pode levar alguns minutos...";
    const result = await api.benchmark();
    if (result.error && $("#benchmark-status"))
      $("#benchmark-status").textContent = result.error;
    if ($("#benchmark")) $("#benchmark").disabled = false;
  });
  if ($("#model-files"))
    api.engineStatus().then((r) => {
      if ($("#model-files"))
        $("#model-files").innerHTML = r.files
          .map(
            (f) =>
              `<p>${f.present ? "✓" : "Ausente ou vazio:"} ${esc(f.file)}</p>`,
          )
          .join("");
    });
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
        readerIndex = lastReadIndex();
        readerMode = "translated";
        render();
        openReader();
      }),
  );
  on("#read-chapter", () => {
    readerIndex = lastReadIndex();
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
  if ($("#engine-status"))
    api.engineStatus().then((result) => {
      if ($('#gpu-status')) $('#gpu-status').textContent='GPU detectada: '+result.gpuNames;
      if ($('#setup-progress')) $('#setup-progress').textContent=result.setupStatus;
      if ($("#engine-status"))
        $("#engine-status").textContent = (result.ready
          ? `Componentes principais encontrados. TranslateGemma: ${result.gemma ? "instalado" : "ausente"} · Qwen: ${result.qwen ? "instalado" : "ausente"}.`
          : `Faltam ${result.files.filter(f=>!f.present).length} componentes para o idioma/modelo selecionado. Consulte Arquivos do motor.`) + ` Espaço livre: ${result.freeBytes===null?'indisponível':(result.freeBytes/1073741824).toFixed(1)+' GiB'}. Download estimado dos pesos ausentes: ${(result.estimatedMissingBytes/1073741824).toFixed(2)} GiB (não inclui runtime, arquivos temporários e todos os idiomas). Downloads parciais: ${result.partialDownloads}.`;
    });
  on("#prepare-models", async () => {
    const button = $("#prepare-models");
    button.disabled = true;
    $("#setup-progress").textContent = "Preparando downloads...";
    const result = await api.prepareModels();
    if ($("#setup-progress")) $("#setup-progress").textContent = result.message;
    if ($("#prepare-models")) $("#prepare-models").disabled = false;
    if ($("#engine-status")) {
      const status = await api.engineStatus();
      engineReady = status.ready;
      if ($("#engine-status"))
        $("#engine-status").textContent = status.ready
          ? "Componentes principais encontrados."
          : "Ainda faltam componentes.";
    }
  });
  if ($("#source")) $("#source").value = state.source;
  if ($("#translator")) $("#translator").value = state.translator || "gemma";
  on("#choose-engine", async () => {
    let p = await api.engine();
    if (p) $("#engine-path").value = p;
  });
  on("#save-settings", async () => {
    await api.settings({
      source: $("#source").value,
      crossPageContext: $('#cross-page-context').checked,
      translator: $("#translator").value,
      enginePath: $("#engine-path").value,
      threads: Number($("#cpu-threads").value),
    });
    engineReady = (await api.engineStatus()).ready;
  });
}
let readerFit = localStorage.getItem("readerFit") || "width";
let readerContinuous = localStorage.getItem("readerContinuous") === "true";
let readerZoom = Number(localStorage.getItem("readerZoom")) || 100;
let readerBackground = localStorage.getItem("readerBackground") || "#171a27";
function lastReadIndex() {
  const c = chapter();
  return Math.max(0, c.files.indexOf(localStorage.getItem("lastRead:" + c.id)));
}
function rememberPage(c) {
  localStorage.setItem("lastRead:" + c.id, c.files[readerIndex]);
  const label = $("#reader-position");
  if (label)
    label.textContent = `${c.name} · ${readerIndex + 1} / ${c.files.length}${c.pages[c.files[readerIndex]]?.output ? "" : " · tradução indisponível"}`;
}
function openReader() {
  const c = chapter();
  readerIndex = Math.max(0, Math.min(readerIndex, c.files.length - 1));
  rememberPage(c);
  const image = (f, i) => {
    const translated = c.pages[f]?.output || f;
    return `<div class="reader-page" data-reader-index="${i}">${readerMode === "compare" ? `<img src="${fileUrl(f)}"><img src="${fileUrl(translated)}">` : `<img src="${fileUrl(readerMode === "original" ? f : translated)}">`}</div>`;
  };
  $("#modal").classList.remove("hidden");
  $("#modal").innerHTML =
    `<div class="modal-top"><span id="reader-position"></span><div class="reader-controls"><button id="prev">← Anterior</button><button id="original">Original</button><button id="translated">Tradução</button><button id="compare">Lado a lado</button><button id="fit">${readerFit === "width" ? "Ajustar à tela" : "Ajustar à largura"}</button><button id="continuous">${readerContinuous ? "Página única" : "Leitura contínua"}</button><button id="zoom-out" aria-label="Reduzir zoom">−</button><span id="zoom-label">${readerZoom}%</span><button id="zoom-in" aria-label="Aumentar zoom">＋</button><label class="reader-color">Fundo <input type="color" id="reader-bg" value="${readerBackground}" aria-label="Cor do fundo"></label><button id="fullscreen">Tela cheia</button><button id="review">Revisar página</button><button id="direction">${book().direction === "rtl" ? "Mangá ←" : "HQ →"}</button><button id="next">Próxima →</button><button id="close">Fechar ✕</button></div></div><div class="reader ${readerFit === "width" ? "fit-width" : "fit-screen"} ${readerMode === "compare" ? "compare" : ""} ${readerContinuous ? "continuous" : ""}" style="background:${readerBackground};--reader-zoom:${readerZoom}%">${readerContinuous ? c.files.map(image).join("") : image(c.files[readerIndex], readerIndex)}</div>`;
  rememberPage(c);
  const scroll = $(".reader");
  if (readerContinuous) {
    requestAnimationFrame(() =>
      scroll
        .querySelector(`[data-reader-index="${readerIndex}"]`)
        ?.scrollIntoView({ block: "start" }),
    );
    scroll.onscroll = () => {
      const elements = [...scroll.querySelectorAll(".reader-page")];
      const center =
        scroll.getBoundingClientRect().top +
        Math.min(scroll.clientHeight / 3, 200);
      let current = elements[0];
      for (const element of elements)
        if (element.getBoundingClientRect().top <= center) current = element;
      const index = Number(current.dataset.readerIndex);
      if (index !== readerIndex) {
        readerIndex = index;
        rememberPage(c);
      }
    };
  }
  $("#close").onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    $("#modal").classList.add("hidden");
  };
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
    localStorage.setItem("readerFit", readerFit);
    openReader();
  };
  $("#continuous").onclick = () => {
    readerContinuous = !readerContinuous;
    localStorage.setItem("readerContinuous", readerContinuous);
    openReader();
  };
  for (const [id, change] of [
    ["zoom-out", -10],
    ["zoom-in", 10],
  ])
    $("#" + id).onclick = () => {
      readerZoom = Math.max(50, Math.min(250, readerZoom + change));
      localStorage.setItem("readerZoom", readerZoom);
      scroll.style.setProperty("--reader-zoom", readerZoom + "%");
      $("#zoom-label").textContent = readerZoom + "%";
    };
  $("#reader-bg").oninput = (e) => {
    readerBackground = e.target.value;
    localStorage.setItem("readerBackground", readerBackground);
    scroll.style.background = readerBackground;
  };
  $("#fullscreen").onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  };
  $("#review").onclick = async () => {
    const f = c.files[readerIndex];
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
const themeToggle = $("#theme-toggle");
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
  themeToggle.textContent =
    theme === "dark" ? "☼   Tema claro" : "◐   Tema escuro";
}
applyTheme(localStorage.getItem("theme") || "light");
themeToggle.onclick = () =>
  applyTheme(
    document.documentElement.dataset.theme === "dark" ? "light" : "dark",
  );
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
api.get().then(async (s) => {
  state = s;
  render();
  try {
    engineReady = (await api.engineStatus()).ready;
    render();
  } catch {
    /* Settings remains available. */
  }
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

api.onSetupProgress((text) => {
  if ($("#setup-progress")) $("#setup-progress").textContent = text;
});
api.onHardware((text) => {
  if ($('#gpu-status')) $('#gpu-status').textContent='GPU detectada: '+text;
});

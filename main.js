const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { CorrectionStore } = require('./correction-store');
const { buildChapterContext } = require('./chapter-context');
const corrections = () => new CorrectionStore(path.join(app.getPath('userData'), 'corrections.json'));
let setupStatus = 'Nenhum download em andamento.';
let gpuNames = 'Consultando GPU...';
let window,
  state,
  running = false,
  paused = false,
  benchmarking = false,
  diagnosticTask,
  child;
const natural = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
});
const images = /\.(png|jpe?g|webp|avif)$/i;
function save() {
  const libraryFile = path.join(app.getPath("userData"), "library.json");
  const temporaryFile = libraryFile + ".tmp";
  fs.writeFileSync(temporaryFile, JSON.stringify(state, null, 2));
  fs.renameSync(temporaryFile, libraryFile);
}
function send() {
  save();
  if (window && !window.isDestroyed()) window.webContents.send("state", state);
}
function scan(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((x) => x.isFile() && images.test(x.name))
    .map((x) => path.join(dir, x.name))
    .sort(natural.compare);
}
function chapters(dir) {
  const result = [];
  function walk(folder) {
    let files = scan(folder);
    if (files.length)
      result.push({
        id: require("crypto").randomUUID(),
        name: path.relative(dir, folder) || "Páginas",
        files,
        pages: {},
      });
    for (const entry of fs
      .readdirSync(folder, { withFileTypes: true })
      .filter((x) => x.isDirectory())
      .sort((a, b) => natural.compare(a.name, b.name)))
      walk(path.join(folder, entry.name));
  }
  walk(dir);
  return result;
}
function outputDir(book, chapter) {
  return path.join(app.getPath("userData"), "traduzidas", book.id, chapter.id);
}
let workerEngine,
  workerPending,
  workerErrors = "",
  workerBuffer = "";
function stopWorker() {
  const current = child;
  child = null;
  workerEngine = null;
  if (current && !current.killed) current.stdin.end();
}
function runWorkerPage(python, engine, job) {
  if (child && workerEngine !== engine) stopWorker();
  if (!child) {
    workerErrors = "";
    workerBuffer = "";
    const process = spawn(
      python,
      ["-m", "manga_translation.worker", path.join(engine, "quadro.yaml")],
      {
        cwd: engine,
        windowsHide: true,
        env: {
          ...global.process.env,
          PYTHONIOENCODING: "utf-8",
          QUADRO_ORT_THREADS: String(state.threads || 0),
        },
      },
    );
    child = process;
    workerEngine = engine;
    process.stdout.setEncoding("utf8");
    process.stdout.on("data", (chunk) => {
      if (child !== process) return;
      workerBuffer += chunk;
      let end;
      while ((end = workerBuffer.indexOf("\n")) !== -1) {
        const line = workerBuffer.slice(0, end);
        workerBuffer = workerBuffer.slice(end + 1);
        try {
          const value = JSON.parse(line);
          if (value.type === "progress") {
            if (state.progress) {
              state.progress.step = value.step;
              send();
            }
            continue;
          }
          if (workerPending) {
            const done = workerPending;
            workerPending = null;
            done(value);
          }
        } catch {
          workerErrors = (workerErrors + line).slice(-4000);
        }
      }
    });
    process.stderr.on("data", (chunk) => {
      if (child !== process) return;
      workerErrors = (workerErrors + chunk.toString()).slice(-4000);
    });
    const failed = (error) => {
      if (child !== process) return;
      if (child === process) {
        child = null;
        workerEngine = null;
      }
      if (workerPending) {
        const done = workerPending;
        workerPending = null;
        done({
          ok: false,
          log:
            workerErrors || String(error || "Motor encerrado inesperadamente."),
        });
      }
    };
    process.on("error", failed);
    process.on("close", failed);
    process.stdin.on("error", failed);
  }
  return new Promise((resolve) => {
    workerPending = resolve;
    child.stdin.write(JSON.stringify(job) + "\n", "utf8");
  });
}
async function processQueue() {
  if (running || paused || benchmarking) return;
  running = true;
  try {
    while (!paused) {
      let job;
      for (const b of state.books)
        for (const c of b.chapters)
          for (const f of c.files)
            if (!job && c.pages[f]?.status === "fila") job = { b, c, f };
      if (!job) break;
      const { b, c, f } = job,
        out = path.join(
          outputDir(b, c),
          require("crypto")
            .createHash("sha256")
            .update(f)
            .digest("hex")
            .slice(0, 16),
          require("crypto").randomUUID(),
        );
      fs.mkdirSync(out, { recursive: true });
      const sourceLanguage = c.pages[f].source || state.source;
      const previousOutput = c.pages[f].output;
      const translator = c.pages[f].translator || state.translator || "gemma";
      const contextEnabled = c.pages[f].crossPageContext ?? (state.crossPageContext !== false);
      const pageStarted = Date.now();
      if (state.progress) {
        state.progress.pageStarted = pageStarted;
        state.progress.step = "Preparando";
      }
      c.pages[f] = {
        status: "traduzindo",
        source: sourceLanguage,
        translator,
        output: previousOutput,
        crossPageContext: contextEnabled,
      };
      send();
      const engine = state.enginePath,
        python = path.join(engine, ".venv", "Scripts", "python.exe");
      const ocr =
        sourceLanguage === "ja"
          ? [
              "models/manga-ocr/encoder_model.onnx",
              "models/manga-ocr/decoder_model_merged.onnx",
              "models/manga-ocr/vocab.txt",
            ]
          : [
              "models/paddleocr/" + sourceLanguage + "/model.onnx",
              "models/paddleocr/" + sourceLanguage + "/dict.txt",
            ];
      const required = [
        "models/comictextdetector.pt.onnx",
        "models/nllb-200-distilled-600M/encoder_model.onnx",
        "models/nllb-200-distilled-600M/decoder_model.onnx",
        "models/nllb-200-distilled-600M/tokenizer.json",
        "models/lama/lama_fp32.onnx",
        "fonts/NotoSans-Regular.ttf",
        ...ocr,
      ];
      if (
        !fs.existsSync(python) ||
        required.some((file) => !fs.existsSync(path.join(engine, file)))
      ) {
        c.pages[f] = {
          status: "erro",
          output: previousOutput,
          message:
            "Motor ou modelos não instalados. Configure o motor em Ajustes.",
        };
        paused = true;
        if (state.progress) state.progress.paused = true;
        send();
        break;
      }
      const response = await runWorkerPage(python, engine, {
        path: f,
        output: out,
        source: sourceLanguage,
        translator,
        direction: b.direction || (sourceLanguage === "ja" ? "rtl" : "ltr"),
        memory: corrections().forJob(b.id, sourceLanguage),
        prior_dialogue: buildChapterContext(c, f, sourceLanguage, contextEnabled && translator !== 'nllb'),
      });
      const message = response.log || "";
      const timings = [
        ...message.matchAll(
          /Step completed page=.* name=(\w+) duration=([\d.]+)s/g,
        ),
      ].map((m) => ({ step: m[1], seconds: Number(m[2]) }));
      state.diagnostics = { file: path.basename(f), timings, at: Date.now() };
      state.performanceHistory = [...(state.performanceHistory || []), state.diagnostics].slice(-50);
      state.diagnostics.providers = response.providers || [];
      state.diagnostics.contextPairs = response.context_pairs || 0;
      const code = response.ok ? 0 : -1;
      let result = path.join(out, path.basename(f));
      c.pages[f] =
        code === 0 && fs.existsSync(result)
          ? /Text translated page=.* text=\S/.test(message)
            ? {
                status: message.includes("QUADRO_OVERFLOW") || response.review?.length
                  ? "revisar"
                  : "concluída",
                output: result,
                message: response.review?.length
                  ? `Conferir ${response.review.length} fala(s): ${[...new Set(response.review.flatMap(r => r.reasons))].join('; ')}`
                  : message.includes("QUADRO_OVERFLOW")
                  ? "Texto não coube; revise a página"
                  : response.memory_hits
                    ? `${response.memory_hits} correção(ões) humana(s) reutilizada(s); demais falas processadas pelo motor`
                  : message.includes("Contextual model used successfully") ||
                      message.includes("TranslateGemma used successfully")
                    ? message.includes("using standard translator")
                      ? "Modelo selecionado e NLLB em alguns trechos"
                      : translator === "gemma"
                        ? "Traduzida com TranslateGemma"
                        : "Traduzida com contexto"
                    : translator === "nllb"
                      ? "Traduzida com NLLB"
                      : "Tradutor padrão: modelo selecionado indisponível ou sem resposta válida",
              }
            : {
                status: "revisar",
                output: result,
                message:
                  "Confira a página. Nenhum texto traduzido foi identificado.",
              }
          : {
              status: "erro",
              output: previousOutput,
              message:
                message.slice(-1200) || "A tradução não gerou um arquivo.",
            };
      Object.assign(c.pages[f], {source: sourceLanguage, translator, crossPageContext: contextEnabled, contextPairs: response.context_pairs || 0});
      if (response.context_pairs) c.pages[f].message += ` · Referência enviada: ${response.context_pairs} falas anteriores`;
      if (state.progress) {
        state.progress.durations = [
          ...(state.progress.durations || []),
          Date.now() - pageStarted,
        ];
        state.progress.elapsed =
          (state.progress.elapsed || 0) + Date.now() - pageStarted;
        state.progress.pageStarted = null;
        state.progress.step = null;
      }
      send();
    }
  } finally {
    if (state.progress && state.progress.pageStarted) {
      state.progress.elapsed =
        (state.progress.elapsed || 0) + Date.now() - state.progress.pageStarted;
      state.progress.pageStarted = null;
      state.progress.step = null;
    }
    stopWorker();
    running = false;
    send();
  }
}
app.whenReady().then(() => {
  const hardware = spawn('powershell.exe', ['-NoProfile','-Command','(Get-CimInstance Win32_VideoController).Name -join "; "'], {windowsHide:true});
  let hardwareText='';
  hardware.stdout.on('data', d => hardwareText += d.toString());
  const publishHardware = () => { if (window && !window.isDestroyed()) window.webContents.send('hardware-status', gpuNames); };
  hardware.on('error', () => {gpuNames='Não foi possível consultar a GPU';publishHardware();});
  hardware.on('close', () => {gpuNames=hardwareText.trim() || 'GPU não identificada';publishHardware();});
  const installedEngine = path.join(app.getPath("userData"), "motor");
  if (
    app.isPackaged &&
    fs.existsSync(path.join(process.resourcesPath, "motor-base"))
  ) {
    const base = path.join(process.resourcesPath, "motor-base");
    fs.mkdirSync(installedEngine, { recursive: true });
    const versionFile = path.join(installedEngine, ".quadro-version");
    const installedVersion = fs.existsSync(versionFile)
      ? fs.readFileSync(versionFile, "utf8")
      : "";
    if (installedVersion !== app.getVersion()) {
      for (const entry of [
        "src",
        ".venv",
        "llama",
        "main.py",
        "quadro.yaml",
        "baixar-modelos.cjs",
        "downloads.json",
        "llm-model",
        "gemma-model",
      ]) {
        const from = path.join(base, entry);
        if (fs.existsSync(from))
          fs.cpSync(from, path.join(installedEngine, entry), {
            recursive: true,
            force: true,
          });
      }
      fs.writeFileSync(versionFile, app.getVersion());
    }
  }
  const file = path.join(app.getPath("userData"), "library.json");
  try {
    state = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    state = {
      books: [],
      source: "ja",
      enginePath: app.isPackaged
        ? fs.existsSync(path.join(process.resourcesPath, "motor-base"))
          ? installedEngine
          : path.resolve(path.dirname(process.execPath), "..", "..", "motor")
        : path.join(__dirname, "motor"),
    };
  }
  require("./queue-state").recoverQueue(state);
  paused = true;
  save();
  window = new BrowserWindow({
    width: 1320,
    height: 850,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: "#f5f6f8",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.loadFile("index.html");
  ipcMain.handle("get", () => state);
  ipcMain.handle('memory-list', (_, bid) => corrections().list(bid));
  ipcMain.handle('memory-edit', (_, bid, id, text) => corrections().edit(bid, id, text));
  ipcMain.handle('memory-remove', (_, bid, id) => corrections().remove(bid, id));
  ipcMain.handle("import", async () => {
    const r = await dialog.showOpenDialog(window, {
      properties: ["openDirectory", "multiSelections"],
    });
    if (r.canceled) return;
    for (const dir of r.filePaths) {
      try {
        const cs = chapters(dir);
        if (cs.length)
          state.books.push({
            id: require("crypto").randomUUID(),
            name: path.basename(dir),
            chapters: cs,
          });
        else
          await dialog.showMessageBox(window, {
            type: "info",
            message:
              "Nenhuma imagem PNG, JPEG, WebP ou AVIF encontrada em " +
              path.basename(dir) +
              ".",
          });
      } catch (e) {
        await dialog.showMessageBox(window, {
          type: "error",
          message: e.message,
        });
      }
    }
    send();
  });
  ipcMain.handle("import-files", async () => {
    const r = await dialog.showOpenDialog(window, {
      properties: ["openFile", "multiSelections"],
      filters: [
        { name: "Imagens", extensions: ["png", "jpg", "jpeg", "webp", "avif"] },
      ],
    });
    if (r.canceled || !r.filePaths.length) return;
    const files = r.filePaths.sort(
      (a, b) =>
        natural.compare(path.basename(a), path.basename(b)) ||
        natural.compare(a, b),
    );
    state.books.push({
      id: require("crypto").randomUUID(),
      name: "Imagens importadas",
      chapters: [
        {
          id: require("crypto").randomUUID(),
          name: "Páginas",
          files,
          pages: {},
        },
      ],
    });
    send();
  });
  ipcMain.handle("direction", (_, id, direction) => {
    const b = state.books.find((x) => x.id === id);
    if (b) {
      b.direction = direction;
      send();
    }
  });
  ipcMain.handle("move-page", (_, bid, cid, index, direction) => {
    const c = state.books
      .find((b) => b.id === bid)
      ?.chapters.find((c) => c.id === cid);
    const next = index + direction;
    if (
      !c ||
      index < 0 ||
      index >= c.files.length ||
      next < 0 ||
      next >= c.files.length
    )
      return;
    [c.files[index], c.files[next]] = [c.files[next], c.files[index]];
    send();
  });
  ipcMain.handle("queue", (_, bookId, chapterId) => {
    const pending = state.books.some((b) =>
      b.chapters.some((c) =>
        Object.values(c.pages).some((p) =>
          ["fila", "traduzindo"].includes(p.status),
        ),
      ),
    );
    state.recovery = null;
    if (!pending || !state.progress) state.progress = { pages: [] };
    state.progress.paused = false;
    for (const b of state.books)
      if (b.id === bookId)
        for (const c of b.chapters)
          if (!chapterId || c.id === chapterId)
            for (const f of c.files)
              if (c.pages[f]?.status !== "traduzindo") {
                if (
                  !state.progress.pages.some(
                    (p) =>
                      p.bookId === b.id && p.chapterId === c.id && p.file === f,
                  )
                )
                  state.progress.pages.push({
                    bookId: b.id,
                    chapterId: c.id,
                    file: f,
                  });
                c.pages[f] = {
                  status: "fila",
                  source: state.source,
                  translator: state.translator || "gemma",
                  crossPageContext: state.crossPageContext !== false,
                  output: c.pages[f]?.output,
                };
              }
    paused = false;
    send();
    processQueue();
  });
  ipcMain.handle("pause", () => {
    paused = true;
    if (state.progress) state.progress.paused = true;
    send();
  });
  ipcMain.handle("resume", () => {
    paused = false;
    state.recovery = null;
    if (state.progress) state.progress.paused = false;
    send();
    processQueue();
  });
  ipcMain.handle("language", (_, source) => {
    if (["ja", "en", "ko", "zh"].includes(source)) {
      state.source = source;
      send();
    }
  });
  ipcMain.handle("settings", (_, values) => {
    state.source = values.source;
    if (typeof values.crossPageContext === 'boolean') state.crossPageContext = values.crossPageContext;
    if (["gemma", "qwen", "nllb"].includes(values.translator))
      state.translator = values.translator;
    state.enginePath = values.enginePath;
    if ([0, 2, 4, 6].includes(Number(values.threads)))
      state.threads = Number(values.threads);
    send();
  });
  ipcMain.handle("retry-failed", () => {
    for (const b of state.books)
      for (const c of b.chapters)
        for (const p of Object.values(c.pages))
          if (p.status === "erro") p.status = "fila";
    require("./queue-state").recoverQueue(state);
    send();
  });
  ipcMain.handle("benchmark", async () => {
    if (running || benchmarking)
      return {
        error:
          "Pause a fila e aguarde a página atual terminar antes de testar.",
      };
    benchmarking = true;
    try {
      return await new Promise((resolve) => {
        const task = spawn(
          path.join(state.enginePath, ".venv/Scripts/python.exe"),
          ["-m", "manga_translation.benchmark"],
          {
            cwd: state.enginePath,
            windowsHide: true,
            env: { ...process.env, PYTHONIOENCODING: "utf-8" },
          },
        );
        diagnosticTask = task;
        let output = "",
          errors = "";
        task.stdout.on("data", (d) => (output += d));
        task.stderr.on("data", (d) => (errors = (errors + d).slice(-1000)));
        task.on("error", (e) => resolve({ error: e.message }));
        task.on("close", (code) => {
          try {
            const result = JSON.parse(output);
            state.benchmark = result;
            send();
            resolve(result);
          } catch {
            resolve({
              error:
                errors ||
                "Não foi possível concluir o teste. Verifique o modelo de limpeza.",
            });
          }
        });
      });
    } finally {
      diagnosticTask = null;
      benchmarking = false;
      if (!paused) processQueue();
    }
  });
  ipcMain.handle("engine-status", () => {
    const engine = state.enginePath;
    const files = [
      ".venv/Scripts/python.exe",
      "models/comictextdetector.pt.onnx",
      "models/lama/lama_fp32.onnx",
      "models/nllb-200-distilled-600M/encoder_model.onnx",
      "models/nllb-200-distilled-600M/decoder_model.onnx",
      "models/nllb-200-distilled-600M/tokenizer.json",
      "fonts/NotoSans-Regular.ttf",
      ...(state.source === "ja"
        ? [
            "models/manga-ocr/encoder_model.onnx",
            "models/manga-ocr/decoder_model_merged.onnx",
            "models/manga-ocr/vocab.txt",
          ]
        : [
            `models/paddleocr/${state.source}/model.onnx`,
            `models/paddleocr/${state.source}/dict.txt`,
          ]),
    ];
    return {
      ready: files.every(
        (f) =>
          fs.existsSync(path.join(engine, f)) &&
          fs.statSync(path.join(engine, f)).size > 0,
      ),
      files: files.map((file) => ({
        file,
        present:
          fs.existsSync(path.join(engine, file)) &&
          fs.statSync(path.join(engine, file)).size > 0,
      })),
      gemma: fs.existsSync(
        path.join(engine, "gemma-model/translategemma-4b_Q4_K_M.gguf"),
      ),
      qwen: fs.existsSync(
        path.join(engine, "llm-model/qwen2.5-3b-instruct-q4_k_m.gguf"),
      ),
      engine,
      ...require('./engine-diagnostics').inspectEngine(engine, state.source, state.translator || 'gemma'),
      setupStatus,
      gpuNames,
    };
  });
  let preparingEngine = false;
  ipcMain.handle("prepare-models", async () => {
    if (preparingEngine)
      return { ok: false, message: "O download já está em andamento." };
    const engine = state.enginePath;
    const scripts = [
      ["baixar-modelos.cjs", engine],
      ["baixar.cjs", path.join(engine, "gemma-model")],
      ["baixar.cjs", path.join(engine, "llm-model")],
    ];
    if (scripts.some(([file, cwd]) => !fs.existsSync(path.join(cwd, file))))
      return {
        ok: false,
        message:
          "Arquivos de preparação ausentes. Verifique a pasta do motor em Ajustes.",
      };
    preparingEngine = true;
    try {
      for (const [file, cwd] of scripts) {
        const code = await new Promise((resolve) => {
          const task = spawn(process.execPath, [path.join(cwd, file)], {
            cwd,
            windowsHide: true,
            env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
          });
          const update = (data) => {
            setupStatus = data.toString('utf8').trim().slice(-350);
            window.webContents.send(
              "setup-progress",
              data.toString("utf8").trim().slice(-350),
            );
          };
          task.stdout.on("data", update);
          task.stderr.on("data", update);
          task.on("error", (e) => {
            update(e.message);
            resolve(-1);
          });
          task.on("close", resolve);
        });
        if (code !== 0) {
          setupStatus = 'Download interrompido. Tente novamente para retomar.';
          return {
            ok: false,
            message:
              "Falha no download. Verifique a conexão e tente novamente para retomar.",
          };
        }
      }
      setupStatus = 'Downloads concluídos.';
      return {
        ok: true,
        message: "Modelos preparados. A tradução já pode ser iniciada.",
      };
    } finally {
      preparingEngine = false;
    }
  });
  ipcMain.handle("engine", async () => {
    const r = await dialog.showOpenDialog(window, {
      properties: ["openDirectory"],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle("review-load", (_, bid, cid, source) => {
    const c = state.books
      .find((b) => b.id === bid)
      ?.chapters.find((c) => c.id === cid);
    const page = c?.files.includes(source) && c.pages[source];
    if (!page?.output || page.status === "traduzindo") return null;
    const base = page.output;
    if (
      ![
        base + ".review.json",
        base + ".clean.png",
        base + ".original.png",
      ].every((f) => fs.existsSync(f))
    )
      return null;
    return {
      output: base,
      memoryAvailable: ['en','ja','ko','zh'].includes(page.source || JSON.parse(fs.readFileSync(base + '.review.json', 'utf8')).source_language),
      metadata: JSON.parse(fs.readFileSync(base + ".review.json", "utf8")),
      clean: base + ".clean.png",
      baseline: fs.existsSync(base + ".baseline.png")
        ? base + ".baseline.png"
        : base + ".clean.png",
      original: base + ".original.png",
    };
  });
  ipcMain.handle("review-save", (_, bid, cid, source, expected, data) => {
    const b = state.books.find((b) => b.id === bid);
    const c = b?.chapters.find((c) => c.id === cid);
    const page = c?.files.includes(source) && c.pages[source];
    if (
      !page ||
      page.output !== expected ||
      page.status === "traduzindo" ||
      page.status === "fila"
    )
      throw new Error(
        "A página mudou ou está na fila. Abra a revisão novamente.",
      );
    if (!data || !Array.isArray(data.regions) || data.regions.length > 1000)
      throw new Error("Dados de revisão inválidos.");
    function png(value) {
      if (
        typeof value !== "string" ||
        !value.startsWith("data:image/png;base64,") ||
        value.length > 100000000
      )
        throw new Error("Imagem inválida.");
      const bytes = Buffer.from(value.slice(22), "base64");
      if (
        !bytes
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      )
        throw new Error("Imagem inválida.");
      return bytes;
    }
    const finalImage = png(data.image),
      cleanImage = png(data.clean);
    const previous = JSON.parse(fs.readFileSync(expected + '.review.json', 'utf8'));
    const outDir = path.join(outputDir(b, c), require("crypto").randomUUID());
    fs.mkdirSync(outDir, { recursive: true });
    const target = path.join(outDir, path.parse(source).name + ".png");
    fs.writeFileSync(target, finalImage);
    fs.writeFileSync(target + ".clean.png", cleanImage);
    fs.copyFileSync(expected + ".original.png", target + ".original.png");
    fs.copyFileSync(
      fs.existsSync(expected + ".baseline.png")
        ? expected + ".baseline.png"
        : expected + ".clean.png",
      target + ".baseline.png",
    );
    fs.writeFileSync(
      target + ".review.json",
      JSON.stringify({ version: 1, source_language: page.source || previous.source_language,
        reading_order: previous.reading_order || [], context_pairs: previous.context_pairs || 0, regions: data.regions }),
    );
    c.pages[source] = {
      source: page.source || previous.source_language,
      translator: page.translator,
      status: data.hasOverflow ? "revisar" : "revisada",
      output: target,
      message: data.hasOverflow
        ? "Há falas que ainda não cabem"
        : "Revisada manualmente",
    };
    if (data.remember !== false) {
      try { corrections().learn(bid, page.source || previous.source_language, previous.regions || [], data.regions); }
      catch (error) { c.pages[source].message += ' · Revisão salva, mas não foi possível guardar a correção na memória: ' + error.message; }
    }
    send();
    return target;
  });
  ipcMain.handle("export", async (_, id, cid) => {
    const b = state.books.find((x) => x.id === id),
      c = b?.chapters.find((x) => x.id === cid);
    if (!c) return;
    const r = await dialog.showOpenDialog(window, {
      properties: ["openDirectory", "createDirectory"],
    });
    if (r.canceled) return;
    const dir = path.join(
      r.filePaths[0],
      b.name,
      c.name.replace(/[<>:"/\\|?*]/g, "_"),
    );
    fs.mkdirSync(dir, { recursive: true });
    for (const f of c.files) {
      const p = c.pages[f];
      if (!p?.output || !fs.existsSync(p.output)) continue;
      const parsed = path.parse(f);
      const extension = path.extname(p.output);
      let target = path.join(dir, parsed.name + extension);
      if (fs.existsSync(target)) {
        target = path.join(
          dir,
          parsed.name +
            "-" +
            require("crypto")
              .createHash("sha256")
              .update(f)
              .digest("hex")
              .slice(0, 8) +
            extension,
        );
      }
      fs.copyFileSync(p.output, target);
    }
    shell.openPath(dir);
  });
  ipcMain.handle("remove", async (_, id) => {
    const r = await dialog.showMessageBox(window, {
      type: "question",
      buttons: ["Cancelar", "Remover"],
      defaultId: 0,
      cancelId: 0,
      message: "Remover esta obra da biblioteca?",
    });
    if (r.response === 1) {
      state.books = state.books.filter((b) => b.id !== id);
      send();
    }
  });
});
app.on("window-all-closed", () => {
  for (const task of [diagnosticTask, child]) {
    if (!task) continue;
    if (process.platform === "win32" && task.pid)
      spawn("taskkill", ["/PID", String(task.pid), "/T", "/F"], {
        windowsHide: true,
      });
    else task.kill();
  }
  app.quit();
});

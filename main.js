const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
let window,
  state,
  running = false,
  paused = false,
  child;
const natural = new Intl.Collator("pt-BR", {
  numeric: true,
  sensitivity: "base",
});
const images = /\.(png|jpe?g)$/i;
function save() {
  const libraryFile = path.join(app.getPath("userData"), "library.json");
  const temporaryFile = libraryFile + ".tmp";
  fs.writeFileSync(temporaryFile, JSON.stringify(state, null, 2));
  fs.renameSync(temporaryFile, libraryFile);
}
function send() {
  save();
  window.webContents.send("state", state);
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
async function processQueue() {
  if (running || paused) return;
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
      c.pages[f] = {
        status: "traduzindo",
        source: sourceLanguage,
        translator,
        output: previousOutput,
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
        send();
        break;
      }
      let message = "";
      const code = await new Promise((resolve) => {
        child = spawn(
          python,
          [
            path.join(engine, "main.py"),
            "translate",
            f,
            "--config",
            path.join(engine, "quadro.yaml"),
            "--source-language",
            sourceLanguage,
            "--language",
            "pt",
            "--output",
            out,
          ],
          {
            cwd: engine,
            windowsHide: true,
            env: {
              ...process.env,
              QUADRO_CONTEXTUAL: translator === "nllb" ? "0" : "1",
              QUADRO_TRANSLATOR: translator,
              QUADRO_READING_DIRECTION:
                b.direction || (sourceLanguage === "ja" ? "rtl" : "ltr"),
              PYTHONIOENCODING: "utf-8",
            },
          },
        );
        child.stdout.on("data", (x) => (message += x));
        child.stderr.on("data", (x) => (message += x));
        child.on("error", (e) => {
          message += e.message;
          resolve(-1);
        });
        child.on("close", resolve);
      });
      child = null;
      let result = path.join(out, path.basename(f));
      c.pages[f] =
        code === 0 && fs.existsSync(result)
          ? /Text translated page=.* text=\S/.test(message)
            ? {
                status: message.includes("QUADRO_OVERFLOW")
                  ? "revisar"
                  : "concluída",
                output: result,
                message: message.includes("QUADRO_OVERFLOW")
                  ? "Texto não coube; revise a página"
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
      send();
    }
  } finally {
    running = false;
    send();
  }
}
app.whenReady().then(() => {
  const file = path.join(app.getPath("userData"), "library.json");
  try {
    state = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    state = {
      books: [],
      source: "ja",
      enginePath: app.isPackaged
        ? path.resolve(path.dirname(process.execPath), "..", "..", "motor")
        : path.join(__dirname, "motor"),
    };
  }
  for (const b of state.books)
    for (const c of b.chapters)
      for (const p of Object.values(c.pages))
        if (p.status === "traduzindo") p.status = "fila";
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
              "Nenhuma imagem PNG ou JPEG encontrada em " +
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
      filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg"] }],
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
    for (const b of state.books)
      if (b.id === bookId)
        for (const c of b.chapters)
          if (!chapterId || c.id === chapterId)
            for (const f of c.files)
              if (c.pages[f]?.status !== "traduzindo")
                c.pages[f] = {
                  status: "fila",
                  source: state.source,
                  translator: state.translator || "gemma",
                  output: c.pages[f]?.output,
                };
    paused = false;
    send();
    processQueue();
  });
  ipcMain.handle("pause", () => {
    paused = true;
    send();
  });
  ipcMain.handle("resume", () => {
    paused = false;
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
    if (["gemma", "qwen", "nllb"].includes(values.translator))
      state.translator = values.translator;
    state.enginePath = values.enginePath;
    send();
  });
  ipcMain.handle("engine", async () => {
    const r = await dialog.showOpenDialog(window, {
      properties: ["openDirectory"],
    });
    return r.canceled ? null : r.filePaths[0];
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
      let target = path.join(dir, path.basename(f));
      if (fs.existsSync(target)) {
        const parsed = path.parse(f);
        target = path.join(
          dir,
          parsed.name +
            "-" +
            require("crypto")
              .createHash("sha256")
              .update(f)
              .digest("hex")
              .slice(0, 8) +
            parsed.ext,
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
  if (child) child.kill();
  app.quit();
});

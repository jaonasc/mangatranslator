(() => {
  const imageUrl = (p) =>
    "file:///" +
    p
      .replace(/\\/g, "/")
      .split("/")
      .map(encodeURIComponent)
      .join("/")
      .replace("%3A", ":");
  const loadImage = (src) =>
    new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error("Não foi possível abrir as imagens da revisão."));
      image.src = imageUrl(src);
    });

  window.startReview = async ({ info, bookId, chapterId, source, onClose }) => {
    let clean, original, baseline;
    try {
      [clean, original, baseline] = await Promise.all([
        loadImage(info.clean),
        loadImage(info.original),
        loadImage(info.baseline),
      ]);
    } catch (error) {
      alert(error.message);
      return;
    }
    if (
      clean.naturalWidth !== original.naturalWidth ||
      clean.naturalHeight !== original.naturalHeight ||
      baseline.naturalWidth !== clean.naturalWidth ||
      baseline.naturalHeight !== clean.naturalHeight
    ) {
      alert("As imagens da revisão têm dimensões diferentes.");
      return;
    }
    const regions = structuredClone(info.metadata.regions || []);
    const overlay = document.createElement("div");
    overlay.className = "review-overlay";
    overlay.innerHTML = `<div class="review-header"><div><strong>Revisar página</strong><small>Edite o texto ou corrija a arte antes de salvar.</small></div><div><button id="review-zoom-out" aria-label="Diminuir zoom">−</button><button id="review-zoom-reset">100%</button><button id="review-zoom-in" aria-label="Aumentar zoom">+</button><button id="review-cancel">Cancelar</button><button id="review-save" class="review-primary">Salvar revisão</button></div></div>
      <div class="review-body"><div class="review-stage"><canvas id="review-canvas"></canvas></div><aside class="review-panel">
      <h3>Falas</h3><label><input type="checkbox" id="remember-corrections" checked> Reutilizar minhas correções nesta obra</label><p class="review-hint">Somente falas alteradas serão lembradas, para o mesmo texto e idioma. Gerencie em Ajustes.</p><label>Selecionar região<select id="review-region"></select></label>
      <label>Tradução<textarea id="review-text" rows="5"></textarea></label><div id="review-original-text" class="review-hint"></div>
      <div class="review-grid"><label>Esquerda<input id="review-x" type="number" min="0"></label><label>Topo<input id="review-y" type="number" min="0"></label><label>Largura<input id="review-w" type="number" min="1"></label><label>Altura<input id="review-h" type="number" min="1"></label></div>
      <label>Tamanho máximo da fonte<input id="review-font" type="number" min="5" max="300"></label>
      <p class="review-hint">Selecione uma região na imagem. Ajuste a caixa ou reduza a fonte se o texto não couber.</p><hr>
      <h3>Corrigir limpeza</h3><label>Pincel<select id="review-tool"><option value="select">Selecionar texto</option><option value="original">Restaurar arte original</option><option value="clean">Reaplicar limpeza</option><option value="color">Pintar cor</option></select></label>
      <label>Tamanho do pincel<input id="review-brush" type="range" min="2" max="100" value="18"></label><label>Cor da pintura<input id="review-color" type="color" value="#ffffff"></label><button id="review-undo" class="review-undo" disabled>Desfazer última pincelada</button>
      <p class="review-hint">A restauração pode trazer letras originais junto com a arte. Pinte apenas onde for necessário.</p><div id="review-status" role="status"></div></aside></div>`;
    document.body.appendChild(overlay);
    const el = (selector) => overlay.querySelector(selector);
    if (info.memoryAvailable === false) {
      el('#remember-corrections').checked = false;
      el('#remember-corrections').disabled = true;
      el('#remember-corrections').closest('label').insertAdjacentText('afterend', 'Esta tradução antiga não tem idioma registrado. Processe a página novamente para usar a memória.');
    }
    const canvas = el("#review-canvas"),
      ctx = canvas.getContext("2d");
    canvas.width = clean.naturalWidth;
    canvas.height = clean.naturalHeight;
    const base = document.createElement("canvas");
    base.width = canvas.width;
    base.height = canvas.height;
    const baseCtx = base.getContext("2d");
    baseCtx.drawImage(clean, 0, 0);
    let zoom = 1;
    function setZoom(value) {
      zoom = Math.max(1, Math.min(4, value));
      const stage = el(".review-stage");
      const width = Math.min(canvas.width, Math.max(1, stage.clientWidth - 48));
      canvas.style.width = `${Math.round(width * zoom)}px`;
      canvas.style.maxWidth = zoom > 1 ? "none" : "100%";
      el("#review-zoom-reset").textContent = `${Math.round(zoom * 100)}%`;
    }
    el("#review-zoom-in").onclick = () => setZoom(zoom + 0.5);
    el("#review-zoom-out").onclick = () => setZoom(zoom - 0.5);
    el("#review-zoom-reset").onclick = () => setZoom(1);
    let selected = regions.length ? 0 : -1,
      drawing = false,
      lastPoint = null,
      undoCanvas = null;
    const select = el("#review-region");
    select.innerHTML = regions.length
      ? regions
          .map(
            (r, i) =>
              `<option value="${i}">Fala ${i + 1}${r.overflow || r.reasons?.length ? " · conferir" : ""}</option>`,
          )
          .join("")
      : "<option>Nenhuma fala detectada</option>";
    function textLines(text, maxWidth) {
      const result = [];
      for (const paragraph of text.split("\n")) {
        let line = "";
        for (const word of paragraph.split(/\s+/).filter(Boolean)) {
          if (line && ctx.measureText(line + " " + word).width <= maxWidth) {
            line += " " + word;
            continue;
          }
          if (line) {
            result.push(line);
            line = "";
          }
          for (const character of Array.from(word)) {
            if (line && ctx.measureText(line + character).width > maxWidth) {
              result.push(line);
              line = "";
            }
            line += character;
          }
        }
        result.push(line);
      }
      return result;
    }
    function compose(showSelection = true) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(base, 0, 0);
      let failures = 0;
      regions.forEach((region) => {
        if (!(region.text || "").trim()) {
          region.overflow = false;
          return;
        }
        const [x1, y1, x2, y2] = region.box,
          width = x2 - x1,
          height = y2 - y1;
        const maxSize = Math.max(
          5,
          Math.min(300, Number(region.font_size) || 20),
        );
        let size = maxSize,
          lines = [];
        for (; size >= 5; size--) {
          ctx.font = `${size}px sans-serif`;
          lines = textLines(region.text || "", Math.max(1, width - 4));
          if (
            lines.length * size * 1.2 <= height &&
            lines.every((line) => ctx.measureText(line).width <= width - 4)
          )
            break;
        }
        region.overflow = size < 5;
        if (region.overflow) {
          failures++;
          ctx.drawImage(original, x1, y1, width, height, x1, y1, width, height);
          return;
        }
        ctx.font = `${size}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(2, size / 8) * 2;
        ctx.strokeStyle = "white";
        ctx.fillStyle = "black";
        const top = y1 + (height - lines.length * size * 1.2) / 2;
        lines.forEach((line, i) => {
          ctx.strokeText(line, x1 + width / 2, top + i * size * 1.2);
          ctx.fillText(line, x1 + width / 2, top + i * size * 1.2);
        });
      });
      if (showSelection && regions[selected]) {
        const [x1, y1, x2, y2] = regions[selected].box;
        ctx.save();
        ctx.strokeStyle = "#536dff";
        ctx.lineWidth = Math.max(2, canvas.width / 600);
        ctx.setLineDash([8, 5]);
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
        ctx.restore();
      }
      el("#review-status").textContent = failures
        ? `${failures} fala(s) não cabem. O original será mantido e o texto ficará salvo para revisão.`
        : "Todas as falas cabem nas áreas escolhidas.";
      el("#review-status").className = failures ? "review-error" : "review-ok";
      el("#review-save").textContent = failures
        ? "Salvar para revisão"
        : "Salvar revisão";
      return failures;
    }
    function showRegion() {
      const r = regions[selected];
      for (const id of ["text", "x", "y", "w", "h", "font"])
        el("#review-" + id).disabled = !r;
      if (!r) {
        el("#review-original-text").textContent = "";
        return;
      }
      select.value = String(selected);
      el("#review-text").value = r.text || "";
      const [x, y, x2, y2] = r.box;
      el("#review-x").value = x;
      el("#review-y").value = y;
      el("#review-w").value = x2 - x;
      el("#review-h").value = y2 - y;
      el("#review-font").value = r.font_size || 20;
      el("#review-original-text").textContent = r.original_text
        ? "Reconhecido: " + r.original_text + (r.reasons?.length ? ' · Conferir: ' + r.reasons.join('; ') : '')
        : 'Texto não reconhecido. Confira o original e preencha a tradução.';
    }
    function updateRegion() {
      const r = regions[selected];
      if (!r) return;
      const x = Math.min(
        canvas.width - 1,
        Math.max(0, Number(el("#review-x").value) || 0),
      );
      const y = Math.min(
        canvas.height - 1,
        Math.max(0, Number(el("#review-y").value) || 0),
      );
      const width = Math.max(
        1,
        Math.min(canvas.width - x, Number(el("#review-w").value) || 1),
      );
      const height = Math.max(
        1,
        Math.min(canvas.height - y, Number(el("#review-h").value) || 1),
      );
      r.box = [x, y, x + width, y + height];
      r.text = el("#review-text").value;
      r.font_size = Math.max(
        5,
        Math.min(300, Number(el("#review-font").value) || 5),
      );
      compose();
    }
    for (const id of ["text", "x", "y", "w", "h", "font"])
      el("#review-" + id).addEventListener("input", updateRegion);
    select.addEventListener("change", () => {
      selected = Number(select.value);
      showRegion();
      compose();
    });
    function point(event) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) * canvas.width) / rect.width,
        y: ((event.clientY - rect.top) * canvas.height) / rect.height,
      };
    }
    function brush(a, b) {
      const tool = el("#review-tool").value,
        radius = Number(el("#review-brush").value) / 2;
      const distance = Math.hypot(b.x - a.x, b.y - a.y),
        steps = Math.max(1, Math.ceil(distance / Math.max(1, radius / 2)));
      for (let i = 0; i <= steps; i++) {
        const x = a.x + ((b.x - a.x) * i) / steps,
          y = a.y + ((b.y - a.y) * i) / steps;
        baseCtx.save();
        baseCtx.beginPath();
        baseCtx.arc(x, y, radius, 0, Math.PI * 2);
        baseCtx.clip();
        if (tool === "color") {
          baseCtx.fillStyle = el("#review-color").value;
          baseCtx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        } else
          baseCtx.drawImage(tool === "original" ? original : baseline, 0, 0);
        baseCtx.restore();
      }
      compose();
    }
    canvas.addEventListener("pointerdown", (event) => {
      const p = point(event);
      if (el("#review-tool").value === "select") {
        const index = regions.findIndex(
          (r) =>
            p.x >= r.box[0] &&
            p.x <= r.box[2] &&
            p.y >= r.box[1] &&
            p.y <= r.box[3],
        );
        if (index >= 0) {
          selected = index;
          showRegion();
          compose();
        }
        return;
      }
      undoCanvas = document.createElement("canvas");
      undoCanvas.width = base.width;
      undoCanvas.height = base.height;
      undoCanvas.getContext("2d").drawImage(base, 0, 0);
      el("#review-undo").disabled = false;
      drawing = true;
      lastPoint = p;
      canvas.setPointerCapture(event.pointerId);
      brush(p, p);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!drawing) return;
      const p = point(event);
      brush(lastPoint, p);
      lastPoint = p;
    });
    canvas.addEventListener("pointerup", () => {
      drawing = false;
      lastPoint = null;
    });
    canvas.addEventListener("pointercancel", () => {
      drawing = false;
      lastPoint = null;
    });
    el("#review-undo").onclick = () => {
      if (!undoCanvas) return;
      baseCtx.clearRect(0, 0, base.width, base.height);
      baseCtx.drawImage(undoCanvas, 0, 0);
      undoCanvas = null;
      el("#review-undo").disabled = true;
      compose();
    };
    function close() {
      overlay.remove();
      document.removeEventListener("keydown", escape, true);
      onClose();
    }
    function escape(event) {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        close();
      }
    }
    document.addEventListener("keydown", escape, true);
    el("#review-cancel").onclick = close;
    el("#review-save").onclick = async () => {
      const remaining = compose(false);
      const button = el("#review-save");
      button.disabled = true;
      try {
        await api.reviewSave(bookId, chapterId, source, info.output, {
          image: canvas.toDataURL("image/png"),
          clean: base.toDataURL("image/png"),
          regions,
          hasOverflow: remaining > 0,
          remember: el('#remember-corrections').checked,
        });
        close();
      } catch (error) {
        alert(error.message);
        button.disabled = false;
        compose();
      }
    };
    showRegion();
    compose();
  };
})();

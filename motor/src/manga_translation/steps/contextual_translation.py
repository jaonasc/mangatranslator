"""Page-level translation using a local llama.cpp model when available."""
import json
import logging
import os
import re
import numpy as np
from pathlib import Path
import subprocess
from .llama_server import complete_gemma, complete_qwen
from ..prior_dialogue import bounded_history, reference_prompt, context_output_is_valid

logger = logging.getLogger(__name__)


def parse_translations(response: str, expected: int) -> list[str] | None:
    try:
        values = json.loads(response.strip().removesuffix("[end of text]").strip())["translations"]
    except (ValueError, KeyError, TypeError):
        return None
    if not isinstance(values, list) or len(values) != expected:
        return None
    if any(not isinstance(value, str) or not value.strip() for value in values):
        return None
    return [value.strip() for value in values]


def reading_order(regions, right_to_left: bool, image=None) -> list[int]:
    """Sort nearby dialogue horizontally, then continue to the next row."""
    if image is not None and len(regions) > 1:
        gray = np.asarray(image.convert("L"))
        def split(indices, bounds):
            if len(indices) < 2:
                return indices
            x1, y1, x2, y2 = bounds
            # A nearly white strip across the current area can separate panels.
            for axis in (0, 1):
                sample = gray[y1:y2, x1:x2] > 235
                ratios = sample.mean(axis=1 if axis == 0 else 0)
                offset = y1 if axis == 0 else x1
                minimum = max(3, round((y2 - y1 if axis == 0 else x2 - x1) * 0.008))
                runs = []
                begin = None
                for pos, light in enumerate(np.r_[ratios >= .97, False]):
                    if light and begin is None:
                        begin = pos
                    elif not light and begin is not None:
                        if pos - begin >= minimum:
                            runs.append((begin, pos))
                        begin = None
                for lo, hi in sorted(runs, key=lambda r: r[1] - r[0], reverse=True):
                    cut = offset + (lo + hi) // 2
                    before = [i for i in indices if (regions[i].box.y2 if axis == 0 else regions[i].box.x2) <= cut]
                    after = [i for i in indices if (regions[i].box.y1 if axis == 0 else regions[i].box.x1) >= cut]
                    if not before or not after or len(before) + len(after) != len(indices):
                        continue
                    if axis == 0:
                        return split(before, (x1,y1,x2,cut)) + split(after, (x1,cut,x2,y2))
                    left = split(before, (x1,y1,cut,y2))
                    right = split(after, (cut,y1,x2,y2))
                    return right + left if right_to_left else left + right
            subset = [regions[i] for i in indices]
            return [indices[i] for i in reading_order(subset, right_to_left)]
        return split(list(range(len(regions))), (0, 0, gray.shape[1], gray.shape[0]))
    indices = sorted(range(len(regions)), key=lambda i: regions[i].box.y1)
    rows: list[list[int]] = []
    for index in indices:
        box = regions[index].box
        center = (box.y1 + box.y2) / 2
        row = next((r for r in rows if any(
            regions[j].box.y1 <= center <= regions[j].box.y2 or
            box.y1 <= (regions[j].box.y1 + regions[j].box.y2) / 2 <= box.y2
            for j in r)), None)
        if row is None:
            rows.append([index])
        else:
            row.append(index)
    return [i for row in rows for i in sorted(row, key=lambda j: regions[j].box.x1, reverse=right_to_left)]


def normalize_dialogue(text: str, language: str) -> str:
    """Normalize all-capital English lettering without changing mixed-case dialogue."""
    letters = [char for char in text if char.isalpha()]
    if language != "en" or not letters or not all(char.isupper() for char in letters):
        return text
    text = text.lower()
    text = re.sub(r"\bi\b", "I", text)
    return re.sub(r"(^|[.!?]\s+)([a-z])", lambda m: m.group(1) + m.group(2).upper(), text)


def translate_page(texts: list[str], language: str, history=None) -> list[str | None]:
    """Translate small consecutive groups, falling back only for invalid groups."""
    result = []
    for start in range(0, len(texts), 4):
        batch = texts[start:start + 4]
        history = bounded_history(history)
        translated = _translate_batch(batch, language, history=history) if history else _translate_batch(batch, language)
        if translated and language == "ja" and any(re.search(r"[\u3040-\u30ff\u3400-\u9fff]", value) for value in translated):
            logger.warning("Contextual model left Japanese text untranslated; using standard translator for this group")
            translated = None
        result.extend(translated if translated is not None else [None] * len(batch))
    return result


def _translate_batch(texts: list[str], language: str, history=None) -> list[str] | None:
    history = bounded_history(history)
    root = Path(__file__).resolve().parents[3]
    executable = root / "llama" / "llama-completion.exe"
    model = root / "llm-model" / "qwen2.5-3b-instruct-q4_k_m.gguf"
    if not executable.is_file() or not model.is_file():
        logger.warning("Contextual model unavailable; using standard translator")
        return None
    source = {"en": "inglês", "ja": "japonês", "zh": "chinês", "ko": "coreano"}.get(language, language)
    prompt = (
        "<|im_start|>system\nVocê é um tradutor profissional de histórias em quadrinhos. "
        "Traduza com fidelidade para português brasileiro natural. Use as falas vizinhas como contexto, "
        "preserve nomes e sentido e não invente informações. Responda somente JSON."
        "<|im_end|>\n<|im_start|>user\n"
        f"Traduza do {source} para português brasileiro. O array de saída deve ter o mesmo número "
        "de itens e a mesma ordem do array de entrada, uma tradução por fala.\n"
        + reference_prompt(history)
        + json.dumps({"falas": [normalize_dialogue(text, language) for text in texts]}, ensure_ascii=False)
        + "<|im_end|>\n<|im_start|>assistant\n"
    )
    schema = json.dumps({"type": "object", "properties": {"translations": {"type": "array", "items": {"type": "string"}}}, "required": ["translations"]})
    if os.environ.get("QUADRO_PERSISTENT_LLM") == "1":
        output = complete_qwen(prompt, schema, model, root / "llama" / "llama-server.exe")
        parsed = parse_translations(output, len(texts)) if output else None
        if output and parsed is None and history:
            logger.warning('Invalid contextual Qwen structure; retrying without history')
            return _translate_batch(texts, language)
        if parsed:
            if any(not context_output_is_valid(value, text, history) for value, text in zip(parsed, texts, strict=True)):
                logger.warning('Prior-page reference rejected; retrying Qwen without history')
                return _translate_batch(texts, language)
            logger.info("Contextual model used successfully")
            return parsed
    try:
        result = subprocess.run(
            [str(executable), "-m", str(model), "-p", prompt, "--no-display-prompt",
             "--no-warmup", "--no-conversation", "--temp", "0.1", "-c", "4096", "-n", "1024", "-t", "4", "-ngl", "0",
             "--json-schema", schema],
            capture_output=True, timeout=600, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), check=False,
        )
        parsed = parse_translations(result.stdout.decode("utf-8", errors="replace"), len(texts))
        if result.returncode == 0 and parsed is None and history:
            logger.warning('Invalid contextual Qwen structure; retrying without history')
            return _translate_batch(texts, language)
        if result.returncode == 0 and parsed:
            if any(not context_output_is_valid(value, text, history) for value, text in zip(parsed, texts, strict=True)):
                logger.warning('Prior-page reference rejected; retrying Qwen without history')
                return _translate_batch(texts, language)
            logger.info("Contextual model used successfully")
            return parsed
        logger.warning("Contextual model returned an invalid response; using standard translator")
    except (OSError, subprocess.TimeoutExpired):
        logger.warning("Contextual model unavailable; using standard translator", exc_info=True)
    return None


def translate_gemma(texts: list[str], language: str, history=None) -> list[str | None]:
    """Translate every region individually with the local TranslateGemma model."""
    history = bounded_history(history)
    cache = {}
    result = []
    for text in texts:
        normalized = normalize_dialogue(text, language)
        if normalized not in cache:
            cache[normalized] = _gemma_one(normalized, language, history=history) if history else _gemma_one(normalized, language)
        result.append(cache[normalized])
    return result


def _gemma_one(text: str, language: str, history=None) -> str | None:
    history = bounded_history(history)
    root = Path(__file__).resolve().parents[3]
    executable = root / "llama" / "llama-completion.exe"
    model = root / "gemma-model" / "translategemma-4b_Q4_K_M.gguf"
    if not executable.is_file() or not model.is_file():
        logger.warning("TranslateGemma unavailable; using standard translator")
        return None
    name, code = {"en": ("English", "en"), "ja": ("Japanese", "ja"),
                  "ko": ("Korean", "ko"), "zh": ("Chinese", "zh")}.get(language, ("English", "en"))
    prompt = (f"<bos><start_of_turn>user\nYou are a professional {name} ({code}) to Portuguese (pt) translator. "
              f"{reference_prompt(history)}"
              f"Preserve commands, negation, speaker and addressee. Produce only the Brazilian Portuguese translation, without explanations. Translate the following {name} text into Portuguese:\n\n"
              f"{text}<end_of_turn>\n<start_of_turn>model\n")
    if os.environ.get("QUADRO_PERSISTENT_LLM") == "1":
        output = complete_gemma(prompt, model, root / "llama" / "llama-server.exe")
        if output and not (language == "ja" and re.search(r"[\u3040-\u30ff\u3400-\u9fff]", output)):
            if not context_output_is_valid(output, text, history):
                logger.warning('Prior-page reference rejected; retrying TranslateGemma without history')
                return _gemma_one(text, language)
            logger.info("TranslateGemma used successfully")
            return output
    try:
        process = subprocess.run(
            [str(executable), "-m", str(model), "-p", prompt, "--no-display-prompt", "--no-warmup",
             "--no-conversation", "--temp", "0", "-c", "2048", "-n", "256", "-t", "4", "-ngl", "0"],
            capture_output=True, timeout=300, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), check=False)
        output = process.stdout.decode("utf-8", errors="replace").strip().removesuffix("[end of text]").strip()
        if process.returncode == 0 and output and not (language == "ja" and re.search(r"[\u3040-\u30ff\u3400-\u9fff]", output)):
            if not context_output_is_valid(output, text, history):
                logger.warning('Prior-page reference rejected; retrying TranslateGemma without history')
                return _gemma_one(text, language)
            logger.info("TranslateGemma used successfully")
            return output
        logger.warning("TranslateGemma returned an invalid response; using standard translator")
    except (OSError, subprocess.TimeoutExpired):
        logger.warning("TranslateGemma unavailable; using standard translator", exc_info=True)
    return None

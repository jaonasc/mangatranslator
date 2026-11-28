"""Small reproducible comparison; inspect outputs against reference translations."""
import json
import subprocess
import time
from pathlib import Path
from manga_translation.config.options import Language, TranslationOptions
from manga_translation.steps.contextual_translation import translate_page
from manga_translation.steps.text_translation import NllbTranslator

ROOT = Path(__file__).resolve().parent
CASES = {
    'en': [('How did you do on the test yesterday?', 'Como você foi na prova ontem?'), ('I failed. Math was too hard.', 'Fui mal. Matemática estava difícil demais.'), ('I did not understand the explanation either.', 'Eu também não entendi a explicação.'), ('Want to study together after school?', 'Quer estudar comigo depois da aula?')],
    'ja': [('昨日の試験はどうだった？', 'Como foi a prova de ontem?'), ('数学が難しかった。', 'Matemática estava difícil.'), ('放課後に一緒に勉強しよう！', 'Vamos estudar juntos depois da aula!')],
}

def gemma(text, language):
    model = ROOT / 'gemma-model' / 'translategemma-4b_Q4_K_M.gguf'
    exe = ROOT / 'llama' / 'llama-completion.exe'
    src, code = ('English', 'en') if language == 'en' else ('Japanese', 'ja')
    prompt = (f'<bos><start_of_turn>user\nYou are a professional {src} ({code}) to Portuguese (pt) translator. '
              f'Produce only the Portuguese translation, without explanations. Translate the following {src} text into Portuguese:\n\n{text}<end_of_turn>\n<start_of_turn>model\n')
    result = subprocess.run([str(exe), '-m', str(model), '-p', prompt, '--no-display-prompt', '--no-warmup', '--no-conversation', '--temp', '0', '-c', '2048', '-n', '160', '-t', '4', '-ngl', '0'], capture_output=True, timeout=300, check=True)
    return result.stdout.decode('utf-8', errors='replace').strip().removesuffix('[end of text]').strip()

results = {}
for language, entries in CASES.items():
    texts = [x[0] for x in entries]
    results[language] = {'original': texts, 'referencia': [x[1] for x in entries]}
    for name in ('qwen', 'nllb', 'gemma'):
        start = time.perf_counter()
        if name == 'qwen':
            output = translate_page(texts, language)
        elif name == 'nllb':
            model = NllbTranslator(TranslationOptions(source_language=Language(language), target_language=Language.PT))
            output = [model.translate(text) for text in texts]
        else:
            output = [gemma(text, language) for text in texts]
        elapsed = round(time.perf_counter() - start, 1)
        results[language][name] = {'segundos': elapsed, 'traducoes': output}
        print(language, name, elapsed, output, flush=True)
(ROOT / 'comparacao-resultados.json').write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding='utf-8')

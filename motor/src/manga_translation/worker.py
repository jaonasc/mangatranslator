"""Long-lived page worker used by the desktop queue."""
import asyncio
import io
import json
import logging
import os
import re
import sys
from pathlib import Path

from .application import build_pipeline
from .cli import _apply_options, _load_config
from .config.options import Language
from .core.context import PageContext
from .prior_dialogue import bounded_history


class ProgressHandler(logging.Handler):
    def emit(self, record):
        match = re.search(r"Step started page=.* step=\d+/\d+ name=(\w+)", record.getMessage())
        if match:
            print(json.dumps({'type': 'progress', 'step': match.group(1)}), flush=True)


class PageWorker:
    def __init__(self, config_path: Path, progress=False):
        self.progress = progress
        self.config_path = config_path
        self.pipeline = None
        self.source = None

    def process(self, job: dict) -> dict:
        source = Language(job['source'])
        path = Path(job['path'])
        output = Path(job['output'])
        if self.pipeline is None or source != self.source:
            config = _apply_options(_load_config(path, self.config_path), None, source, Language.PT, output)
            self.pipeline = build_pipeline(config)
            self.source = source
        translator = job.get('translator', 'gemma')
        os.environ['QUADRO_CONTEXTUAL'] = '0' if translator == 'nllb' else '1'
        os.environ['QUADRO_TRANSLATOR'] = translator
        os.environ['QUADRO_PERSISTENT_LLM'] = '1'
        os.environ['QUADRO_READING_DIRECTION'] = job.get('direction', 'ltr')
        context = PageContext(path, {'output_dir': output, 'translation_memory': job.get('memory', {}), 'source_language': source.value,
                                    'prior_dialogue': bounded_history(job.get('prior_dialogue')) if translator != 'nllb' else []})
        capture = io.StringIO()
        handler = logging.StreamHandler(capture)
        handler.setLevel(logging.INFO)
        root = logging.getLogger()
        old_level = root.level
        root.setLevel(logging.INFO)
        root.addHandler(handler)
        progress_handler = ProgressHandler() if self.progress else None
        if progress_handler:
            root.addHandler(progress_handler)
        try:
            asyncio.run(self.pipeline.run(context))
            return {'ok': True, 'log': capture.getvalue(), 'memory_hits': context.artifacts.get('memory_hits', 0),
                    'context_pairs': context.artifacts.get('prior_context_pairs', 0), 'review': [
                {'index': i, 'reasons': r.get('reasons', [])}
                for i, r in enumerate(context.artifacts.get('review_regions', [])) if r.get('reasons')],
                'providers': ['CPUExecutionProvider']}
        except Exception:
            logging.exception('Page worker failed')
            return {'ok': False, 'log': capture.getvalue()}
        finally:
            root.removeHandler(handler)
            if progress_handler:
                root.removeHandler(progress_handler)
            root.setLevel(old_level)
            handler.close()


def main():
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    worker = PageWorker(Path(sys.argv[1]), progress=True)
    for line in sys.stdin:
        try:
            result = worker.process(json.loads(line))
        except Exception as error:
            result = {'ok': False, 'log': str(error)}
        print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    main()

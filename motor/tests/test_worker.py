import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from manga_translation.worker import PageWorker


class PageWorkerTests(unittest.TestCase):
    def test_reuses_pipeline_for_pages_with_same_language_and_saves_each_to_its_own_directory(self):
        builds = []
        contexts = []
        class FakePipeline:
            async def run(self, context):
                contexts.append(context)
                return context
        def build(config):
            builds.append(config)
            return FakePipeline()
        with tempfile.TemporaryDirectory() as tmp, patch('manga_translation.worker.build_pipeline', side_effect=build):
            worker = PageWorker(Path('quadro.yaml'))
            for name in ('a', 'b'):
                result = worker.process({'path': str(Path(tmp) / (name + '.png')), 'output': str(Path(tmp) / name), 'source': 'en', 'translator': 'nllb', 'direction': 'ltr'})
                self.assertTrue(result['ok'])
            self.assertEqual(len(builds), 1)
            self.assertEqual([c.artifacts['output_dir'] for c in contexts], [Path(tmp) / 'a', Path(tmp) / 'b'])
            worker.process({'path': str(Path(tmp) / 'c.png'), 'output': tmp, 'source': 'ja', 'translator': 'nllb', 'direction': 'rtl'})
            self.assertEqual(len(builds), 2)

    def test_page_failure_does_not_prevent_next_page(self):
        class SometimesFails:
            async def run(self, context):
                if context.source_path.name == 'bad.png':
                    raise ValueError('erro de teste')
                return context
        with tempfile.TemporaryDirectory() as tmp, patch('manga_translation.worker.build_pipeline', return_value=SometimesFails()):
            worker = PageWorker(Path('quadro.yaml'))
            job = {'path': str(Path(tmp) / 'bad.png'), 'output': tmp, 'source': 'en', 'translator': 'nllb', 'direction': 'ltr'}
            self.assertFalse(worker.process(job)['ok'])
            job['path'] = str(Path(tmp) / 'good.png')
            self.assertTrue(worker.process(job)['ok'])

class ProgressTests(unittest.TestCase):
    def test_step_events_are_sent_as_json_without_finishing_the_job(self):
        import io, json, logging
        from contextlib import redirect_stdout
        from manga_translation.worker import ProgressHandler
        stream = io.StringIO()
        record = logging.LogRecord('manga_translation.pipeline', logging.INFO, '', 0, 'Step started page=%s step=%d/%d name=%s', ('page.png', 5, 10, 'DetectText'), None)
        with redirect_stdout(stream):
            ProgressHandler().emit(record)
        self.assertEqual(json.loads(stream.getvalue()), {'type': 'progress', 'step': 'DetectText'})

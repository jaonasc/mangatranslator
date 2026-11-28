import unittest
from manga_translation.steps.contextual_translation import parse_translations, reading_order, normalize_dialogue
from manga_translation.core.regions import BoundingBox, TextRegion

class ContextualTranslationTests(unittest.TestCase):
    def test_validates_count_and_text(self):
        self.assertEqual(parse_translations('{"translations":["Olá", "Sim"]} [end of text]', 2), ['Olá', 'Sim'])
        self.assertIsNone(parse_translations('{"translations":["Olá"]}', 2))
        self.assertIsNone(parse_translations('{"translations":["Olá", ""]}', 2))
    def test_orders_english_left_to_right_and_japanese_right_to_left(self):
        boxes = [TextRegion(BoundingBox(150,10,200,50), 0.9), TextRegion(BoundingBox(10,10,60,50), 0.9), TextRegion(BoundingBox(10,100,60,140), 0.9)]
        self.assertEqual(reading_order(boxes, False), [1,0,2])
        self.assertEqual(reading_order(boxes, True), [0,1,2])
from unittest.mock import patch
from pathlib import Path
from manga_translation.config.options import Language, TranslationOptions
from manga_translation.core.context import PageContext
from manga_translation.steps.text_translation import NllbTranslator, TranslateText

class ContextualMappingTests(unittest.IsolatedAsyncioTestCase):
    async def test_maps_reading_order_back_to_original_regions(self):
        regions = [TextRegion(BoundingBox(150, 10, 200, 50), 0.9, original_text='right'), TextRegion(BoundingBox(10, 10, 60, 50), 0.9, original_text='left')]
        context = PageContext(Path('page.png'), {'text_regions': regions})
        translator = NllbTranslator(TranslationOptions(source_language=Language.EN))
        with patch.dict('os.environ', {'QUADRO_CONTEXTUAL': '1'}), patch('manga_translation.steps.text_translation.translate_page', return_value=['esquerda', 'direita']) as call:
            await TranslateText(translator).execute(context)
        self.assertEqual(call.call_args.args[0], ['left', 'right'])
        self.assertEqual([r.translated_text for r in context.artifacts['text_regions']], ['direita', 'esquerda'])
from types import SimpleNamespace
from manga_translation.steps.contextual_translation import translate_page

class LlamaIntegrationTests(unittest.TestCase):
    def test_sends_all_falas_and_reads_structured_response(self):
        fake = SimpleNamespace(returncode=0, stdout='{"translations":["Olá", "Até logo"]}'.encode('utf-8'))
        with patch('pathlib.Path.is_file', return_value=True), patch('subprocess.run', return_value=fake) as run:
            result = translate_page(['Hello', 'See you'], 'en')
        self.assertEqual(result, ['Olá', 'Até logo'])
        arguments = run.call_args.args[0]
        self.assertIn('--json-schema', arguments)
        self.assertIn('Hello', arguments[arguments.index('-p') + 1])
    def test_rejects_a_missing_translation(self):
        fake = SimpleNamespace(returncode=0, stdout=b'{"translations":["Ola"]}')
        with patch('pathlib.Path.is_file', return_value=True), patch('subprocess.run', return_value=fake):
            self.assertEqual(translate_page(['Hello', 'Bye'], 'en'), [None, None])

class DialogueNormalizationTests(unittest.TestCase):
    def test_uppercase_comic_lettering_is_normalized_for_english_only(self):
        self.assertEqual(normalize_dialogue("TOTAL FAIL. MATH WAS WAY TOO HARD.", "en"), "Total fail. Math was way too hard.")
        self.assertEqual(normalize_dialogue("Mixed Case Name", "en"), "Mixed Case Name")
        self.assertEqual(normalize_dialogue("HELLO", "ja"), "HELLO")
class ChunkSafetyTests(unittest.TestCase):
    def test_many_falas_keep_order_in_small_groups(self):
        with patch('manga_translation.steps.contextual_translation._translate_batch', side_effect=lambda values, lang: [f'pt:{v}' for v in values]) as run:
            result = translate_page(['a','b','c','d','e'], 'en')
        self.assertEqual(result, ['pt:a','pt:b','pt:c','pt:d','pt:e'])
        self.assertEqual([len(call.args[0]) for call in run.call_args_list], [4, 1])
    def test_rejects_japanese_left_untranslated(self):
        with patch('manga_translation.steps.contextual_translation._translate_batch', return_value=['数学です']):
            self.assertEqual(translate_page(['数学です'], 'ja'), [None])
from PIL import Image, ImageDraw

class PanelReadingTests(unittest.TestCase):
    def test_reads_all_text_in_first_panel_before_next_panel(self):
        page = Image.new('L', (400, 200), 'white')
        draw = ImageDraw.Draw(page)
        draw.rectangle((0, 0, 185, 199), fill=40)
        draw.rectangle((215, 0, 399, 199), fill=40)
        regions = [TextRegion(BoundingBox(240,20,280,40),0.9), TextRegion(BoundingBox(30,30,70,50),0.9), TextRegion(BoundingBox(30,120,70,140),0.9)]
        self.assertEqual(reading_order(regions, False, page), [1,2,0])
        self.assertEqual(reading_order(regions, True, page), [0,1,2])
class ExplicitDirectionTests(unittest.IsolatedAsyncioTestCase):
    async def test_configured_direction_overrides_source_language(self):
        regions = [TextRegion(BoundingBox(10,10,40,40),0.9,original_text='left'), TextRegion(BoundingBox(100,10,140,40),0.9,original_text='right')]
        context = PageContext(Path('page.png'), {'text_regions': regions})
        with patch.dict('os.environ', {'QUADRO_CONTEXTUAL':'1', 'QUADRO_READING_DIRECTION':'rtl'}), patch('manga_translation.steps.text_translation.translate_page', return_value=['direita','esquerda']) as call:
            await TranslateText(NllbTranslator(TranslationOptions(source_language=Language.EN))).execute(context)
        self.assertEqual(call.call_args.args[0], ['right', 'left'])
class TranslatorChoiceTests(unittest.TestCase):
    def test_gemma_preserves_one_result_per_source_line(self):
        from manga_translation.steps.contextual_translation import translate_gemma
        with patch('manga_translation.steps.contextual_translation._gemma_one', side_effect=['um', None, 'três']):
            self.assertEqual(translate_gemma(['one', 'two', 'three'], 'en'), ['um', None, 'três'])

class PersistentGemmaTests(unittest.TestCase):
    def test_worker_uses_loaded_model_and_preserves_fallback(self):
        from manga_translation.steps.contextual_translation import _gemma_one
        with patch.dict('os.environ', {'QUADRO_PERSISTENT_LLM': '1'}), patch('pathlib.Path.is_file', return_value=True), patch('manga_translation.steps.contextual_translation.complete_gemma', return_value='Olá') as complete, patch('subprocess.run') as run:
            self.assertEqual(_gemma_one('Hello', 'en'), 'Olá')
            self.assertIn('Hello', complete.call_args.args[0])
            run.assert_not_called()

class PersistentQwenTests(unittest.TestCase):
    def test_worker_uses_loaded_qwen_and_preserves_schema(self):
        from manga_translation.steps.contextual_translation import _translate_batch
        with patch.dict('os.environ', {'QUADRO_PERSISTENT_LLM': '1'}), patch('pathlib.Path.is_file', return_value=True), patch('manga_translation.steps.contextual_translation.complete_qwen', return_value='{"translations":["Olá"]}') as complete, patch('subprocess.run') as run:
            self.assertEqual(_translate_batch(['Hello'], 'en'), ['Olá'])
            self.assertIn('Hello', complete.call_args.args[0])
            self.assertIn('translations', complete.call_args.args[1])
            run.assert_not_called()

    def test_failed_server_falls_back_to_previous_command(self):
        from manga_translation.steps.contextual_translation import _translate_batch
        fake = SimpleNamespace(returncode=0, stdout=b'{"translations":["Ola"]}')
        with patch.dict('os.environ', {'QUADRO_PERSISTENT_LLM': '1'}), patch('pathlib.Path.is_file', return_value=True), patch('manga_translation.steps.contextual_translation.complete_qwen', return_value=None), patch('subprocess.run', return_value=fake) as run:
            self.assertEqual(_translate_batch(['Hello'], 'en'), ['Ola'])
            run.assert_called_once()

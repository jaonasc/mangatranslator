import asyncio
import unittest
from pathlib import Path
from unittest.mock import patch
from manga_translation.core.context import PageContext
from manga_translation.core.regions import BoundingBox, TextRegion
from manga_translation.config.options import Language, TranslationOptions
from manga_translation.steps.text_translation import TranslateText, NllbTranslator
from manga_translation.quality import review_reasons

class QualityMemoryTests(unittest.TestCase):
    def test_repeated_dialogue_only_runs_gemma_once_per_page(self):
        from manga_translation.steps.contextual_translation import translate_gemma
        with patch('manga_translation.steps.contextual_translation._gemma_one',return_value='Olá!') as call:
            self.assertEqual(translate_gemma(['Hello!','Hello!'],'en'),['Olá!','Olá!'])
            self.assertEqual(call.call_count,1)
    def test_human_memory_skips_model_and_preserves_punctuation(self):
        context = PageContext(Path('page.png'), {'text_regions':[TextRegion(BoundingBox(0,0,20,30),.9,original_text='WAIT!')], 'translation_memory':{'WAIT!':'Espere por mim!'}})
        with patch.dict('os.environ',{'QUADRO_CONTEXTUAL':'1','QUADRO_TRANSLATOR':'gemma'}), patch('manga_translation.steps.text_translation.translate_gemma') as model, patch.object(NllbTranslator,'translate') as fallback:
            asyncio.run(TranslateText(NllbTranslator(TranslationOptions(source_language=Language.EN))).execute(context))
        self.assertEqual(context.artifacts['text_regions'][0].translated_text,'Espere por mim!')
        model.assert_not_called(); fallback.assert_not_called()

    def test_quality_flags_missing_ocr_and_untranslated_cjk(self):
        self.assertIn('Texto não reconhecido',review_reasons('', ''))
        for source in ['안녕하세요','你好','こんにちは']:
            self.assertIn('Texto original permaneceu na tradução',review_reasons(source,source))
        self.assertEqual(review_reasons('Hello','Olá'),[])
        self.assertIn('Tradução ausente',review_reasons('Hello',''))

    def test_unrecognized_region_is_kept_for_manual_review(self):
        from PIL import Image
        from manga_translation.steps.text_rendering import RenderText, FontLoader
        from manga_translation.config.options import RenderingOptions
        image=Image.new('RGB',(100,150),'white')
        context=PageContext(Path('page.png'),{'image':image,'output_image':image,
            'text_regions':[TextRegion(BoundingBox(20,20,60,80),.9,original_text='',translated_text='')]})
        options=RenderingOptions()
        asyncio.run(RenderText(options,FontLoader(options)).execute(context))
        region=context.artifacts['review_regions'][0]
        self.assertEqual(region['box'],[20,20,60,80])
        self.assertIn('Texto não reconhecido',region['reasons'])
        self.assertEqual(context.artifacts['output_image'].tobytes(),image.tobytes())

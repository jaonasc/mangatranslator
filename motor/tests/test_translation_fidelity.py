import os
import unittest
from manga_translation.steps.contextual_translation import _gemma_one

@unittest.skipUnless(os.environ.get('QUADRO_MODEL_TESTS') == '1', 'requires local TranslateGemma weights')
class TranslationFidelityTests(unittest.TestCase):
    def test_imperative_keeps_addressee(self):
        value = (_gemma_one('Wait for me!', 'en') or '').lower()
        self.assertTrue(any(word in value for word in ('espere', 'espera por mim', 'me espera', 'aguarde')), value)
        self.assertNotIn('estou', value)

    def test_polite_response_is_not_a_greeting(self):
        value = (_gemma_one('You are welcome!', 'en') or '').lower()
        self.assertTrue(any(word in value for word in ('de nada', 'não há de quê', 'por nada')), value)

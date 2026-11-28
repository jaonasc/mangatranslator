import unittest
from manga_translation.steps.text_recognition import normalize_english_ocr

class EnglishComicOcrTests(unittest.TestCase):
    def test_joins_lines_and_repairs_isolated_pronoun(self):
        self.assertEqual(normalize_english_ocr("SAME | DIDNT\nGET THE\nTEACHER'S\nEXPLANATION\nAT ALL"), "SAME I DIDN'T GET THE TEACHER'S EXPLANATION AT ALL")

    def test_repairs_possessive_split_across_lines(self):
        self.assertEqual(normalize_english_ocr("YESTERDAY\nS\nTEST?"), "YESTERDAY'S TEST?")

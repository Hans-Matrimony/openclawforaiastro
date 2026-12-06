"""Regional daily rendering preserves calculated facts without model calls."""
from copy import deepcopy
import importlib.util
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / 'skills/kundli'), str(ROOT / 'skills/horoscope')]
from daily_localization import COPY, PLANETS
from daily_wording import render_daily

FIXTURE = json.loads((ROOT / 'tests/fixtures/vedastro_daily_synthetic.json').read_text(encoding='utf-8'))
VEDHA = json.loads((ROOT / 'tests/fixtures/vedastro_daily_vedha_synthetic.json').read_text(encoding='utf-8'))
SCRIPTS = {'hindi': r'[\u0900-\u097f]', 'tamil': r'[\u0b80-\u0bff]',
           'telugu': r'[\u0c00-\u0c7f]', 'punjabi': r'[\u0a00-\u0a7f]', 'urdu': r'[\u0600-\u06ff]'}


class DailyLocalizationTests(unittest.TestCase):
    def test_all_regional_languages_keep_both_point_lists_and_house_reference(self):
        for language, copy in COPY.items():
            with self.subTest(language=language):
                text = render_daily(FIXTURE['evidence'], language)
                self.assertEqual(len(text.split('\n\n')), 3)
                self.assertIn('2026-10-11', text)
                self.assertIn('4/7', text)
                self.assertIn(copy['moon'].format(house=4), text)
                names = dict(zip(PLANETS, copy['planets'].split(), strict=True))
                positive = ', '.join(names[p] for p in PLANETS if p in FIXTURE['evidence']['kakshas']
                                     and FIXTURE['evidence']['kakshas'][p]['kaksha_score'] == 1)
                missing = ', '.join(names[p] for p in PLANETS if p in FIXTURE['evidence']['kakshas']
                                    and FIXTURE['evidence']['kakshas'][p]['kaksha_score'] == 0)
                self.assertIn(copy['points'].format(positive=positive, missing=missing), text)
                self.assertNotIn('N/A', text)
                self.assertNotIn('lucky', text.lower())
                self.assertNotIn('100%', text)
                if language in SCRIPTS:
                    self.assertRegex(text, SCRIPTS[language])
                    self.assertNotRegex(text, '[A-Za-z]')
                else:
                    self.assertTrue(text.isascii())

    def test_all_support_and_no_support_do_not_add_outcome_predictions(self):
        for language, copy in COPY.items():
            for score in (0, 1):
                with self.subTest(language=language, score=score):
                    evidence = deepcopy(FIXTURE['evidence'])
                    for row in evidence['kakshas'].values():
                        row['kaksha_score'] = score
                    text = render_daily(evidence, language)
                    self.assertIn(f'{7 * score}/7', text)
                    self.assertIn(copy['none'], text)
                    self.assertNotIn('2030', text)

    def test_long_period_caution_is_retained_alongside_support(self):
        for language, copy in COPY.items():
            evidence = deepcopy(FIXTURE['evidence'])
            evidence['timing_context']['period_ratings'] = {'family': 'Bad', 'relationship': 'Good', 'study': 'Neutral'}
            text = render_daily(evidence, language)
            for label, rating in zip(copy['domains'], ('Bad', 'Good', 'Neutral'), strict=True):
                self.assertIn(f'{label}: {copy["ratings"][rating]}', text)

    def test_every_language_reports_qualified_obstruction_without_reversing_points(self):
        for language, copy in COPY.items():
            with self.subTest(language=language):
                evidence = deepcopy(VEDHA['evidence'])
                text = render_daily(evidence, language)
                names = dict(zip(PLANETS, copy['planets'].split(), strict=True))
                self.assertIn(copy['vedha'].format(planet=names['Mercury'], blockers=names['Sun'], house=3), text)
                evidence['gochara_vedha']['planets']['Mercury']['obstructed'] = False
                with self.assertRaises(ValueError):
                    render_daily(evidence, language)

    def test_bad_scores_and_unsupported_language_are_rejected(self):
        for language in COPY:
            evidence = deepcopy(FIXTURE['evidence'])
            evidence['kakshas']['Sun']['kaksha_score'] = True
            with self.assertRaises(ValueError):
                render_daily(evidence, language)
        with self.assertRaises(ValueError):
            render_daily(FIXTURE['evidence'], 'unknown')

    def test_calculator_returns_regional_output_from_native_evidence_only(self):
        spec = importlib.util.spec_from_file_location('regional_daily_calculate', ROOT / 'skills/horoscope/calculate.py')
        calculator = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(calculator)
        chart = {'moon_sign': 'Leo', 'nakshatra': 'Magha', 'lagna': 'Gemini', 'user_input': {}}
        with patch.dict(calculator.os.environ, {'VEDASTRO_DAILY_ENABLED': '1'}), \
                patch.object(calculator, 'calculate_kundli', return_value=chart), \
                patch('daily_provider.daily_evidence', return_value=FIXTURE['evidence']) as provider:
            for language in COPY:
                result = calculator.generate_daily_horoscope('1995-03-14', '10:15', 'Delhi', language=language)
                self.assertNotIn('error', result)
                self.assertEqual(result['language'], language)
                self.assertEqual(result['prediction'], render_daily(FIXTURE['evidence'], language))
            self.assertEqual(provider.call_count, len(COPY))


if __name__ == '__main__':
    unittest.main()

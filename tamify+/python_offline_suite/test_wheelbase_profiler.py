"""Tests for TamifyPipelineProfiler and its hook in run_offline_ocr.

Run: python -m unittest test_wheelbase_profiler -v   (from python_offline_suite/)
"""

import os
import tempfile
import unittest

from tamify_wheelbase_profiler import TamifyPipelineProfiler


class ProfilerLogicTest(unittest.TestCase):
    def test_no_slow_pages(self):
        p = TamifyPipelineProfiler()
        for i in range(3):
            p.record_page(i, 100.0, 5.0)
        self.assertEqual(p.summary(), {"efficiency_eta_pct": 100.0, "worst_recovery_ms": 0.0,
                                       "stall_events": 0, "budget_violations": 0})

    def test_slow_page_recovery_within_budget(self):
        p = TamifyPipelineProfiler()
        p.record_page(0, 500.0, 0.0)   # slow page opens a stall
        p.record_page(1, 100.0, 50.0)  # next page's wait is the recovery
        s = p.summary()
        self.assertEqual((s["stall_events"], s["budget_violations"], s["worst_recovery_ms"]), (1, 0, 50.0))
        self.assertEqual(p.events[0].slow_page_idx, 0)
        self.assertAlmostEqual(s["efficiency_eta_pct"], round(100 * 600 / 650, 2))

    def test_recovery_over_budget_is_a_violation(self):
        p = TamifyPipelineProfiler()
        p.record_page(0, 500.0, 0.0)
        p.record_page(1, 100.0, 200.0)
        self.assertEqual(p.summary()["budget_violations"], 1)

    def test_back_to_back_slow_pages(self):
        p = TamifyPipelineProfiler()
        p.record_page(0, 500.0, 0.0)
        p.record_page(1, 600.0, 10.0)  # closes page 0's stall, opens its own
        p.record_page(2, 100.0, 20.0)  # closes page 1's stall
        self.assertEqual([(e.slow_page_idx, e.recovery_ms) for e in p.events], [(0, 10.0), (1, 20.0)])

    def test_slow_last_page_is_not_an_event(self):
        p = TamifyPipelineProfiler()
        p.record_page(0, 100.0, 0.0)
        p.record_page(1, 900.0, 0.0)  # nothing follows, so no recovery to measure
        self.assertEqual(p.summary()["stall_events"], 0)

    def test_empty(self):
        self.assertEqual(TamifyPipelineProfiler().summary()["efficiency_eta_pct"], 100.0)


class OcrHookTest(unittest.TestCase):
    def test_run_offline_ocr_records_each_pdf_page(self):
        try:
            import fitz
            from tamil_ocr_engine import _resolve_tesseract_cmd, run_offline_ocr
        except ImportError as e:
            self.skipTest(f"OCR deps missing: {e}")
        if not _resolve_tesseract_cmd():
            self.skipTest("Tesseract not installed")

        with tempfile.TemporaryDirectory() as d:
            pdf = os.path.join(d, "two_pages.pdf")
            doc = fitz.open()
            for text in ("Government Order page one", "Government Order page two"):
                doc.new_page().insert_text((72, 72), text, fontsize=24)
            doc.save(pdf)
            doc.close()

            calls = []
            p = TamifyPipelineProfiler()
            orig = p.record_page
            p.record_page = lambda *a: (calls.append(a), orig(*a))
            res = run_offline_ocr(pdf, profiler=p)

        self.assertEqual(res["metadata"]["pageCount"], 2)
        self.assertEqual([c[0] for c in calls], [0, 1])
        self.assertTrue(all(c[1] > 0 and c[2] >= 0 for c in calls))  # real OCR time, non-negative wait


if __name__ == "__main__":
    unittest.main()

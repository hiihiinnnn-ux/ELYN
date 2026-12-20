"""M1 runner self-tests validate runner contracts, not an ELYN implementation."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("m1_runner", Path(__file__).resolve().parents[1] / "run.py")
runner = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(runner)


class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="ELYN M1 runner ")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "bad.elyn"
        self.source.write_text("fn main() -> i32 { return 0; }\n", encoding="utf-8")
        (self.root / "harness.c").write_text("int main(void) { return 0; }\n", encoding="utf-8")

    def manifest(self, cases):
        path = self.root / "manifest.json"
        path.write_text(json.dumps({"version": 1, "cases": cases}), encoding="utf-8")
        return path

    def fixture(self):
        return {"id": "example", "source": "bad.elyn", "kind": "valid",
                "expected": 42, "harness": "harness.c"}

    def test_independent_corpus_contains_every_case_and_no_m0_cases(self):
        cases = runner.load_cases(runner.ROOT / "manifest.json")
        self.assertEqual(len(cases), 42)
        self.assertEqual(sum(case["kind"] == "valid" for case in cases), 19)
        self.assertEqual({case["path"] for case in cases}, set((runner.ROOT / "cases").rglob("*.elyn")))

    def test_four_documented_examples_are_valid_fixed_42_cases(self):
        cases = runner.load_cases(runner.REPO / "examples/m1/manifest.json")
        self.assertEqual(len(cases), 4)
        self.assertTrue(all(case["kind"] == "valid" and case["expected"] == 42 for case in cases))

    def test_expected_boolean_is_not_an_i32_result(self):
        with self.assertRaisesRegex(ValueError, "signed i32"):
            runner.load_cases(self.manifest([{**self.fixture(), "expected": True}]))

    def test_fixture_path_escape_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "inside the manifest"):
            runner.load_cases(self.manifest([{**self.fixture(), "source": "../outside.elyn"}]))

    def test_duplicate_case_ids_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "duplicate case id"):
            runner.load_cases(self.manifest([self.fixture(), self.fixture()]))

    def test_invalid_linker_symbol_metadata_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Invalid exports"):
            runner.load_cases(self.manifest([{**self.fixture(), "exports": ["bad symbol"]}]))

    def test_valid_check_is_acceptance_only(self):
        case = {"id": "sample", "path": self.source, "kind": "valid"}
        with patch.object(runner, "command", return_value=subprocess.CompletedProcess([], 0, "", "")):
            result = runner.run_case(case, ["unused"], "check", {}, 1, {})
        self.assertEqual(result["evidence"], "accepted-only")
        self.assertNotIn("levels", result)

    def test_invalid_rejection_requires_a_location_and_expected_diagnostic(self):
        case = {"id": "sample", "path": self.source, "kind": "invalid", "diagnostic": "undefined function"}
        diagnostic = "bad.elyn:2:4: error: undefined function 'other'\n"
        with patch.object(runner, "command", return_value=subprocess.CompletedProcess([], 1, "", diagnostic)):
            self.assertEqual(runner.run_case(case, ["unused"], "native", {}, 1, {})["evidence"],
                             "rejected-with-location")
        with patch.object(runner, "command", return_value=subprocess.CompletedProcess([], 1, "", "error")):
            with self.assertRaisesRegex(runner.Failure, "filename:line:column"):
                runner.run_case(case, ["unused"], "native", {}, 1, {})

    def test_signal_is_not_successful_invalid_rejection(self):
        case = {"id": "sample", "path": self.source, "kind": "invalid"}
        with patch.object(runner, "command", return_value=subprocess.CompletedProcess([], -9, "", "bad.elyn:1:1: error: x")):
            with self.assertRaises(runner.Failure):
                runner.run_case(case, ["unused"], "check", {}, 1, {})

    def test_unknown_case_is_not_a_zero_case_success(self):
        with contextlib.redirect_stderr(io.StringIO()):
            status = runner.main(["--compiler", sys.executable, "--mode", "check", "--case", "not-a-case"])
        self.assertEqual(status, 2)

    def test_report_preserves_mode_and_exit_failure(self):
        report = self.root / "report.json"
        with patch.object(runner, "run_case", side_effect=runner.Failure("deliberate failure")), contextlib.redirect_stdout(io.StringIO()):
            status = runner.main(["--compiler", sys.executable, "--mode", "check",
                                  "--case", "forward-call", "--report", str(report)])
        self.assertEqual(status, 1)
        data = json.loads(report.read_text())
        self.assertEqual((data["mode"], data["passed"], data["failed"]), ("check", 0, 1))


if __name__ == "__main__":
    unittest.main()

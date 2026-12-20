"""Runner tests use a fake CLI; they do not validate an ELYN compiler."""

import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
from unittest.mock import patch

MODULE_PATH = Path(__file__).resolve().parents[1] / "run.py"
SPEC = importlib.util.spec_from_file_location("conformance_runner", MODULE_PATH)
runner = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(runner)

FAKE_COMPILER = '''import os, pathlib, subprocess, sys, time
mode = os.environ.get("ELYN_TEST_MODE", "valid")
action, source = sys.argv[1:3]
if mode == "timeout":
    time.sleep(30)
if mode == "signal":
    os.kill(os.getpid(), 9)
if action == "check":
    if mode == "reject":
        print(source + ":1:1: undefined name", file=sys.stderr)
        sys.exit(1)
    if mode == "reject-no-location":
        print("error", file=sys.stderr)
        sys.exit(1)
    sys.exit(0)
if action == "build":
    output = pathlib.Path(sys.argv[sys.argv.index("-o") + 1])
    emit = sys.argv[sys.argv.index("--emit") + 1]
    if mode == "missing-artifact":
        sys.exit(0)
    value = 43 if mode == "wrong-result" else 42
    if emit == "llvm":
        output.write_text("define i32 @elyn_main() { ret i32 " + str(value) + " }\\n")
    else:
        code = "#include <stdint.h>\\nint32_t elyn_main(void) { return " + str(value) + "; }\\n"
        subprocess.run(["cc", "-x", "c", "-c", "-", "-o", str(output)], input=code, text=True, check=True)
'''

# Deliberate verifier stub: tests runner wiring, not LLVM IR correctness.
FAKE_VERIFIER = '''import pathlib, sys
pathlib.Path(sys.argv[sys.argv.index("-o") + 1]).write_bytes(b"test-only")
'''


class RunnerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="ELYN tests ")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "answer.elyn"
        self.source.write_text("fn main() -> i32 { return 42; }\n")
        self.fake = self.root / "fake compiler.py"
        self.fake.write_text(FAKE_COMPILER)
        self.verifier = self.root / "fake verifier.py"
        self.verifier.write_text(FAKE_VERIFIER)
        self.compiler = [sys.executable, str(self.fake)]
        self.case = {"id": "answer", "path": self.source, "kind": "valid", "expected": 42}

    def invoke(self, mode="valid", **overrides):
        case = {**self.case, **overrides}
        with patch.dict(os.environ, {"ELYN_TEST_MODE": mode}):
            return runner.run_case(case, self.compiler, "check", ["cc"], ["llvm-as"], 2)

    def test_valid_check_is_labelled_acceptance_only(self):
        self.assertEqual(self.invoke()["evidence"], "accepted-only")

    def test_valid_rejection_fails(self):
        with self.assertRaisesRegex(runner.Failure, "valid program rejected"):
            self.invoke("reject")

    def test_invalid_rejection_with_location_passes(self):
        self.assertEqual(self.invoke("reject", kind="invalid")["evidence"], "rejected-with-location")

    def test_invalid_acceptance_fails(self):
        with self.assertRaisesRegex(runner.Failure, "invalid program accepted"):
            self.invoke(kind="invalid")

    def test_invalid_rejection_without_location_fails(self):
        with self.assertRaisesRegex(runner.Failure, "lacks source filename"):
            self.invoke("reject-no-location", kind="invalid")

    @unittest.skipUnless(os.name == "posix", "POSIX signal exit status")
    def test_signal_is_not_counted_as_expected_rejection(self):
        with self.assertRaisesRegex(runner.Failure, "terminated by signal"):
            self.invoke("signal", kind="invalid")

    def test_timeout_is_a_failure(self):
        with patch.dict(os.environ, {"ELYN_TEST_MODE": "timeout"}):
            with self.assertRaisesRegex(runner.Failure, "timed out"):
                runner.run_case(self.case, self.compiler, "check", [], [], 0.1)

    def test_missing_tool_is_actionable(self):
        with self.assertRaisesRegex(runner.Failure, "could not launch"):
            runner.command([str(self.root / "not installed")], 1, "check")

    @unittest.skipUnless(shutil.which("cc"), "C compiler required for runner pipeline test")
    def test_native_pipeline_and_exact_signed_result(self):
        with patch.dict(os.environ, {"ELYN_TEST_MODE": "valid"}):
            result = runner.run_case(self.case, self.compiler, "native", ["cc"],
                                     [sys.executable, str(self.verifier)], 5)
        self.assertEqual(result["evidence"], "llvm-verified-and-native-executed")

    @unittest.skipUnless(shutil.which("cc"), "C compiler required for runner pipeline test")
    def test_wrong_native_result_fails(self):
        with patch.dict(os.environ, {"ELYN_TEST_MODE": "wrong-result"}):
            with self.assertRaisesRegex(runner.Failure, "execute: expected"):
                runner.run_case(self.case, self.compiler, "native", ["cc"],
                                [sys.executable, str(self.verifier)], 5)

    def test_success_exit_without_artifact_fails(self):
        with patch.dict(os.environ, {"ELYN_TEST_MODE": "missing-artifact"}):
            with self.assertRaisesRegex(runner.Failure, "missing or empty artifact"):
                runner.run_case(self.case, self.compiler, "native", ["cc"], [], 2)

    def test_manifest_is_well_formed_and_contains_all_fixtures(self):
        cases = runner.load_cases(runner.ROOT / "manifest.json")
        self.assertEqual({case["path"] for case in cases}, set((runner.ROOT / "cases").rglob("*.elyn")))
        self.assertEqual(len(cases), 38)

    def test_manifest_rejects_path_escape(self):
        manifest = self.root / "manifest.json"
        manifest.write_text(json.dumps({"version": 1, "cases": [
            {"id": "escape", "source": "answer.elyn", "kind": "valid", "expected": 42}]}))
        with self.assertRaisesRegex(ValueError, "inside cases"):
            runner.load_cases(manifest)

    def test_json_report_and_cli_exit_status(self):
        report = self.root / "report.json"
        with patch.dict(os.environ, {"ELYN_TEST_MODE": "valid"}), contextlib.redirect_stdout(io.StringIO()):
            status = runner.main(["--compiler", *self.compiler, "--mode", "check", "--case", "answer",
                                  "--report", str(report)])
        self.assertEqual(status, 0)
        self.assertEqual(json.loads(report.read_text())["passed"], 1)

    def test_unknown_case_is_configuration_error(self):
        with contextlib.redirect_stderr(io.StringIO()):
            status = runner.main(["--compiler", *self.compiler, "--case", "typo"])
        self.assertEqual(status, 2)


if __name__ == "__main__":
    unittest.main()

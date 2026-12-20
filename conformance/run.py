#!/usr/bin/env python3
"""Black-box M0 checks. Python stdlib only; never imports compiler internals."""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
HARNESS = '''#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
extern int32_t elyn_main(void);
int main(void) {
    printf("%" PRId32 "\\n", elyn_main());
    return 0;
}
'''


class Failure(Exception):
    pass


def load_cases(manifest: Path) -> list[dict]:
    data = json.loads(manifest.read_text(encoding="utf-8"))
    if data.get("version") != 1 or not isinstance(data.get("cases"), list):
        raise ValueError("Expected a version 1 conformance manifest")
    seen = set()
    for case in data["cases"]:
        name = case.get("id")
        if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9-]+", name) or name in seen:
            raise ValueError(f"Invalid or duplicate case id: {name!r}")
        seen.add(name)
        path = (manifest.parent / case["source"]).resolve()
        if not path.is_relative_to((manifest.parent / "cases").resolve()) or not path.is_file():
            raise ValueError(f"Case source must be an existing file inside cases/: {name}")
        if case.get("kind") not in ("valid", "invalid"):
            raise ValueError(f"Unknown case kind: {name}")
        if case["kind"] == "valid":
            value = case.get("expected")
            if type(value) is not int or not -(2**31) <= value < 2**31:
                raise ValueError(f"Expected signed i32 result: {name}")
        case["path"] = path
    if not data["cases"]:
        raise ValueError("Manifest must contain at least one case")
    return data["cases"]


def command(argv: list[str], timeout: float, stage: str) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=timeout, check=False)
    except subprocess.TimeoutExpired as exc:
        raise Failure(f"{stage}: timed out after {timeout:g}s") from exc
    except OSError as exc:
        raise Failure(f"{stage}: could not launch {argv[0]!r}: {exc}") from exc


def success(argv: list[str], timeout: float, stage: str) -> subprocess.CompletedProcess:
    result = command(argv, timeout, stage)
    if result.returncode != 0:
        raise Failure(f"{stage}: exit {result.returncode}\n{result.stdout}{result.stderr}")
    return result


def artifact(path: Path, stage: str) -> None:
    if not path.is_file() or path.stat().st_size == 0:
        raise Failure(f"{stage}: missing or empty artifact {path.name}")


def run_case(case: dict, compiler: list[str], mode: str, cc: list[str],
             llvm_as: list[str], timeout: float) -> dict:
    name = case["id"]
    checked = command([*compiler, "check", str(case["path"])], timeout, "check")
    if case["kind"] == "invalid":
        if checked.returncode <= 0:
            raise Failure(f"check: invalid program accepted or compiler terminated by signal ({checked.returncode})")
        diagnostic = checked.stdout + checked.stderr
        # Accept filename:line:column and filename(line, column).
        location = re.escape(case["path"].name) + r"(?::[1-9]\d*:[1-9]\d*|\([1-9]\d*,\s*[1-9]\d*\))"
        if not re.search(location, diagnostic):
            raise Failure(f"check: rejection lacks source filename, line and column\n{diagnostic}")
        return {"id": name, "status": "pass", "evidence": "rejected-with-location"}
    if checked.returncode != 0:
        raise Failure(f"check: valid program rejected (exit {checked.returncode})\n{checked.stdout}{checked.stderr}")
    if mode == "check":
        return {"id": name, "status": "pass", "evidence": "accepted-only"}

    with tempfile.TemporaryDirectory(prefix=f"elyn-{name}-") as folder:
        work = Path(folder)
        ir, bitcode, obj = work / "program.ll", work / "program.bc", work / "program.o"
        harness, executable = work / "harness.c", work / "program"
        source = str(case["path"])
        success([*compiler, "build", source, "--emit", "llvm", "-o", str(ir)], timeout, "emit-llvm")
        artifact(ir, "emit-llvm")
        success([*llvm_as, str(ir), "-o", str(bitcode)], timeout, "verify-llvm")
        artifact(bitcode, "verify-llvm")
        success([*compiler, "build", source, "--emit", "obj", "-o", str(obj)], timeout, "emit-obj")
        artifact(obj, "emit-obj")
        harness.write_text(HARNESS, encoding="utf-8")
        success([*cc, str(harness), str(obj), "-o", str(executable)], timeout, "link")
        artifact(executable, "link")
        output = success([str(executable)], timeout, "execute")
        expected = str(case["expected"]) + "\n"
        if output.stdout != expected:
            raise Failure(f"execute: expected {expected!r}, received {output.stdout!r}")
    return {"id": name, "status": "pass", "evidence": "llvm-verified-and-native-executed",
            "expected": case["expected"]}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compiler", nargs="+", required=True, help="Compiler command, e.g. node dist/cli/index.js")
    parser.add_argument("--mode", choices=("check", "native"), default="native")
    parser.add_argument("--cc", nargs="+", default=["cc"])
    parser.add_argument("--llvm-as", nargs="+", default=["llvm-as"])
    parser.add_argument("--manifest", type=Path, default=ROOT / "manifest.json")
    parser.add_argument("--case", action="append", dest="selected", help="Case id; repeat to select several")
    parser.add_argument("--timeout", type=float, default=15)
    parser.add_argument("--report", type=Path, help="Write a JSON report")
    args = parser.parse_args(argv)
    try:
        if args.timeout <= 0:
            raise ValueError("--timeout must be positive")
        cases = load_cases(args.manifest.resolve())
        if args.selected:
            missing = set(args.selected) - {case["id"] for case in cases}
            if missing:
                raise ValueError(f"Unknown case ids: {', '.join(sorted(missing))}")
            cases = [case for case in cases if case["id"] in args.selected]
        required = [args.compiler]
        if args.mode == "native" and any(case["kind"] == "valid" for case in cases):
            required.extend([args.cc, args.llvm_as])
        for tool in required:
            if not shutil.which(tool[0]):
                raise ValueError(f"Required tool unavailable: {tool[0]}")
    except (ValueError, OSError, KeyError, TypeError) as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2
    results = []
    for case in cases:
        try:
            result = run_case(case, args.compiler, args.mode, args.cc, args.llvm_as, args.timeout)
        except Failure as exc:
            result = {"id": case["id"], "status": "fail", "detail": str(exc)}
        results.append(result)
        print(f"{result['status'].upper()} {result['id']}")
        if result["status"] == "fail":
            print(result["detail"])
    failures = sum(result["status"] == "fail" for result in results)
    report = {"suite": "ELYN M0 conformance", "mode": args.mode,
              "compiler": args.compiler, "cc": args.cc, "llvm_as": args.llvm_as,
              "passed": len(results) - failures, "failed": failures, "results": results}
    if args.report:
        try:
            args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        except OSError as exc:
            print(f"Could not write report: {exc}", file=sys.stderr)
            return 2
    print(f"{report['passed']}/{len(results)} passed (mode={args.mode})")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

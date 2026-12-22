#!/usr/bin/env python3
"""Independent black-box acceptance using Python stdlib only."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[1]


class Failure(Exception):
    pass


def source_file(root: Path, value: object) -> Path:
    if not isinstance(value, str):
        raise ValueError("Fixture paths must be strings")
    path = (root / value).resolve()
    if not path.is_relative_to(root.resolve()) or not path.is_file():
        raise ValueError(f"Fixture must be an existing file inside the manifest directory: {value}")
    return path


def load_cases(manifest: Path) -> list[dict]:
    data = json.loads(manifest.read_text(encoding="utf-8"))
    if data.get("version") != 1 or not isinstance(data.get("cases"), list) or not data["cases"]:
        raise ValueError("Expected a nonempty version 1 manifest")
    result, seen = [], set()
    for original in data["cases"]:
        if not isinstance(original, dict):
            raise ValueError("Each case must be an object")
        case = dict(original)
        name = case.get("id")
        if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9-]+", name) or name in seen:
            raise ValueError(f"Invalid or duplicate case id: {name!r}")
        seen.add(name)
        case["path"] = source_file(manifest.parent, case.get("source"))
        if case.get("kind") not in ("valid", "invalid"):
            raise ValueError(f"Invalid case kind: {name}")
        if case["kind"] == "valid":
            value = case.get("expected")
            if type(value) is not int or not -(2**31) <= value < 2**31:
                raise ValueError(f"Expected signed i32 result: {name}")
            case["harness_path"] = source_file(manifest.parent, case.get("harness", "support/main.c"))
            helpers = case.get("helpers", [])
            if not isinstance(helpers, list):
                raise ValueError(f"Helpers must be a list: {name}")
            case["helper_paths"] = [source_file(manifest.parent, item) for item in helpers]
            for key, default in (("exports", ["elyn_main"]), ("imports", [])):
                names = case.get(key, default)
                if not isinstance(names, list) or any(not isinstance(item, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", item) for item in names):
                    raise ValueError(f"Invalid {key}: {name}")
                if len(names) != len(set(names)):
                    raise ValueError(f"Duplicate {key}: {name}")
                case[key] = names
        else:
            diagnostic = case.get("diagnostic", ".+")
            if not isinstance(diagnostic, str):
                raise ValueError(f"Invalid diagnostic pattern: {name}")
            re.compile(diagnostic)
        result.append(case)
    return result


def command(argv: list[str], timeout: float, stage: str, env: dict) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=timeout, check=False, env=env)
    except subprocess.TimeoutExpired as exc:
        raise Failure(f"{stage}: timed out after {timeout:g}s") from exc
    except OSError as exc:
        raise Failure(f"{stage}: could not launch {argv[0]!r}: {exc}") from exc


def success(argv: list[str], timeout: float, stage: str, env: dict) -> subprocess.CompletedProcess:
    result = command(argv, timeout, stage, env)
    if result.returncode != 0:
        raise Failure(f"{stage}: exit {result.returncode}\n{result.stdout}{result.stderr}")
    return result


def artifact(path: Path, stage: str) -> None:
    if not path.is_file() or path.stat().st_size == 0:
        raise Failure(f"{stage}: missing or empty artifact {path.name}")


def symbols(text: str, kinds: set[str]) -> set[str]:
    return {parts[-1] for line in text.splitlines() if len(parts := line.split()) >= 2 and parts[-2] in kinds}


def run_case(case: dict, compiler: list[str], mode: str, tools: dict[str, str],
             timeout: float, env: dict, artifacts: Path | None = None) -> dict:
    checked = command([*compiler, "check", str(case["path"])], timeout, "check", env)
    if case["kind"] == "invalid":
        location = re.escape(case["path"].name) + r":[1-9]\d*:[1-9]\d*: error:"
        text = checked.stdout + checked.stderr
        if checked.returncode <= 0 or not re.search(location, text):
            raise Failure(f"check: invalid program must be rejected with filename:line:column\n{text}")
        if not re.search(case.get("diagnostic", ".+"), text):
            raise Failure(f"check: wrong diagnostic\n{text}")
        return {"id": case["id"], "status": "pass", "evidence": "rejected-with-location"}
    if checked.returncode != 0:
        raise Failure(f"check: valid program rejected\n{checked.stdout}{checked.stderr}")
    if mode == "check":
        return {"id": case["id"], "status": "pass", "evidence": "accepted-only"}

    levels = []
    with tempfile.TemporaryDirectory(prefix=f"elyn m1 {case['id']} ") as folder:
        work = Path(folder)
        try:
            ir, bc, cli_obj = work / "program.ll", work / "program.bc", work / "cli.o"
            source = str(case["path"])
            success([*compiler, "build", source, "--emit", "llvm", "-o", str(ir)], timeout, "emit-llvm", env)
            artifact(ir, "emit-llvm")
            success([tools["llvm-as"], str(ir), "-o", str(bc)], timeout, "assemble", env)
            artifact(bc, "assemble")
            success([tools["opt"], "-passes=verify", "-disable-output", str(bc)], timeout, "verify", env)
            success([*compiler, "build", source, "--emit", "obj", "-o", str(cli_obj)], timeout, "emit-object", env)
            artifact(cli_obj, "emit-object")
            for level in ("O0", "O2"):
                level_dir = work / level
                level_dir.mkdir()
                optimized, obj = level_dir / "program.bc", level_dir / "program.o"
                exe = level_dir / ("program.exe" if os.name == "nt" else "program")
                success([tools["opt"], f"-passes=default<{level}>", str(bc), "-o", str(optimized)], timeout, f"{level} optimize", env)
                success([tools["opt"], "-passes=verify", "-disable-output", str(optimized)], timeout, f"{level} verify", env)
                success([tools["llc"], f"-O={level[1]}", "-filetype=obj", "-relocation-model=pic",
                         str(optimized), "-o", str(obj)], timeout, f"{level} codegen", env)
                artifact(obj, f"{level} codegen")
                defined = success([tools["llvm-nm"], "--defined-only", "--extern-only", str(obj)], timeout, "exports", env).stdout
                undefined = success([tools["llvm-nm"], "--undefined-only", str(obj)], timeout, "imports", env).stdout
                if symbols(defined, {"T", "W"}) != set(case["exports"]):
                    raise Failure(f"{level} exports: expected {case['exports']!r}, got\n{defined}")
                if symbols(undefined, {"U", "w"}) != set(case["imports"]):
                    raise Failure(f"{level} imports: expected {case['imports']!r}, got\n{undefined}")
                sources = [str(case["harness_path"]), *(str(path) for path in case["helper_paths"])]
                success([tools["clang"], "-std=c11", "-Wall", "-Wextra", "-Werror", f"-{level}",
                         *sources, str(obj), "-o", str(exe)], timeout, f"{level} C link", env)
                artifact(exe, f"{level} C link")
                evidence = {"optimization": level, "verified": True, "linked": True, "executed": False}
                if mode == "native":
                    output = success([str(exe)], timeout, f"{level} execute",
                                     {**env, "PATH": "", "NODE_OPTIONS": ""}).stdout
                    if output != f"{case['expected']}\n":
                        raise Failure(f"{level} execute: expected {case['expected']!r} plus newline, got {output!r}")
                    evidence.update(executed=True, output=output)
                levels.append(evidence)
        finally:
            if artifacts is not None:
                shutil.copytree(work, artifacts / case["id"], dirs_exist_ok=True)
    return {"id": case["id"], "status": "pass", "expected": case["expected"],
            "evidence": "llvm-verified-and-native-executed" if mode == "native" else "llvm-verified-and-linked",
            "levels": levels}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compiler", nargs="+", required=True)
    parser.add_argument("--manifest", type=Path, default=ROOT / "manifest.json")
    parser.add_argument("--mode", choices=("check", "codegen", "native"), default="native")
    parser.add_argument("--llvm-bin", type=Path, default=os.environ.get("ELYN_LLVM_BIN"))
    parser.add_argument("--case", action="append", dest="selected")
    parser.add_argument("--timeout", type=float, default=30)
    parser.add_argument("--artifacts", type=Path)
    parser.add_argument("--report", type=Path)
    args = parser.parse_args(argv)
    env, tools = dict(os.environ), {}
    try:
        if args.timeout <= 0:
            raise ValueError("--timeout must be positive")
        cases = load_cases(args.manifest.resolve())
        if args.selected:
            missing = set(args.selected) - {case["id"] for case in cases}
            if missing:
                raise ValueError(f"Unknown case ids: {', '.join(sorted(missing))}")
            cases = [case for case in cases if case["id"] in args.selected]
        if not shutil.which(args.compiler[0]):
            raise ValueError(f"Compiler command unavailable: {args.compiler[0]}")
        if args.mode != "check" and any(case["kind"] == "valid" for case in cases):
            llvm_bin = args.llvm_bin
            if llvm_bin is None and os.name == "nt":
                llvm_bin = REPO / ".tools/clang+llvm-21.1.8-x86_64-pc-windows-msvc/bin"
            if llvm_bin is None:
                raise ValueError("Set ELYN_LLVM_BIN or pass --llvm-bin for native/codegen mode")
            llvm_bin = llvm_bin.resolve()
            env["ELYN_LLVM_BIN"] = str(llvm_bin)
            for name in ("llvm-as", "opt", "llc", "clang", "llvm-nm"):
                executable = llvm_bin / (name + (".exe" if os.name == "nt" else ""))
                if not shutil.which(str(executable)):
                    raise ValueError(f"Required LLVM tool unavailable: {executable}")
                tools[name] = str(executable)
        if args.artifacts:
            args.artifacts.mkdir(parents=True, exist_ok=True)
    except (ValueError, OSError, KeyError, TypeError, re.error) as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2
    results = []
    for case in cases:
        try:
            result = run_case(case, args.compiler, args.mode, tools, args.timeout, env, args.artifacts)
        except (Failure, OSError) as exc:
            result = {"id": case["id"], "status": "fail", "detail": str(exc)}
        results.append(result)
        print(f"{result['status'].upper()} {result['id']}")
        if result["status"] == "fail":
            print(result["detail"])
        elif "levels" in result:
            for level in result["levels"]:
                if level["executed"]:
                    print(f"  {level['optimization']} output: {level['output'].strip()}")
    failures = sum(result["status"] == "fail" for result in results)
    suite = {REPO / "conformance/m2": "M2", REPO / "conformance/m3": "M3"}.get(args.manifest.resolve().parent, "M1")
    report = {"suite": f"ELYN {suite} independent acceptance", "mode": args.mode,
              "platform": sys.platform, "compiler": args.compiler, "tools": tools,
              "passed": len(results) - failures, "failed": failures, "results": results}
    if args.report:
        try:
            args.report.parent.mkdir(parents=True, exist_ok=True)
            args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        except OSError as exc:
            print(f"Could not write report: {exc}", file=sys.stderr)
            return 2
    print(f"{report['passed']}/{len(results)} passed ({suite} mode={args.mode})")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

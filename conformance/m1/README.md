# Independent M1 conformance

Experimental ELYN, created by Ali Raed. This corpus has 42 cases: 19 valid and
23 invalid. `run.py` uses Python stdlib and the external CLI/LLVM/C toolchain;
it never imports the compiler or computes expected arithmetic with it.

Valid programs are checked, emitted as LLVM, assembled and verified, and
built through the object CLI. At both O0 and O2 they are optimized, verified
again, lowered with the matching backend level, checked for exact public and
undefined symbol sets, linked with independent C fixtures, and executed with
exact expected signed output. Invalid programs must fail with filename, line,
column and the expected diagnostic category. Modes `check` and `codegen` are
explicitly limited and never classified as native execution.

The cases include forward/nested/zero-argument calls, independent local scopes,
C calls in both directions, eight-argument ABI handling, foreign side-effect
order, unused initializer effects, wrapping/precision, signed C round trips,
reserved symbols, wrong signatures/arguments, scope leaks and recursion cycles.
The original M0 corpus under `conformance/cases/` is unchanged.

After [toolchain setup](../../docs/toolchain.md), from the repository root:

```text
npm run test:m1
python -m unittest discover -s conformance/m1/tests -v
```

The runner's 11 self-tests exercise failure/report/configuration contracts;
they are not counted as compiler conformance results. Native mode executes
19 valid programs at two optimization levels, while the other 23 cases test
rejection. Use `--case evaluation-order` (repeatable) to select a case; unknown
IDs are configuration errors. `--timeout` bounds each command to 30 seconds
by default. `--artifacts DIRECTORY` retains generated files per case. JSON
reports record tools, mode, actual level outputs and failure details.

The same runner drives the four public examples through their separate
[manifest and reproduction guide](../../examples/m1/README.md). Exit statuses
are 0 for all passing cases, 1 for failures, and 2 for configuration/report
errors. Missing tools or blocked execution never become successful skips.

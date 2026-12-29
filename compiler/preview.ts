import type { Expression, Statement } from "./ast.js";
import { DiagnosticError, type Position } from "./diagnostics.js";
import type { CheckedProgram } from "./semantic.js";
import { isInteger, widths } from "./types.js";

// A bounded, integer-only AST evaluator for editing. No memory, files or foreign calls.
export function preview(program: CheckedProgram): string {
  let remaining = 1_000_000;
  let output = "";
  function fail(position: Position, message: string): never {
    throw new DiagnosticError(program.filename, position, "preview: " + message);
  }
  function step(position: Position): void {
    if (--remaining < 0) fail(position, "step limit reached");
  }
  function bits(e: Expression): number {
    const type = program.types.get(e)!;
    if (!isInteger(type)) return fail(e.position, "pointers require a native build");
    return widths[type];
  }
  function call(name: string, args: bigint[], position: Position, depth: number): bigint {
    const fn = program.signatures.get(name)!;
    if (fn.kind === "extern") return fail(position, `extern function '${name}' needs a native provider`);
    if (depth > 100) return fail(position, "call depth limit reached");
    const locals = new Map(fn.parameters.map((p, i) => [p.name, args[i]!]));
    function evaluate(e: Expression): bigint {
      step(e.position);
      const n = bits(e);
      const result = compute(e);
      return program.types.get(e) === "i32" ? BigInt.asIntN(n, result) : BigInt.asUintN(n, result);
    }
    function compute(e: Expression): bigint {
      switch (e.kind) {
        case "integer": return e.value;
        case "reference": return locals.get(e.name)!;
        case "index": return fail(e.position, "memory access requires a native build");
        case "call": return call(e.name, e.arguments.map(evaluate), e.position, depth + 1);
        case "cast": return evaluate(e.operand);
        case "negate": return -evaluate(e.operand);
        case "not": return BigInt(!evaluate(e.operand));
        case "complement": return ~evaluate(e.operand);
        case "binary": {
          const a = evaluate(e.left);
          if (e.operator === "&&") return BigInt(Boolean(a) && Boolean(evaluate(e.right)));
          if (e.operator === "||") return BigInt(Boolean(a) || Boolean(evaluate(e.right)));
          const b = evaluate(e.right);
          switch (e.operator) {
            case "+": return a + b;
            case "-": return a - b;
            case "*": return a * b;
            case "&": return a & b;
            case "|": return a | b;
            case "^": return a ^ b;
            case "==": return BigInt(a === b);
            case "!=": return BigInt(a !== b);
            case "<": return BigInt(a < b);
            case "<=": return BigInt(a <= b);
            case ">": return BigInt(a > b);
            case ">=": return BigInt(a >= b);
            case "<<": return a << (b & BigInt(bits(e) - 1));
            case ">>": return a >> (b & BigInt(bits(e) - 1));
            case ">>>": return BigInt.asUintN(bits(e), a) >> (b & BigInt(bits(e) - 1));
          }
        }
      }
    }
    function block(statements: readonly Statement[]): bigint | undefined {
      for (const s of statements) {
        step(s.position);
        switch (s.kind) {
          case "let": case "var": locals.set(s.name, evaluate(s.initializer)); break;
          case "assign": locals.set(s.name, evaluate(s.expression)); break;
          case "store": return fail(s.position, "memory access requires a native build");
          case "discard": evaluate(s.expression); break;
          case "return": return evaluate(s.expression);
          case "println": {
            const text = typeof s.value === "string" ? s.value : evaluate(s.value).toString();
            if (output.length + text.length + 1 > 1_000_000) fail(s.position, "output limit reached");
            output += text + "\n";
            break;
          }
          case "if": case "unsafe": {
            const result = block(s.kind === "unsafe" ? s.body : evaluate(s.condition) ? s.then : s.otherwise);
            if (result !== undefined) return result;
            break;
          }
          case "while":
            while (evaluate(s.condition)) {
              const result = block(s.body);
              if (result !== undefined) return result;
            }
            break;
        }
      }
      return undefined;
    }
    return block(fn.statements)!;
  }
  const value = call("main", [], program.position, 0);
  return output || value.toString() + "\n";
}

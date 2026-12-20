import { lex } from "./lexer.js";
import { parse } from "./parser.js";
import { analyze, type CheckedProgram } from "./semantic.js";
import { emitLLVM } from "./llvm.js";
import { resolveTarget, type TargetName } from "./targets.js";

export interface CompileOptions { readonly target?: TargetName }

export function check(source: string, filename = "<input>"): CheckedProgram {
  return analyze(parse(lex(source, filename), filename), filename);
}

export function compile(source: string, filename = "<input>", options: CompileOptions = {}): string {
  return emitLLVM(check(source, filename), resolveTarget(options.target));
}

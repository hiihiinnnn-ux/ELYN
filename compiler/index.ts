import { lex } from "./lexer.js";
import { parse } from "./parser.js";
import { analyze, type CheckedProgram } from "./semantic.js";
import { emitLLVM } from "./llvm.js";

export function check(source: string, filename = "<input>"): CheckedProgram {
  return analyze(parse(lex(source, filename), filename), filename);
}

export function compile(source: string, filename = "<input>"): string {
  return emitLLVM(check(source, filename));
}

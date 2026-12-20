import type { Expression } from "./ast.js";
import { linkerSymbol, type CheckedProgram } from "./semantic.js";
import { resolveTarget, type TargetConfig } from "./targets.js";

export function emitLLVM(program: CheckedProgram, target: TargetConfig = resolveTarget()): string {
  const lines = ["; ELYN M1 - experimental native compiler by Ali Raed"];
  if (target.dataLayout) lines.push(`target datalayout = "${target.dataLayout}"`);
  if (target.triple) lines.push(`target triple = "${target.triple}"`);
  for (const declaration of program.functions) {
    if (declaration.kind === "extern") {
      lines.push(`declare ccc i32 @${linkerSymbol(declaration)}(${declaration.parameters.map(() => "i32").join(", ")})${target.attributes}`);
    }
  }
  for (const declaration of program.functions) {
    if (declaration.kind === "extern") continue;
    const linkage = declaration.exported || declaration.name === "main" ? "" : "internal ";
    const parameters = declaration.parameters.map((_, index) => `i32 %p${index}`).join(", ");
    lines.push(`define ${linkage}ccc i32 @${linkerSymbol(declaration)}(${parameters})${target.attributes} {`, "entry:");
    const locals = new Map(declaration.parameters.map((parameter, index) => [parameter.name, `%p${index}`]));
    let nextRegister = 0;
    function instruction(text: string): string {
      const register = `%v${nextRegister++}`;
      lines.push(`  ${register} = ${text}`);
      return register;
    }
    function expression(value: Expression): string {
      switch (value.kind) {
        case "integer": return BigInt.asIntN(32, value.value).toString();
        case "reference": {
          const local = locals.get(value.name);
          if (local === undefined) throw new Error("internal compiler error: unchecked local");
          return local;
        }
        case "negate": return instruction(`sub i32 0, ${expression(value.operand)}`);
        case "binary": {
          const left = expression(value.left);
          const right = expression(value.right);
          const opcode = { "+": "add", "-": "sub", "*": "mul" }[value.operator];
          // No nsw/nuw: every i32 arithmetic operation wraps modulo 2^32.
          return instruction(`${opcode} i32 ${left}, ${right}`);
        }
        case "call": {
          // Array.map evaluates arguments left to right; instructions precede the call.
          const args = value.arguments.map(argument => `i32 ${expression(argument)}`);
          const callee = program.signatures.get(value.name);
          if (!callee) throw new Error("internal compiler error: unchecked call");
          return instruction(`call ccc i32 @${linkerSymbol(callee)}(${args.join(", ")})`);
        }
      }
    }
    for (const statement of declaration.statements) {
      if (statement.kind === "let") locals.set(statement.name, expression(statement.initializer));
      else lines.push(`  ret i32 ${expression(statement.expression)}`);
    }
    lines.push("}");
  }
  lines.push("");
  return lines.join("\n");
}

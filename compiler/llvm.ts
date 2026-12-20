import type { Expression } from "./ast.js";
import type { CheckedProgram } from "./semantic.js";

export function emitLLVM(program: CheckedProgram): string {
  const lines = ["; ELYN M0 - experimental native compiler by Ali Raed", "define ccc i32 @elyn_main() {", "entry:"];
  const locals = new Map<string, string>();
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
        // No nsw/nuw flags: LLVM integer operations wrap modulo 2^32.
        return instruction(`${opcode} i32 ${left}, ${right}`);
      }
    }
  }
  for (const statement of program.statements) {
    if (statement.kind === "let") locals.set(statement.name, expression(statement.initializer));
    else lines.push(`  ret i32 ${expression(statement.expression)}`);
  }
  lines.push("}", "");
  return lines.join("\n");
}

import type { Expression, Statement } from "./ast.js";
import { linkerSymbol, type CheckedProgram } from "./semantic.js";
import { resolveTarget, type TargetConfig } from "./targets.js";

export function emitLLVM(program: CheckedProgram, target: TargetConfig = resolveTarget()): string {
  const lines = ["; ELYN M2 - experimental native compiler by Ali Raed"];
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
    type Local = { value: string; mutable: boolean };
    const locals = new Map<string, Local>(declaration.parameters.map((parameter, index) =>
      [parameter.name, { value: `%p${index}`, mutable: false }]));
    const entry = lines.length;
    const slots: string[] = [];
    let nextRegister = 0;
    let nextLabel = 0;
    let block = "entry";
    function label(name: string): void {
      block = name;
      lines.push(`${name}:`);
    }
    function jump(destination: string): void {
      lines.push(`  br label %${destination}`);
    }
    function branch(value: string, yes: string, no: string): void {
      const condition = instruction(`icmp ne i32 ${value}, 0`);
      lines.push(`  br i1 ${condition}, label %${yes}, label %${no}`);
    }
    function instruction(text: string): string {
      const register = `%v${nextRegister++}`;
      lines.push(`  ${register} = ${text}`);
      return register;
    }
    function compare(predicate: string, left: string, right: string): string {
      const result = instruction(`icmp ${predicate} i32 ${left}, ${right}`);
      return instruction(`zext i1 ${result} to i32`);
    }
    function logical(and: boolean, left: string, rhs: Expression): string {
      const from = block;
      const right = `rhs${nextLabel++}`, done = `logic${nextLabel++}`;
      branch(left, and ? right : done, and ? done : right);
      label(right);
      const result = compare("ne", expression(rhs), "0");
      // A nested logical operand can change the predecessor of the join.
      const evaluated = block;
      jump(done);
      label(done);
      return instruction(`phi i32 [ ${and ? 0 : 1}, %${from} ], [ ${result}, %${evaluated} ]`);
    }
    function expression(value: Expression): string {
      switch (value.kind) {
        case "integer": return BigInt.asIntN(32, value.value).toString();
        case "reference": {
          const local = locals.get(value.name);
          if (local === undefined) throw new Error("internal compiler error: unchecked local");
          return local.mutable ? instruction(`load i32, ptr ${local.value}, align 4`) : local.value;
        }
        case "negate": return instruction(`sub i32 0, ${expression(value.operand)}`);
        case "complement": return instruction(`xor i32 ${expression(value.operand)}, -1`);
        case "not": return compare("eq", expression(value.operand), "0");
        case "binary": {
          const op = value.operator;
          const left = expression(value.left);
          if (op === "&&" || op === "||") return logical(op === "&&", left, value.right);
          const right = expression(value.right);
          if (op === "<<" || op === ">>" || op === ">>>") {
            // LLVM shifts by >= 32 are poison. ELYN always uses the low five bits.
            const count = instruction(`and i32 ${right}, 31`);
            const shift = { "<<": "shl", ">>": "ashr", ">>>": "lshr" }[op];
            return instruction(`${shift} i32 ${left}, ${count}`);
          }
          if (op === "==" || op === "!=" || op === "<" || op === ">" || op === "<=" || op === ">=") {
            const predicate = { "==": "eq", "!=": "ne", "<": "slt", ">": "sgt", "<=": "sle", ">=": "sge" }[op];
            return compare(predicate, left, right);
          }
          const opcode = { "+": "add", "-": "sub", "*": "mul", "&": "and", "|": "or", "^": "xor" }[op];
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
    // True means the current path is terminated, so no outgoing edge is needed.
    function emitBlock(statements: readonly Statement[]): boolean {
      const names: string[] = [];
      let terminated = false;
      for (const statement of statements) {
        switch (statement.kind) {
          case "let": case "var": {
            const initial = expression(statement.initializer);
            names.push(statement.name);
            if (statement.kind === "var") {
              const slot = `%slot${slots.length}`;
              slots.push(`  ${slot} = alloca i32, align 4`);
              lines.push(`  store i32 ${initial}, ptr ${slot}, align 4`);
              locals.set(statement.name, { value: slot, mutable: true });
            } else {
              locals.set(statement.name, { value: initial, mutable: false });
            }
            break;
          }
          case "assign": {
            const local = locals.get(statement.name);
            if (!local?.mutable) throw new Error("internal compiler error: unchecked assignment");
            lines.push(`  store i32 ${expression(statement.expression)}, ptr ${local.value}, align 4`);
            break;
          }
          case "discard":
            expression(statement.expression);
            break;
          case "return":
            lines.push(`  ret i32 ${expression(statement.expression)}`);
            terminated = true;
            break;
          case "if": {
            const id = nextLabel++;
            const yes = `then${id}`, no = `else${id}`, done = `end${id}`;
            branch(expression(statement.condition), yes, no);
            label(yes);
            const thenReturns = emitBlock(statement.then);
            if (!thenReturns) jump(done);
            label(no);
            const elseReturns = emitBlock(statement.otherwise);
            if (!elseReturns) jump(done);
            terminated = thenReturns && elseReturns;
            if (!terminated) label(done);
            break;
          }
          case "while": {
            const id = nextLabel++;
            const test = `test${id}`, loop = `loop${id}`, done = `exit${id}`;
            jump(test);
            label(test);
            branch(expression(statement.condition), loop, done);
            label(loop);
            if (!emitBlock(statement.body)) jump(test);
            label(done);
            break;
          }
        }
      }
      for (const name of names) locals.delete(name);
      return terminated;
    }
    emitBlock(declaration.statements);
    // Allocate every mutable local once per invocation, even in nested loops.
    if (slots.length) lines.splice(entry, 0, slots.join("\n"));
    lines.push("}");
  }
  lines.push("");
  return lines.join("\n");
}

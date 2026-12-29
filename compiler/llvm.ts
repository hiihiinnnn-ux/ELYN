import type { Expression, Index, Statement } from "./ast.js";
import { DiagnosticError } from "./diagnostics.js";
import { linkerSymbol, type CheckedProgram } from "./semantic.js";
import { resolveTarget, type TargetConfig } from "./targets.js";
import { isInteger, widths } from "./types.js";

function llvm(type: string): string {
  return isInteger(type) ? "i" + widths[type] : "ptr";
}

export function emitLLVM(program: CheckedProgram, target: TargetConfig = resolveTarget()): string {
  const lines = ["; ELYN M4 - experimental native compiler by Ali Raed"];
  const outputHooks = new Set<string>();
  const strings: string[] = [];
  // Clang extends narrow unsigned arguments and results on x86 SysV.
  const sysv = target.name === "i686-none-elf" || process.platform !== "win32";
  const extend = (type: string) => sysv && (type === "u8" || type === "u16");
  const resultType = (type: string) => (extend(type) ? "zeroext " : "") + llvm(type);
  const paramType = (type: string) => llvm(type) + (extend(type) ? " zeroext" : "");
  const typeOf = (e: Expression) => program.types.get(e)!;
  const ir = (e: Expression) => llvm(typeOf(e));
  function width(e: Expression): number {
    const type = typeOf(e);
    if (!isInteger(type)) throw new Error("internal compiler error: expected integer");
    return widths[type];
  }
  if (target.dataLayout) lines.push(`target datalayout = "${target.dataLayout}"`);
  if (target.triple) lines.push(`target triple = "${target.triple}"`);
  for (const declaration of program.functions) {
    if (declaration.kind === "extern") {
      lines.push(`declare ccc ${resultType(declaration.returnType.name)} @${linkerSymbol(declaration)}(${declaration.parameters.map(p => paramType(p.type.name)).join(", ")})${target.attributes}`);
    }
  }
  for (const declaration of program.functions) {
    if (declaration.kind === "extern") continue;
    const linkage = declaration.exported || declaration.name === "main" ? "" : "internal ";
    const parameters = declaration.parameters.map((p, index) => `${paramType(p.type.name)} %p${index}`).join(", ");
    lines.push(`define ${linkage}ccc ${resultType(declaration.returnType.name)} @${linkerSymbol(declaration)}(${parameters})${target.attributes} {`, "entry:");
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
    function branch(type: string, value: string, yes: string, no: string): void {
      const condition = instruction(`icmp ne ${type} ${value}, 0`);
      lines.push(`  br i1 ${condition}, label %${yes}, label %${no}`);
    }
    function instruction(text: string): string {
      const register = `%v${nextRegister++}`;
      lines.push(`  ${register} = ${text}`);
      return register;
    }
    function compare(predicate: string, type: string, left: string, right: string): string {
      const result = instruction(`icmp ${predicate} ${type} ${left}, ${right}`);
      return instruction(`zext i1 ${result} to i32`);
    }
    function logical(and: boolean, type: string, left: string, rhs: Expression): string {
      const from = block;
      const right = `rhs${nextLabel++}`, done = `logic${nextLabel++}`;
      branch(type, left, and ? right : done, and ? done : right);
      label(right);
      const result = compare("ne", ir(rhs), expression(rhs), "0");
      // A nested logical operand can change the predecessor of the join.
      const evaluated = block;
      jump(done);
      label(done);
      return instruction(`phi i32 [ ${and ? 0 : 1}, %${from} ], [ ${result}, %${evaluated} ]`);
    }
    function readLocal(name: string, type: string): string {
      const local = locals.get(name);
      if (!local) throw new Error("internal compiler error: unchecked local");
      return local.mutable ? instruction(`load ${type}, ptr ${local.value}`) : local.value;
    }
    function address(e: Index): string {
      const base = readLocal(e.name, "ptr");
      const offset = expression(e.index);
      // GEP sign-extends narrower indices. Preserve the full u32 on x64.
      const index = target.name === "host" ? "i64 " + instruction(`zext i32 ${offset} to i64`) : "i32 " + offset;
      return instruction(`getelementptr ${ir(e)}, ptr ${base}, ${index}`);
    }
    function expression(value: Expression): string {
      const type = ir(value);
      switch (value.kind) {
        case "integer": return BigInt.asIntN(width(value), value.value).toString();
        case "reference": return readLocal(value.name, type);
        case "index": return instruction(`load volatile ${type}, ptr ${address(value)}, align 1`);
        case "cast": {
          const from = value.operand;
          const operand = expression(from);
          if (ir(from) === type) return operand;
          const op = width(from) > width(value) ? "trunc" : typeOf(from) === "i32" ? "sext" : "zext";
          return instruction(`${op} ${ir(from)} ${operand} to ${type}`);
        }
        case "negate": return instruction(`sub ${type} 0, ${expression(value.operand)}`);
        case "complement": return instruction(`xor ${type} ${expression(value.operand)}, -1`);
        case "not": return compare("eq", ir(value.operand), expression(value.operand), "0");
        case "binary": {
          const op = value.operator;
          const left = expression(value.left);
          if (op === "&&" || op === "||") return logical(op === "&&", ir(value.left), left, value.right);
          const right = expression(value.right);
          if (op === "<<" || op === ">>" || op === ">>>") {
            // Keep shift counts below the operand width to avoid poison.
            const count = instruction(`and ${type} ${right}, ${width(value) - 1}`);
            const shift = { "<<": "shl", ">>": typeOf(value) === "i32" ? "ashr" : "lshr", ">>>": "lshr" }[op];
            return instruction(`${shift} ${type} ${left}, ${count}`);
          }
          if (op === "==" || op === "!=" || op === "<" || op === ">" || op === "<=" || op === ">=") {
            const predicate = { "==": "eq", "!=": "ne", "<": "slt", ">": "sgt", "<=": "sle", ">=": "sge" }[op];
            const relation = typeOf(value.left) === "i32" ? predicate : predicate.replace(/^s/, "u");
            return compare(relation, ir(value.left), left, right);
          }
          const opcode = { "+": "add", "-": "sub", "*": "mul", "&": "and", "|": "or", "^": "xor" }[op];
          // No nsw/nuw: arithmetic wraps at the operand width.
          return instruction(`${opcode} ${type} ${left}, ${right}`);
        }
        case "call": {
          // Array.map evaluates arguments left to right; instructions precede the call.
          const args = value.arguments.map(argument => `${paramType(typeOf(argument))} ${expression(argument)}`);
          const callee = program.signatures.get(value.name);
          if (!callee) throw new Error("internal compiler error: unchecked call");
          return instruction(`call ccc ${resultType(typeOf(value))} @${linkerSymbol(callee)}(${args.join(", ")})`);
        }
      }
    }
    // True means the current path is terminated, so no outgoing edge is needed.
    function emitBlock(statements: readonly Statement[]): boolean {
      const names: string[] = [];
      let terminated = false;
      for (const statement of statements) {
        switch (statement.kind) {
          case "println": {
            if (target.name !== "host") {
              throw new DiagnosticError(program.filename, statement.position, "println requires the host target");
            }
            const value = statement.value;
            if (typeof value === "string") {
              const bytes = Buffer.from(value, "utf8");
              const name = "@.text." + strings.length;
              const escaped = Array.from(bytes, b => "\\" + b.toString(16).padStart(2, "0")).join("");
              strings.push(name + " = private unnamed_addr constant [" + (bytes.length + 1) + ' x i8] c"' + escaped + '\\00"');
              outputHooks.add("declare ccc void @__elyn_print_text(ptr, i32)");
              lines.push("  call ccc void @__elyn_print_text(ptr " + name + ", i32 " + bytes.length + ")");
            } else if (typeOf(value) === "i32") {
              outputHooks.add("declare ccc void @__elyn_print_i32(i32)");
              lines.push("  call ccc void @__elyn_print_i32(i32 " + expression(value) + ")");
            } else {
              outputHooks.add("declare ccc void @__elyn_print_u64(i64)");
              const operand = expression(value);
              const wide = width(value) === 64 ? operand : instruction("zext " + ir(value) + " " + operand + " to i64");
              lines.push("  call ccc void @__elyn_print_u64(i64 " + wide + ")");
            }
            break;
          }
          case "let": case "var": {
            const type = ir(statement.initializer);
            const initial = expression(statement.initializer);
            names.push(statement.name);
            if (statement.kind === "var") {
              const slot = `%slot${slots.length}`;
              slots.push(`  ${slot} = alloca ${type}`);
              lines.push(`  store ${type} ${initial}, ptr ${slot}`);
              locals.set(statement.name, { value: slot, mutable: true });
            } else {
              locals.set(statement.name, { value: initial, mutable: false });
            }
            break;
          }
          case "assign": {
            const local = locals.get(statement.name);
            if (!local?.mutable) throw new Error("internal compiler error: unchecked assignment");
            lines.push(`  store ${ir(statement.expression)} ${expression(statement.expression)}, ptr ${local.value}`);
            break;
          }
          case "unsafe":
            terminated = emitBlock(statement.body);
            break;
          case "store": {
            const destination = address(statement.target);
            const source = expression(statement.expression);
            lines.push(`  store volatile ${ir(statement.target)} ${source}, ptr ${destination}, align 1`);
            break;
          }
          case "discard":
            expression(statement.expression);
            break;
          case "return":
            lines.push(`  ret ${ir(statement.expression)} ${expression(statement.expression)}`);
            terminated = true;
            break;
          case "if": {
            const id = nextLabel++;
            const yes = `then${id}`, no = `else${id}`, done = `end${id}`;
            branch(ir(statement.condition), expression(statement.condition), yes, no);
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
            branch(ir(statement.condition), expression(statement.condition), loop, done);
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
  return lines.concat(strings, [...outputHooks], "").join("\n");
}

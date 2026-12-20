import type { Expression, Program, TypeName } from "./ast.js";
import { DiagnosticError } from "./diagnostics.js";

// The branded result makes the emission boundary explicit: only checked programs enter it.
declare const checked: unique symbol;
export type CheckedProgram = Program & { readonly [checked]: true };

export function analyze(program: Program, filename: string): CheckedProgram {
  const locals = new Set<string>();
  function checkType(type: TypeName): void {
    if (type.name !== "i32") {
      throw new DiagnosticError(filename, type.position, `unsupported type '${type.name}'; M0 supports only i32`);
    }
  }
  function checkExpression(expression: Expression): void {
    switch (expression.kind) {
      case "integer": return;
      case "reference":
        if (!locals.has(expression.name)) {
          throw new DiagnosticError(filename, expression.position, `unknown local '${expression.name}' (locals must be declared before use)`);
        }
        return;
      case "negate": checkExpression(expression.operand); return;
      case "binary": checkExpression(expression.left); checkExpression(expression.right); return;
    }
  }
  if (program.name !== "main") {
    throw new DiagnosticError(filename, program.position, "M0 requires the entry function 'main'");
  }
  checkType(program.returnType);
  let returned = false;
  for (const statement of program.statements) {
    if (returned) {
      throw new DiagnosticError(filename, statement.position, "unreachable statement after return");
    }
    if (statement.kind === "let") {
      checkType(statement.type);
      if (locals.has(statement.name)) {
        throw new DiagnosticError(filename, statement.position, `duplicate local declaration '${statement.name}'`);
      }
      checkExpression(statement.initializer);
      locals.add(statement.name);
    } else {
      checkExpression(statement.expression);
      returned = true;
    }
  }
  if (!returned) {
    throw new DiagnosticError(filename, program.position, "function 'main' must return an i32 value");
  }
  return program as CheckedProgram;
}

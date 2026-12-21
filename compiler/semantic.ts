import type { Expression, FunctionDeclaration, Program, Statement, TypeName } from "./ast.js";
import { DiagnosticError } from "./diagnostics.js";

const checked: unique symbol = Symbol("checked program");
export type CheckedProgram = Program & {
  readonly [checked]: true;
  readonly signatures: ReadonlyMap<string, FunctionDeclaration>;
};
type Call = Extract<Expression, { kind: "call" }>;

export function linkerSymbol(declaration: FunctionDeclaration): string {
  if (declaration.kind === "extern") return declaration.name;
  if (declaration.name === "main" || declaration.exported) return `elyn_${declaration.name}`;
  return `__elyn_fn_${declaration.name}`;
}

export function analyze(program: Program, filename: string): CheckedProgram {
  const signatures = new Map<string, FunctionDeclaration>();
  const graph = new Map<string, Call[]>();
  function checkType(type: TypeName): void {
    if (type.name !== "i32") {
      throw new DiagnosticError(filename, type.position, `unsupported type '${type.name}'; only i32 is supported`);
    }
  }
  // First collect and validate every signature, independent of declaration order.
  for (const declaration of program.functions) {
    if (declaration.name.startsWith("elyn_") || declaration.name.startsWith("__elyn_")) {
      throw new DiagnosticError(filename, declaration.position, `reserved symbol prefix in function name '${declaration.name}'`);
    }
    const previous = signatures.get(declaration.name);
    if (previous) {
      const same = previous.kind === declaration.kind && previous.returnType.name === declaration.returnType.name
        && previous.parameters.length === declaration.parameters.length
        && previous.parameters.every((parameter, index) => parameter.type.name === declaration.parameters[index]!.type.name);
      throw new DiagnosticError(filename, declaration.position, `${same ? "duplicate" : "conflicting"} function declaration '${declaration.name}'`);
    }
    checkType(declaration.returnType);
    const parameters = new Set<string>();
    for (const parameter of declaration.parameters) {
      checkType(parameter.type);
      if (parameters.has(parameter.name)) {
        throw new DiagnosticError(filename, parameter.position, `duplicate parameter '${parameter.name}'`);
      }
      parameters.add(parameter.name);
    }
    signatures.set(declaration.name, declaration);
  }
  const entry = signatures.get("main");
  if (!entry) throw new DiagnosticError(filename, program.position, "program requires the entry function 'main'");
  if (entry.kind === "extern") throw new DiagnosticError(filename, entry.position, "'main' must be defined, not extern");
  if (entry.parameters.length !== 0) throw new DiagnosticError(filename, entry.position, "'main' must have no parameters");

  for (const declaration of program.functions) {
    if (declaration.kind === "extern") continue;
    const locals = new Map<string, "let" | "var" | "parameter">(
      declaration.parameters.map(parameter => [parameter.name, "parameter"]));
    const calls: Call[] = [];
    graph.set(declaration.name, calls);
    function checkExpression(expression: Expression): void {
      switch (expression.kind) {
        case "integer": return;
        case "reference":
          if (!locals.has(expression.name)) {
            throw new DiagnosticError(filename, expression.position, `unknown local '${expression.name}' (locals must be declared before use)`);
          }
          return;
        case "negate": case "complement": case "not": checkExpression(expression.operand); return;
        case "binary": checkExpression(expression.left); checkExpression(expression.right); return;
        case "call": {
          const callee = signatures.get(expression.name);
          if (!callee) throw new DiagnosticError(filename, expression.position, `undefined function '${expression.name}'`);
          if (expression.arguments.length !== callee.parameters.length) {
            throw new DiagnosticError(filename, expression.position,
              `function '${expression.name}' expects ${callee.parameters.length} argument(s), received ${expression.arguments.length}`);
          }
          for (const argument of expression.arguments) checkExpression(argument);
          calls.push(expression);
          return;
        }
      }
    }
    function checkBlock(statements: readonly Statement[]): boolean {
      const bindings: string[] = [];
      let returned = false;
      for (const statement of statements) {
        if (returned) throw new DiagnosticError(filename, statement.position, "unreachable statement after return");
        switch (statement.kind) {
          case "var": case "let":
            checkType(statement.type);
            if (locals.has(statement.name)) {
              throw new DiagnosticError(filename, statement.position, `duplicate local declaration '${statement.name}' (including parameters)`);
            }
            checkExpression(statement.initializer);
            locals.set(statement.name, statement.kind);
            bindings.push(statement.name);
            break;
          case "assign":
            if (!locals.has(statement.name)) {
              throw new DiagnosticError(filename, statement.position, `unknown local '${statement.name}' in assignment`);
            }
            if (locals.get(statement.name) !== "var") {
              throw new DiagnosticError(filename, statement.position, `cannot assign to immutable '${statement.name}', use a 'var' local`);
            }
            checkExpression(statement.expression);
            break;
          case "return": case "discard":
            checkExpression(statement.expression);
            returned = statement.kind === "return";
            break;
          case "if": {
            checkExpression(statement.condition);
            const thenReturns = checkBlock(statement.then);
            const elseReturns = checkBlock(statement.otherwise);
            returned = thenReturns && elseReturns;
            break;
          }
          case "while":
            checkExpression(statement.condition);
            checkBlock(statement.body); // Zero iterations are possible.
            break;
        }
      }
      for (const name of bindings) locals.delete(name);
      return returned;
    }
    if (!checkBlock(declaration.statements)) {
      throw new DiagnosticError(filename, declaration.position, `function '${declaration.name}' must return an i32 value on every path`);
    }
  }
  // Iterative DFS: long acyclic function chains must not overflow the JS stack.
  const states = new Map<string, "visiting" | "visited">();
  for (const name of graph.keys()) {
    if (states.has(name)) continue;
    const stack = [{ name, next: 0 }];
    states.set(name, "visiting");
    while (stack.length !== 0) {
      const frame = stack[stack.length - 1]!;
      const edge = graph.get(frame.name)![frame.next++];
      if (!edge) {
        states.set(frame.name, "visited");
        stack.pop();
        continue;
      }
      if (signatures.get(edge.name)!.kind === "extern") continue;
      if (states.get(edge.name) === "visiting") {
        throw new DiagnosticError(filename, edge.position, `recursive calls are not supported: '${frame.name}' -> '${edge.name}' closes a cycle`);
      }
      if (states.get(edge.name) !== "visited") {
        states.set(edge.name, "visiting");
        stack.push({ name: edge.name, next: 0 });
      }
    }
  }
  return { ...program, signatures, [checked]: true };
}

import type { Expression, FunctionDeclaration, Program, Statement, TypeName } from "./ast.js";
import { DiagnosticError } from "./diagnostics.js";
import { elementType, isComparison, isInteger, isValueType, widths, type IntegerType, type ValueType } from "./types.js";

const checked: unique symbol = Symbol("checked program");
export type CheckedProgram = Program & {
  readonly filename: string;
  readonly types: ReadonlyMap<Expression, ValueType>;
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
  const types = new Map<Expression, ValueType>();
  function checkType(type: TypeName): ValueType {
    if (!isValueType(type.name)) {
      throw new DiagnosticError(filename, type.position, `unsupported type '${type.name}'`);
    }
    return type.name;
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

  if (entry.returnType.name !== "i32") {
    throw new DiagnosticError(filename, entry.returnType.position, "'main' must return i32");
  }

  for (const declaration of program.functions) {
    if (declaration.kind === "extern") continue;
    const returnType = checkType(declaration.returnType);
    const locals = new Map<string, { type: ValueType; mutable: boolean }>(
      declaration.parameters.map(parameter => [parameter.name, { type: checkType(parameter.type), mutable: false }]));
    const calls: Call[] = [];
    graph.set(declaration.name, calls);
    let unsafeDepth = 0;

    // Only literal-only arithmetic takes its width from context. A typed peer
    // fixes the width on either side, even within a nested expression.
    function hint(e: Expression): ValueType | undefined {
      switch (e.kind) {
        case "integer": return undefined;
        case "reference": return locals.get(e.name)?.type;
        case "index": return elementType(locals.get(e.name)?.type ?? "");
        case "cast": return checkType(e.type);
        case "call": {
          const callee = signatures.get(e.name);
          return callee && checkType(callee.returnType);
        }
        case "negate": case "complement": return hint(e.operand);
        case "not": return "i32";
        case "binary":
          if (isComparison(e.operator) || e.operator === "&&" || e.operator === "||") return "i32";
          return hint(e.left) ?? hint(e.right);
      }
    }
    function integer(e: Expression, expected?: ValueType): IntegerType {
      const type = checkExpression(e, expected);
      if (!isInteger(type)) throw new DiagnosticError(filename, e.position, `expected integer, found ${type}`);
      return type;
    }
    function checkExpression(e: Expression, expected?: ValueType): ValueType {
      const type = infer(e, expected);
      if (expected && type !== expected) {
        throw new DiagnosticError(filename, e.position, `expected ${expected}, found ${type}`);
      }
      types.set(e, type);
      return type;
    }
    function infer(e: Expression, expected?: ValueType): ValueType {
      switch (e.kind) {
        case "integer": {
          const type = expected && isInteger(expected) ? expected : "i32";
          if (type !== "i32" && e.value >= 1n << BigInt(widths[type])) {
            throw new DiagnosticError(filename, e.position, `integer literal out of range for ${type}`);
          }
          return type;
        }
        case "reference": case "index": {
          const local = locals.get(e.name);
          if (!local) throw new DiagnosticError(filename, e.position, `unknown local '${e.name}' (locals must be declared before use)`);
          if (e.kind === "reference") return local.type;
          const element = elementType(local.type);
          if (!element) throw new DiagnosticError(filename, e.position, `cannot index non-pointer '${e.name}'`);
          if (!unsafeDepth) throw new DiagnosticError(filename, e.position, "indexed memory access requires an unsafe block");
          checkExpression(e.index, "u32");
          return element;
        }
        case "cast": {
          const target = checkType(e.type);
          if (!isInteger(target)) throw new DiagnosticError(filename, e.type.position, "cannot cast to a pointer");
          // A bare literal can spell the entire target range without an i32 intermediate.
          integer(e.operand, e.operand.kind === "integer" ? target : undefined);
          return target;
        }
        case "negate": case "complement": return integer(e.operand, expected);
        case "not": integer(e.operand); return "i32";
        case "binary": {
          if (e.operator === "&&" || e.operator === "||") {
            integer(e.left);
            integer(e.right);
            return "i32";
          }
          const comparison = isComparison(e.operator);
          const type = hint(e.left) ?? hint(e.right) ?? (comparison ? "i32" : expected);
          const operand = integer(e.left, type);
          integer(e.right, operand);
          return comparison ? "i32" : operand;
        }
        case "call": {
          const callee = signatures.get(e.name);
          if (!callee) throw new DiagnosticError(filename, e.position, `undefined function '${e.name}'`);
          if (e.arguments.length !== callee.parameters.length) {
            throw new DiagnosticError(filename, e.position,
              `function '${e.name}' expects ${callee.parameters.length} argument(s), received ${e.arguments.length}`);
          }
          e.arguments.forEach((argument, i) => checkExpression(argument, checkType(callee.parameters[i]!.type)));
          calls.push(e);
          return checkType(callee.returnType);
        }
      }
    }
    function checkBlock(statements: readonly Statement[]): boolean {
      const bindings: string[] = [];
      let returned = false;
      for (const statement of statements) {
        if (returned) throw new DiagnosticError(filename, statement.position, "unreachable statement after return");
        switch (statement.kind) {
          case "println":
            if (typeof statement.value !== "string") integer(statement.value);
            break;
          case "var": case "let":
            if (locals.has(statement.name)) {
              throw new DiagnosticError(filename, statement.position, `duplicate local declaration '${statement.name}' (including parameters)`);
            }
            const type = checkType(statement.type);
            checkExpression(statement.initializer, type);
            locals.set(statement.name, { type, mutable: statement.kind === "var" });
            bindings.push(statement.name);
            break;
          case "unsafe":
            unsafeDepth++;
            returned = checkBlock(statement.body);
            unsafeDepth--;
            break;
          case "store":
            checkExpression(statement.expression, checkExpression(statement.target));
            break;
          case "assign": {
            const local = locals.get(statement.name);
            if (!local) {
              throw new DiagnosticError(filename, statement.position, `unknown local '${statement.name}' in assignment`);
            }
            if (!local.mutable) {
              throw new DiagnosticError(filename, statement.position, `cannot assign to immutable '${statement.name}', use a 'var' local`);
            }
            checkExpression(statement.expression, local.type);
            break;
          }
          case "return": case "discard":
            checkExpression(statement.expression, statement.kind === "return" ? returnType : undefined);
            returned = statement.kind === "return";
            break;
          case "if": {
            integer(statement.condition);
            const thenReturns = checkBlock(statement.then);
            const elseReturns = checkBlock(statement.otherwise);
            returned = thenReturns && elseReturns;
            break;
          }
          case "while":
            integer(statement.condition);
            checkBlock(statement.body); // Zero iterations are possible.
            break;
        }
      }
      for (const name of bindings) locals.delete(name);
      return returned;
    }
    if (!checkBlock(declaration.statements)) {
      throw new DiagnosticError(filename, declaration.position, `function '${declaration.name}' must return ${returnType === "i32" ? "an" : "a"} ${returnType} value on every path`);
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
  return { ...program, filename, signatures, types, [checked]: true };
}

import type { Expression, Program, Statement, TypeName } from "./ast.js";
import { DiagnosticError } from "./diagnostics.js";
import type { Token, TokenKind } from "./lexer.js";

export function parse(tokens: readonly Token[], filename: string): Program {
  let cursor = 0;
  let nesting = 0;
  const depths = new WeakMap<Expression, number>();
  function node<T extends Expression>(value: T): T {
    const depth = value.kind === "binary"
      ? 1 + Math.max(depths.get(value.left) ?? 1, depths.get(value.right) ?? 1)
      : value.kind === "negate" ? 1 + (depths.get(value.operand) ?? 1) : 1;
    if (depth > 256) throw new DiagnosticError(filename, value.position, "expression exceeds M0 depth limit of 256");
    depths.set(value, depth);
    return value;
  }
  const current = (): Token => tokens[cursor]!;
  function take(kind: TokenKind, description: string = JSON.stringify(kind)): Token {
    const token = current();
    if (token.kind !== kind) {
      const found = token.kind === "eof" ? "end of file" : JSON.stringify(token.text);
      throw new DiagnosticError(filename, token.position, `expected ${description}, found ${found}`);
    }
    cursor++;
    return token;
  }
  function typeName(): TypeName {
    const token = take("identifier", "type name 'i32'");
    return { name: token.text, position: token.position };
  }
  function primary(): Expression {
    const token = current();
    if (token.kind === "integer") {
      cursor++;
      return { kind: "integer", value: BigInt(token.text), position: token.position };
    }
    if (token.kind === "identifier") {
      cursor++;
      return { kind: "reference", name: token.text, position: token.position };
    }
    if (token.kind === "(") {
      cursor++;
      const result = expression();
      take(")");
      return result;
    }
    throw new DiagnosticError(filename, token.position, "expected an integer, local name, or parenthesized expression");
  }
  function unary(): Expression {
    if (++nesting > 256) {
      throw new DiagnosticError(filename, current().position, "expression exceeds M0 nesting limit of 256");
    }
    try {
      if (current().kind === "-") {
        const token = take("-");
        return node({ kind: "negate", operand: unary(), position: token.position });
      }
      return primary();
    } finally {
      nesting--;
    }
  }
  function product(): Expression {
    let left = unary();
    while (current().kind === "*") {
      const token = take("*");
      left = node({ kind: "binary", operator: "*", left, right: unary(), position: token.position });
    }
    return left;
  }
  function expression(): Expression {
    let left = product();
    while (current().kind === "+" || current().kind === "-") {
      const token = current();
      cursor++;
      left = node({ kind: "binary", operator: token.kind as "+" | "-", left,
        right: product(), position: token.position });
    }
    return left;
  }
  take("fn");
  const name = take("identifier", "entry function name 'main'");
  take("(");
  take(")");
  take("->");
  const returnType = typeName();
  take("{");
  const statements: Statement[] = [];
  while (current().kind !== "}" && current().kind !== "eof") {
    if (current().kind === "let") {
      take("let");
      const local = take("identifier", "local name");
      take(":");
      const type = typeName();
      take("=");
      const initializer = expression();
      take(";");
      statements.push({ kind: "let", name: local.text, position: local.position, type, initializer });
    } else if (current().kind === "return") {
      const token = take("return");
      const value = expression();
      take(";");
      statements.push({ kind: "return", expression: value, position: token.position });
    } else {
      throw new DiagnosticError(filename, current().position, "expected 'let' or 'return' statement");
    }
  }
  take("}");
  take("eof", "end of file (M0 supports only one function)");
  return { name: name.text, position: name.position, returnType, statements };
}

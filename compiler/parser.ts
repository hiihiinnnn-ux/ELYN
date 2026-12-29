import type { BinaryOperator, Expression, FunctionDeclaration, Index, Parameter, Program, Statement, TypeName } from "./ast.js";
import { DiagnosticError } from "./diagnostics.js";
import type { Token, TokenKind } from "./lexer.js";

const precedence: Record<BinaryOperator, number> = {
  "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6,
  "<": 7, "<=": 7, ">": 7, ">=": 7, "<<": 8, ">>": 8, ">>>": 8,
  "+": 9, "-": 9, "*": 10,
};

export function parse(tokens: readonly Token[], filename: string): Program {
  let cursor = 0;
  // An explicit declaration keeps the existing meaning of calls named println.
  const builtinPrint = !tokens.some((t, i) => t.kind === "fn" && tokens[i + 1]?.text === "println");
  let nesting = 0;
  const depths = new WeakMap<Expression, number>();
  function node<T extends Expression>(value: T): T {
    const depth = value.kind === "binary"
      ? 1 + Math.max(depths.get(value.left) ?? 1, depths.get(value.right) ?? 1)
      : "operand" in value ? 1 + (depths.get(value.operand) ?? 1)
      : value.kind === "index" ? 1 + (depths.get(value.index) ?? 1)
      : value.kind === "call" ? 1 + value.arguments.reduce((maximum, argument) => Math.max(maximum, depths.get(argument) ?? 1), 0) : 1;
    if (depth > 256) throw new DiagnosticError(filename, value.position, "expression exceeds depth limit of 256");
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
    const start = current();
    const prefix = start.kind === "*" ? take("*").text : "";
    return { name: prefix + take("identifier", "type name").text, position: start.position };
  }
  function indexed(token: Token): Index {
    take("[");
    const index = expression();
    take("]");
    return node({ kind: "index", name: token.text, index, position: token.position });
  }
  function primary(): Expression {
    const token = current();
    if (token.kind === "string") {
      throw new DiagnosticError(filename, token.position, 'unsupported character \'"\' in expression; text is only accepted by println');
    }
    if (token.kind === "integer") {
      cursor++;
      return { kind: "integer", value: BigInt(token.text), position: token.position };
    }
    if (token.kind === "identifier") {
      cursor++;
      if (current().kind === "[") return indexed(token);
      if (current().kind === "(") {
        take("(");
        const args: Expression[] = [];
        if (current().kind !== ")") {
          args.push(expression());
          while (current().kind === ",") {
            take(",");
            args.push(expression());
          }
        }
        take(")");
        return node({ kind: "call", name: token.text, arguments: args, position: token.position });
      }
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
      throw new DiagnosticError(filename, current().position, "expression exceeds nesting limit of 256");
    }
    try {
      const token = current();
      if (token.kind === "-" || token.kind === "~" || token.kind === "!") {
        cursor++;
        const kind = token.kind === "-" ? "negate" : token.kind === "~" ? "complement" : "not";
        return node({ kind, operand: unary(), position: token.position });
      }
      return primary();
    } finally {
      nesting--;
    }
  }
  function expression(minimum = 1): Expression {
    let left = unary();
    while (current().text === "as") {
      const position = take("identifier").position;
      left = node({ kind: "cast", operand: left, type: typeName(), position });
    }
    while (true) {
      const token = current();
      if (!Object.hasOwn(precedence, token.kind)) break;
      const operator = token.kind as BinaryOperator;
      const priority = precedence[operator];
      if (priority < minimum) break;
      cursor++;
      left = node({ kind: "binary", operator, left, right: expression(priority + 1), position: token.position });
    }
    return left;
  }
  function body(depth = 0): Statement[] {
    if (depth > 128) throw new DiagnosticError(filename, current().position, "block nesting exceeds limit of 128");
    take("{");
    const statements: Statement[] = [];
    while (current().kind !== "}" && current().kind !== "eof") {
      const start = current();
      // Contextual words stay legal as names in existing M0/M1 programs.
      if (start.kind === "identifier" && tokens[cursor + 1]?.kind === "=") {
        cursor++;
        take("=");
        const value = expression();
        take(";");
        statements.push({ kind: "assign", name: start.text, expression: value, position: start.position });
      } else if (start.kind === "identifier" && tokens[cursor + 1]?.kind === "[") {
        cursor++;
        const target = indexed(start);
        take("=");
        const value = expression();
        take(";");
        statements.push({ kind: "store", target, expression: value, position: start.position });
      } else if (builtinPrint && start.text === "println" && tokens[cursor + 1]?.kind === "(") {
        cursor++;
        take("(");
        let value: string | Expression;
        if (current().kind === "string") {
          const literal = take("string");
          try {
            value = JSON.parse(literal.text) as string;
          } catch {
            throw new DiagnosticError(filename, literal.position, "invalid escape or control character in text");
          }
          if (/[\uD800-\uDFFF]/u.test(value)) {
            throw new DiagnosticError(filename, literal.position, "unpaired Unicode surrogate in text");
          }
        } else {
          value = expression();
        }
        take(")");
        take(";");
        statements.push({ kind: "println", position: start.position, value });
      } else if (start.text === "unsafe" && tokens[cursor + 1]?.kind === "{") {
        cursor++;
        statements.push({ kind: "unsafe", body: body(depth + 1), position: start.position });
      } else if (start.text === "if" || start.text === "while") {
        cursor++;
        take("(");
        const condition = expression();
        take(")");
        const block = body(depth + 1);
        if (start.text === "while") {
          statements.push({ kind: "while", condition, body: block, position: start.position });
        } else {
          const hasElse = current().text === "else" && tokens[cursor + 1]?.kind === "{";
          if (hasElse) cursor++;
          statements.push({ kind: "if", condition, then: block, otherwise: hasElse ? body(depth + 1) : [], position: start.position });
        }
      } else if (start.kind === "let" || (start.text === "var" && tokens[cursor + 1]?.kind !== "(")) {
        cursor++;
        const local = take("identifier", "local name");
        take(":");
        const type = typeName();
        take("=");
        const initializer = expression();
        take(";");
        statements.push({ kind: start.kind === "let" ? "let" : "var", name: local.text, position: local.position, type, initializer });
      } else if (current().kind === "return") {
        const token = take("return");
        const value = expression();
        take(";");
        statements.push({ kind: "return", expression: value, position: token.position });
      } else if (start.kind === "identifier" && tokens[cursor + 1]?.kind === "(") {
        const call = primary();
        take(";");
        statements.push({ kind: "discard", expression: call, position: start.position });
      } else {
        throw new DiagnosticError(filename, start.position, "expected declaration, assignment, call, 'if', 'while' or 'return'");
      }
    }
    take("}");
    return statements;
  }
  function declaration(): FunctionDeclaration {
    // Contextual modifiers preserve M0 locals/parameters named extern or export.
    let modifier: "extern" | "export" | undefined;
    if (current().kind === "identifier" && (current().text === "extern" || current().text === "export")) {
      modifier = current().text as "extern" | "export";
      cursor++;
    }
    take("fn");
    const name = take("identifier", "function name");
    take("(");
    const parameters: Parameter[] = [];
    function parameter(): Parameter {
      const token = take("identifier", "parameter name");
      take(":");
      return { name: token.text, position: token.position, type: typeName() };
    }
    if (current().kind !== ")") {
      parameters.push(parameter());
      while (current().kind === ",") {
        take(",");
        parameters.push(parameter());
      }
    }
    take(")");
    take("->");
    const returnType = typeName();
    const signature = { name: name.text, position: name.position, parameters, returnType };
    if (modifier === "extern") {
      take(";");
      return { ...signature, kind: "extern" };
    }
    return { ...signature, kind: "function", exported: modifier === "export", statements: body() };
  }
  const position = current().position;
  const functions = [declaration()];
  while (current().kind !== "eof") functions.push(declaration());
  take("eof");
  return { position, functions };
}

import { DiagnosticError, type Position } from "./diagnostics.js";
import type { BinaryOperator } from "./ast.js";

export type TokenKind =
  | "fn" | "let" | "return" | "identifier" | "integer" | "string"
  | "(" | ")" | "{" | "}" | "[" | "]" | ":" | ";" | "=" | "->"
  | BinaryOperator | "~" | "!" | "," | "eof";

const multiChar = [">>>", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||", "->"] as const;

export interface Token {
  readonly kind: TokenKind;
  readonly text: string;
  readonly position: Position;
}

export function lex(source: string, filename: string): Token[] {
  const tokens: Token[] = [];
  let offset = 0;
  let line = 1;
  let column = 1;
  const position = (): Position => ({ offset, line, column });
  while (offset < source.length) {
    const char = source[offset]!;
    if (char === "\r" || char === "\n") {
      offset += char === "\r" && source[offset + 1] === "\n" ? 2 : 1;
      line++;
      column = 1;
      continue;
    }
    if (char === " " || char === "\t") {
      offset++;
      column++;
      continue;
    }
    if (char === "/" && source[offset + 1] === "/") {
      while (offset < source.length && source[offset] !== "\r" && source[offset] !== "\n") {
        offset++;
        column++;
      }
      continue;
    }
    const start = position();
    let kind: TokenKind;
    let text: string;
    if (/[A-Za-z_]/.test(char)) {
      offset++;
      while (offset < source.length && /[A-Za-z0-9_]/.test(source[offset]!)) offset++;
      text = source.slice(start.offset, offset);
      kind = text === "fn" || text === "let" || text === "return" ? text : "identifier";
    } else if (char === '"') {
      offset++;
      while (offset < source.length && source[offset] !== '"') {
        if (source[offset] === "\\") offset++;
        if (offset >= source.length || source[offset] === "\r" || source[offset] === "\n") break;
        offset++;
      }
      if (source[offset] !== '"') throw new DiagnosticError(filename, start, "unterminated string literal");
      offset++;
      text = source.slice(start.offset, offset);
      kind = "string";
    } else if (char === "0" && (source[offset + 1] === "x" || source[offset + 1] === "X")) {
      offset += 2;
      while (offset < source.length && /[0-9a-fA-F]/.test(source[offset]!)) offset++;
      if (offset === start.offset + 2 || /[a-zA-Z_]/.test(source[offset] ?? "")) {
        throw new DiagnosticError(filename, start, "invalid hexadecimal integer");
      }
      text = source.slice(start.offset, offset);
      kind = "integer";
    } else if (/[0-9]/.test(char)) {
      offset++;
      while (offset < source.length && /[0-9]/.test(source[offset]!)) offset++;
      text = source.slice(start.offset, offset);
      kind = "integer";
    } else if ("(){}[]:;=+-*,<>!&|^~".includes(char)) {
      text = multiChar.find(op => source.startsWith(op, offset)) ?? char;
      kind = text as TokenKind;
      offset += text.length;
    } else {
      throw new DiagnosticError(filename, start, `unsupported character ${JSON.stringify(char)}`);
    }
    column += offset - start.offset;
    tokens.push({ kind, text, position: start });
  }
  tokens.push({ kind: "eof", text: "", position: position() });
  return tokens;
}

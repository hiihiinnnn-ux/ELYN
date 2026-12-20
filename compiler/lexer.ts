import { DiagnosticError, type Position } from "./diagnostics.js";

export type TokenKind =
  | "fn" | "let" | "return" | "identifier" | "integer"
  | "(" | ")" | "{" | "}" | ":" | ";" | "=" | "->"
  | "+" | "-" | "*" | "," | "eof";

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
    const start = position();
    let kind: TokenKind;
    let text: string;
    if (/[A-Za-z_]/.test(char)) {
      offset++;
      while (offset < source.length && /[A-Za-z0-9_]/.test(source[offset]!)) offset++;
      text = source.slice(start.offset, offset);
      kind = text === "fn" || text === "let" || text === "return" ? text : "identifier";
    } else if (/[0-9]/.test(char)) {
      offset++;
      while (offset < source.length && /[0-9]/.test(source[offset]!)) offset++;
      text = source.slice(start.offset, offset);
      kind = "integer";
    } else if (char === "-" && source[offset + 1] === ">") {
      text = "->";
      kind = "->";
      offset += 2;
    } else if ("(){}:;=+-*,".includes(char)) {
      text = char;
      kind = char as TokenKind;
      offset++;
    } else {
      throw new DiagnosticError(filename, start, `unsupported character ${JSON.stringify(char)}`);
    }
    column += offset - start.offset;
    tokens.push({ kind, text, position: start });
  }
  tokens.push({ kind: "eof", text: "", position: position() });
  return tokens;
}

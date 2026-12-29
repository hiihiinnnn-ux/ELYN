import { lex, type Token } from "../../compiler/lexer.js";

export const keywords = ["fn", "return", "extern", "export", "var", "let", "while", "if", "else",
  "unsafe", "as", "i32", "u8", "u16", "u32", "u64", "println"];

export interface SymbolInfo {
  name: string;
  kind: "function" | "parameter" | "local";
  detail: string;
  offset: number;
  start: number;
  end: number;
}

// Token-based indexing keeps completions available while a statement is incomplete.
// Only the compiler diagnoses validity. Comments and strings cannot define symbols.
export function symbols(source: string): SymbolInfo[] {
  let tokens: Token[];
  try { tokens = lex(source, "<editor>"); }
  catch { return []; }
  const result: SymbolInfo[] = [];
  const scopes: SymbolInfo[][] = [];
  let parameters: SymbolInfo[] = [];
  function typeAt(i: number): string {
    return tokens[i]?.kind === "*" ? "*" + (tokens[i + 1]?.text ?? "") : tokens[i]?.text ?? "";
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token.kind === "fn") {
      const name = tokens[i + 1];
      if (name?.kind !== "identifier") continue;
      parameters = [];
      const parts: string[] = [];
      let j = i + 3;
      for (; j < tokens.length && ![")", "{", ";", "fn"].includes(tokens[j]!.kind); j++) {
        const p = tokens[j]!;
        if (p.kind === "identifier" && tokens[j + 1]?.kind === ":") {
          const detail = p.text + ": " + typeAt(j + 2);
          parts.push(detail);
          parameters.push({ kind: "parameter", name: p.text, detail, offset: p.position.offset,
            start: p.position.offset, end: source.length });
        }
      }
      const prefix = ["extern", "export"].includes(tokens[i - 1]?.text ?? "") ? tokens[i - 1]!.text + " " : "";
      const detail = prefix + "fn " + name.text + "(" + parts.join(", ") + ") -> " + typeAt(j + 2);
      result.push({ name: name.text, kind: "function", offset: name.position.offset, start: 0, end: source.length, detail });
      result.push(...parameters);
    } else if (token.kind === "{") {
      scopes.push(parameters);
      parameters = [];
    } else if (token.kind === "}" || (token.kind === ";" && !scopes.length)) {
      for (const binding of scopes.pop() ?? parameters) binding.end = token.position.offset;
      parameters = [];
    } else if ((token.kind === "let" || token.text === "var") && tokens[i + 2]?.kind === ":") {
      const name = tokens[i + 1]!;
      const binding: SymbolInfo = { kind: "local", name: name.text, offset: name.position.offset,
        detail: token.text + " " + name.text + ": " + typeAt(i + 3), start: source.length + 1, end: source.length };
      for (let j = i + 3; j < tokens.length; j++) {
        if (tokens[j]!.kind === ";") { binding.start = tokens[j]!.position.offset + 1; break; }
        if (["}", "let", "fn"].includes(tokens[j]!.kind)) break;
      }
      result.push(binding);
      scopes.at(-1)?.push(binding);
    }
  }
  return result;
}

export function definition(source: string, offset: number): SymbolInfo | undefined {
  const token = /^[A-Za-z_]\w*/.exec(source.slice(offset))?.[0];
  if (!token) return undefined;
  const call = /^\s*\(/.test(source.slice(offset + token.length));
  return symbols(source).find(s => s.name === token && (s.offset === offset ||
    ((s.kind === "function") === call && s.start <= offset && offset <= s.end)));
}

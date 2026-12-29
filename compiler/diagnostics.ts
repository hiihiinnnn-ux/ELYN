export interface Position {
  readonly offset: number;
  readonly line: number;
  readonly column: number;
}

export class DiagnosticError extends Error {
  constructor(
    readonly filename: string,
    readonly position: Position,
    readonly detail: string,
  ) {
    super(`${filename}:${position.line}:${position.column}: error: ${detail}`);
    this.name = "DiagnosticError";
  }
}

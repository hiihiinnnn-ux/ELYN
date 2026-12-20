import type { Position } from "./diagnostics.js";

export interface TypeName { readonly name: string; readonly position: Position }
export interface Parameter {
  readonly name: string;
  readonly position: Position;
  readonly type: TypeName;
}
interface Signature {
  readonly name: string;
  readonly position: Position;
  readonly parameters: readonly Parameter[];
  readonly returnType: TypeName;
}
export type FunctionDeclaration = Signature & (
  | { readonly kind: "function"; readonly exported: boolean; readonly statements: readonly Statement[] }
  | { readonly kind: "extern" }
);
export interface Program {
  readonly position: Position;
  readonly functions: readonly FunctionDeclaration[];
}
export type Statement =
  | { readonly kind: "let"; readonly name: string; readonly position: Position;
      readonly type: TypeName; readonly initializer: Expression }
  | { readonly kind: "return"; readonly position: Position; readonly expression: Expression };

export type Expression =
  | { readonly kind: "integer"; readonly value: bigint; readonly position: Position }
  | { readonly kind: "reference"; readonly name: string; readonly position: Position }
  | { readonly kind: "call"; readonly name: string; readonly arguments: readonly Expression[]; readonly position: Position }
  | { readonly kind: "negate"; readonly operand: Expression; readonly position: Position }
  | { readonly kind: "binary"; readonly operator: "+" | "-" | "*";
      readonly left: Expression; readonly right: Expression; readonly position: Position };

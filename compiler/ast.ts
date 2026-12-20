import type { Position } from "./diagnostics.js";

export interface TypeName { readonly name: string; readonly position: Position }
export interface Program {
  readonly name: string;
  readonly position: Position;
  readonly returnType: TypeName;
  readonly statements: readonly Statement[];
}
export type Statement =
  | { readonly kind: "let"; readonly name: string; readonly position: Position;
      readonly type: TypeName; readonly initializer: Expression }
  | { readonly kind: "return"; readonly position: Position; readonly expression: Expression };

export type Expression =
  | { readonly kind: "integer"; readonly value: bigint; readonly position: Position }
  | { readonly kind: "reference"; readonly name: string; readonly position: Position }
  | { readonly kind: "negate"; readonly operand: Expression; readonly position: Position }
  | { readonly kind: "binary"; readonly operator: "+" | "-" | "*";
      readonly left: Expression; readonly right: Expression; readonly position: Position };

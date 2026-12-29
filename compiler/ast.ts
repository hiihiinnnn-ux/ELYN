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
export interface Index {
  readonly kind: "index";
  readonly name: string;
  readonly position: Position;
  readonly index: Expression;
}
export type Statement =
  | { readonly kind: "println"; readonly position: Position; readonly value: string | Expression }
  | { readonly kind: "unsafe"; readonly position: Position; readonly body: readonly Statement[] }
  | { readonly kind: "store"; readonly position: Position; readonly target: Index; readonly expression: Expression }
  | { readonly kind: "let" | "var"; readonly name: string; readonly position: Position;
      readonly type: TypeName; readonly initializer: Expression }
  | { readonly kind: "assign"; readonly name: string; readonly position: Position; readonly expression: Expression }
  | { readonly kind: "discard"; readonly position: Position; readonly expression: Expression }
  | { readonly kind: "if"; readonly position: Position; readonly condition: Expression;
      readonly then: readonly Statement[]; readonly otherwise: readonly Statement[] }
  | { readonly kind: "while"; readonly position: Position; readonly condition: Expression;
      readonly body: readonly Statement[] }
  | { readonly kind: "return"; readonly position: Position; readonly expression: Expression };

export type BinaryOperator = "*" | "+" | "-" | "<<" | ">>" | ">>>" | "<" | ">" | "<=" | ">="
  | "==" | "!=" | "&" | "^" | "|" | "&&" | "||";

export type Expression =
  | Index
  | { readonly kind: "cast"; readonly operand: Expression; readonly type: TypeName; readonly position: Position }
  | { readonly kind: "integer"; readonly value: bigint; readonly position: Position }
  | { readonly kind: "reference"; readonly name: string; readonly position: Position }
  | { readonly kind: "call"; readonly name: string; readonly arguments: readonly Expression[]; readonly position: Position }
  | { readonly kind: "negate" | "complement" | "not"; readonly operand: Expression; readonly position: Position }
  | { readonly kind: "binary"; readonly operator: BinaryOperator;
      readonly left: Expression; readonly right: Expression; readonly position: Position };

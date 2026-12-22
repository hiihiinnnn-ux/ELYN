export const widths = { i32: 32, u8: 8, u16: 16, u32: 32, u64: 64 } as const;
export type IntegerType = keyof typeof widths;
export type ValueType = IntegerType | `*${IntegerType}`;

export function isInteger(type: string): type is IntegerType {
  return Object.hasOwn(widths, type);
}

export function elementType(type: string): IntegerType | undefined {
  const element = type.slice(1);
  return type.startsWith("*") && isInteger(element) ? element : undefined;
}

export function isValueType(type: string): type is ValueType {
  return isInteger(type) || elementType(type) !== undefined;
}

export function isComparison(op: string): boolean {
  return ["==", "!=", "<", ">", "<=", ">="].includes(op);
}

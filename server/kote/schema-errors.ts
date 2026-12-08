/*! Kote · Design & developed by mydesignnexus — https://www.mydesignnexus.in/ */
export function hasDatabaseCode(
  error: unknown,
  codes: readonly string[],
  numbers: readonly number[]
): boolean {
  const seen = new Set<unknown>();
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const value = current as { code?: string; errno?: number; cause?: unknown };
    if (
      codes.includes(value.code || "") ||
      numbers.includes(Number(value.errno))
    )
      return true;
    current = value.cause;
  }
  return false;
}
export const isDuplicateColumnError = (error: unknown) =>
  hasDatabaseCode(error, ["ER_DUP_FIELDNAME"], [1060]);
export const isDuplicateIndexError = (error: unknown) =>
  hasDatabaseCode(error, ["ER_DUP_KEYNAME"], [1061]);

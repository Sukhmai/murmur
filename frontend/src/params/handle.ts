/**
 * Matches URL segments that represent a user handle, i.e. strings
 * that start with "@" followed by at least one character.
 *
 * /@father_karine  → matches, params.handle = "@father_karine"
 * /me              → does not match (no "@"), hits the static /me route instead
 */
export function match(param: string): boolean {
  return param.startsWith("@") && param.length > 1;
}

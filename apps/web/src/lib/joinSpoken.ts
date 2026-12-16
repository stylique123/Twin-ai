/** Joins what was already typed with what was just said, one space between. */
export function joinSpoken(typed: string, said: string): string {
  const a = typed.replace(/\s+$/, '')
  const b = said.trim()
  if (!b) return typed
  return a ? `${a} ${b}` : b
}

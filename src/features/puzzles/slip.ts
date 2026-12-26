/** The right piece let go one square from where it had to go: a hand does that as easily as a mind. */
export function isSlip(uci: string, expected: string): boolean {
  const off = (i: number) => Math.abs(uci.charCodeAt(i) - expected.charCodeAt(i))
  return uci.slice(0, 2) === expected.slice(0, 2) && Math.max(off(2), off(3)) === 1
}

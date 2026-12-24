/** Points won or lost, with their sign. */
export const Signed = ({ n }: { n: number }) => (
  <>
    {n < 0 ? '−' : '+'}
    {Math.abs(n)}
  </>
)

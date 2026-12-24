/** The app's mark: the same knight as its icon. */
export function Logo({ size = 32 }: { size?: number }) {
  return <img src={`${import.meta.env.BASE_URL}icon-192.png`} width={size} height={size} alt="" className="shrink-0" />
}

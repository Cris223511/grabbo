import { scrollToTarget } from '../lib/lenis'

export function Logo() {
  return (
    <button onClick={() => scrollToTarget(0)} className="flex items-center gap-2.5" aria-label="Grabbo">
      <img src="/logo-256.png" alt="" width={34} height={34} className="h-[34px] w-[34px] rounded-[9px]" />
      <span className="font-display text-[1.35rem] font-extrabold tracking-tight">Grabbo</span>
    </button>
  )
}

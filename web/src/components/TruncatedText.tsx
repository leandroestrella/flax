/**
 * Text that reveals itself in full when — and only when — it is actually cut
 * off. A tooltip on every value, including the ones that fit, is noise, so
 * this measures the element (`scrollWidth` against `clientWidth`) and attaches
 * the reveal only where the browser really clipped something. It re-measures
 * on resize, since whether a value fits is a function of the viewport.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from 'cn'

export function TruncatedText({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [clipped, setClipped] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // A sub-pixel difference is rounding, not truncation.
    const measure = () => setClipped(el.scrollWidth - el.clientWidth > 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [children])

  const text: ReactNode = (
    <span ref={ref} data-clipped={clipped || undefined} className={cn('truncate', className)}>
      {children}
    </span>
  )

  // Kept mounted and forced shut when the text fits, rather than swapping the
  // element in and out — the measured node stays the same node either way.
  return (
    <Tooltip {...(clipped ? {} : { open: false })}>
      <TooltipTrigger asChild>{text}</TooltipTrigger>
      <TooltipContent className="max-w-sm">{children}</TooltipContent>
    </Tooltip>
  )
}

import type { ReactNode } from 'react'

/** A page section as a card. */
export function Panel({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-surface p-5">
      <h2 className="m-0 mb-3 flex items-center gap-2 text-[15px] font-semibold">
        {title}
        {count !== undefined && count > 0 && <span className="rounded-full bg-subtle px-2 py-px text-xs font-normal text-muted">{count}</span>}
      </h2>
      {children}
    </section>
  )
}

/** A small clickable card for one file. Opens its content in a modal. */
export function FileCard({ title, meta, badges, onOpen, children }: { title: string; meta?: string; badges?: ReactNode; onOpen: () => void; children?: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-w-0 cursor-pointer flex-col items-start gap-1.5 rounded-lg border border-border bg-bg p-3 text-left text-text transition-colors hover:border-accent focus-visible:border-accent focus-visible:outline-none"
    >
      <span className="w-full break-all font-mono text-[13.5px] font-semibold">{title}</span>
      {badges && <span className="flex flex-wrap gap-1.5">{badges}</span>}
      {children && <span className="line-clamp-2 text-[13px] text-soft">{children}</span>}
      {meta && <span className="mt-auto pt-1 text-xs text-dim">{meta}</span>}
    </button>
  )
}

export const CardGrid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-3 min-[700px]:grid-cols-2 min-[1100px]:grid-cols-3">{children}</div>

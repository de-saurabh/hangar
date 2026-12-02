import { useState } from 'react'
import type { EventKind, SessionEvent } from '@hangar/shared'
import { Chip, Segmented } from '../../components/Controls'
import { offsetLabel } from '../../format'

type Filter = 'all' | 'you' | 'tools' | 'issues'
const FILTERS: readonly (readonly [Filter, string])[] = [
  ['all', 'All'],
  ['you', 'You'],
  ['tools', 'Tools & edits'],
  ['issues', 'Errors & compactions'],
]

type Order = 'newest' | 'oldest'
const ORDER_KEY = 'hangar.timelineOrder'

function loadOrder(): Order {
  try {
    return localStorage.getItem(ORDER_KEY) === 'oldest' ? 'oldest' : 'newest'
  } catch {
    return 'newest'
  }
}

const matches = (f: Filter, e: SessionEvent): boolean => {
  switch (f) {
    case 'all': return true
    case 'you': return e.kind === 'prompt'
    case 'tools': return e.kind === 'tool' || e.kind === 'edit'
    case 'issues': return e.kind === 'error' || e.kind === 'system' || e.failed === true
  }
}

const DOT: Record<EventKind, string> = {
  prompt: 'bg-accent',
  assistant: 'bg-muted',
  tool: 'bg-muted',
  edit: 'bg-running',
  error: 'bg-error',
  system: 'bg-done',
}

/** Everything that happened in a session in a scrollable box, with a filter for the kind of event and a choice of order (remembered). */
export function Timeline({ events, start, truncated, height = 'max-h-[60vh]' }: { events: SessionEvent[]; start: string | undefined; truncated: boolean; height?: string }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [order, setOrder] = useState<Order>(loadOrder)
  const pickOrder = (o: Order) => {
    setOrder(o)
    try {
      localStorage.setItem(ORDER_KEY, o)
    } catch {
      // not remembered; still applies for this view
    }
  }
  const filtered = events.filter((e) => matches(filter, e))
  const shown = order === 'newest' ? [...filtered].reverse() : filtered
  return (
    <div>
      <div className="mb-2.5 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter timeline">
        {FILTERS.map(([id, label]) => (
          <Chip key={id} on={filter === id} onClick={() => setFilter(id)}>
            {label}
          </Chip>
        ))}
        <span className="ml-auto">
          <Segmented
            label="Order"
            value={order}
            onChange={pickOrder}
            options={[
              ['newest', 'Newest first'],
              ['oldest', 'Oldest first'],
            ]}
          />
        </span>
      </div>
      {truncated && <p className="m-0 mb-2 text-xs text-waiting">Timeline cut short: this session is very long, showing the first events only.</p>}
      {shown.length === 0 && <p className="m-0 text-[13.5px] text-dim">Nothing matches this filter.</p>}
      <div className={`${height} overflow-y-auto rounded-lg border border-border px-3`} tabIndex={0} aria-label="Timeline events">
      {shown.map((e) => (
        <div key={e.id} className="grid grid-cols-[52px_12px_minmax(0,1fr)] gap-2 border-t border-border py-2 first:border-t-0">
          <span className="pt-0.5 font-mono text-xs text-dim">{offsetLabel(start, e.t)}</span>
          <span className={`mt-1.5 size-2.5 rounded-full ${e.failed ? 'bg-error' : DOT[e.kind]}`} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-xs font-semibold text-muted">
              {e.label}
              {e.failed ? ' · failed' : ''}
            </span>
            <span className={`break-words ${e.kind === 'tool' || e.kind === 'edit' ? 'font-mono text-[13px]' : 'text-sm leading-normal'}`}>{e.text}</span>
            {e.note && <span className="text-xs text-muted">{e.note}</span>}
          </div>
        </div>
      ))}
      </div>
    </div>
  )
}

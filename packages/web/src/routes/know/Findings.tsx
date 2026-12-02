import { Tag } from '../../components/Tag'

export interface FindingRow {
  key: string
  severity: 'warning' | 'info'
  /** What it is about: a file, a line, or a rule. */
  where: string
  message: string
  suggestion?: string | undefined
}

/** A list of things worth a look. Quiet when there are none. */
export function Findings({ items, empty }: { items: FindingRow[]; empty: string }) {
  if (items.length === 0) return <p className="m-0 py-1 text-[13.5px] text-running">✓ {empty}</p>
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {items.map((f) => (
        <li key={f.key} className="flex flex-col gap-0.5 rounded-lg border border-border bg-surface px-3 py-2">
          <span className="flex flex-wrap items-center gap-2 text-[13.5px]">
            <Tag tone={f.severity === 'warning' ? 'warn' : 'neutral'}>{f.severity === 'warning' ? 'Check' : 'Note'}</Tag>
            <code className="break-all font-mono text-[12.5px] text-muted">{f.where}</code>
          </span>
          <span className="text-[13.5px]">{f.message}</span>
          {f.suggestion && <span className="text-xs text-dim">{f.suggestion}</span>}
        </li>
      ))}
    </ul>
  )
}

import { useQuery } from '@tanstack/react-query'
import type { PermissionKind, RepoView } from '@hangar/shared'
import { api } from '../../api'
import { EmptyLine } from '../../components/Section'
import { Panel } from './Panel'
import { ScopeTag } from '../../components/ScopeTag'
import { Tag } from '../../components/Tag'
import { Findings, type FindingRow } from './Findings'

const KINDS: { kind: PermissionKind; label: string; hint: string; color: string }[] = [
  { kind: 'allow', label: 'Allowed', hint: 'runs without asking', color: 'text-running' },
  { kind: 'deny', label: 'Denied', hint: 'never runs', color: 'text-error' },
  { kind: 'ask', label: 'Ask first', hint: 'always asks', color: 'text-waiting' },
]

/** Every rule that governs this repo, in one list: what Claude may run, and what you told it to always or never do. */
export function KnowRules({ repo }: { repo: RepoView | undefined }) {
  const { data, isPending, error } = useQuery({ queryKey: ['know-rules', repo?.id], queryFn: () => api.knowRules(repo!.id), enabled: !!repo })
  if (!repo) return <EmptyLine>Add a repo from "Manage repos" above to review its rules.</EmptyLine>
  if (isPending) return <EmptyLine>Loading…</EmptyLine>
  if (error) return <p role="alert" className="m-0 text-sm text-error">Couldn't read the rules: {error.message}</p>

  const flagged = new Set(data.findings.map((f) => `${f.kind}:${f.ruleText}`))
  const rows: FindingRow[] = [
    ...data.findings.map((f, i) => ({ key: `p${i}`, severity: f.severity, where: f.ruleText, message: f.message, suggestion: f.suggestion })),
    ...data.instructionFindings.map((f, i) => ({ key: `i${i}`, severity: f.severity, where: `${f.file}${f.line ? `:${f.line}` : ''}`, message: f.message, suggestion: f.suggestion })),
  ]

  return (
    <div className="flex flex-col gap-6">
      <Panel title="Worth a look" count={rows.length}>
        <p className="m-0 mb-3 text-[13px] text-muted">Checks on {repo.name}'s rules: contradictions, overlaps and anything very broad. These are hints, not errors.</p>
        <Findings items={rows} empty="Nothing looks off." />
      </Panel>

      <Panel title="What Claude may run">
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 min-[700px]:grid-cols-3">
          {KINDS.map(({ kind, label, hint, color }) => (
            <div key={kind} className="flex min-w-0 flex-col gap-1.5">
              <h3 className={`m-0 text-[13px] font-semibold ${color}`}>
                {label} <span className="font-normal text-dim">· {hint}</span>
              </h3>
              {data.permissions[kind].length === 0 && <span className="text-[13.5px] text-dim">None</span>}
              {data.permissions[kind].map((r) => (
                <span key={r.rule} className="flex items-center justify-between gap-2 font-mono text-[13px]">
                  <span className="break-all">
                    {flagged.has(`${kind}:${r.rule}`) && (
                      <span title="See “Worth a look”" className="mr-1 text-waiting">
                        ⚠
                      </span>
                    )}
                    {r.rule}
                  </span>
                  <span className="flex gap-1">
                    {r.sources.map((s) => (
                      <ScopeTag key={s} scope={s} />
                    ))}
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="What you told Claude to always or never do" count={data.directives.length}>
        <p className="m-0 mb-2 text-[13px] text-muted">Lines in your CLAUDE.md files that start with always, never, don't or avoid.</p>
        {data.directives.length === 0 && <EmptyLine>No always/never lines found in this repo's CLAUDE.md files.</EmptyLine>}
        <ul className="m-0 list-none p-0">
          {data.directives.map((d) => (
            <li key={`${d.file}:${d.line}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-t border-border py-2 first:border-t-0">
              <Tag tone={d.polarity === 'do' ? 'good' : 'error'}>{d.polarity === 'do' ? 'Always' : 'Never'}</Tag>
              <span className="min-w-0 flex-1 text-[13.5px]">{d.text}</span>
              <code className="font-mono text-xs text-dim">
                {d.file}:{d.line}
              </code>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  )
}

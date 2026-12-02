import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { MemoryProject, RepoView } from '@hangar/shared'
import { api } from '../../api'
import { RepoAvatar } from '../../components/RepoAvatar'
import { EmptyLine } from '../../components/Section'
import { Tag } from '../../components/Tag'
import { formatTokens } from '../../format'
import { timeAgo } from '../../time'
import { FileModal } from './FileModal'
import { Findings } from './Findings'
import { KnowInstructions } from './Instructions'
import { CardGrid, FileCard, Panel } from './Panel'

const TYPE_HINT: Record<string, string> = {
  user: 'about you',
  feedback: 'how you like to work',
  project: 'about the project',
  reference: 'where to find things',
}

/** Two kinds of memory: what Claude wrote down itself, and the CLAUDE.md files you wrote for it. */
export function KnowMemory({ repo }: { repo: RepoView | undefined }) {
  const { data, isPending, error } = useQuery({ queryKey: ['know-memory'], queryFn: api.knowMemory })
  const notes = data?.projects.reduce((n, p) => n + p.notes.length, 0) ?? 0
  const problems = data?.projects.reduce((n, p) => n + p.findings.filter((f) => f.severity === 'warning').length, 0) ?? 0

  return (
    <div className="flex flex-col gap-6">
      <Panel title="What Claude wrote down" count={notes}>
        <p className="m-0 mb-3 text-[13px] text-muted">
          Claude Code keeps its own notes per project (a <code className="font-mono">MEMORY.md</code> index plus one note each) and reads them at the start of a session. Check they are still true.
          {data && notes > 0 && (problems > 0 ? ` ${problems} thing${problems === 1 ? '' : 's'} worth checking.` : ' Nothing looks wrong.')}
        </p>
        {isPending && <EmptyLine>Loading…</EmptyLine>}
        {error && <p role="alert" className="m-0 text-sm text-error">Couldn't read memory: {error.message}</p>}
        {data && data.projects.length === 0 && <EmptyLine>No memory notes found in ~/.claude/projects yet.</EmptyLine>}
        <div className="flex flex-col gap-4">
          {data?.projects.map((p) => (
            <ProjectMemory key={p.dir} p={p} />
          ))}
        </div>
      </Panel>
      {repo && <KnowInstructions repo={repo} />}
    </div>
  )
}

function ProjectMemory({ p }: { p: MemoryProject }) {
  const [open, setOpen] = useState<{ title: string; path: string; text: string }>()
  const dir = p.cwd ? `${p.cwd}` : p.dir
  return (
    <article className="flex flex-col gap-3 rounded-[10px] border border-border bg-surface-2 p-4">
      <header className="flex flex-wrap items-center gap-2">
        <RepoAvatar name={p.label} size="sm" />
        <h3 className="m-0 text-[15px] font-semibold">{p.label}</h3>
        {p.cwdExists === false && <Tag tone="warn">folder not found</Tag>}
        <span className="text-xs text-dim">
          {p.notes.length} note{p.notes.length === 1 ? '' : 's'}
        </span>
        {p.cwd && <span className="basis-full break-all font-mono text-xs text-dim">{p.cwd}</span>}
      </header>
      <Findings
        items={p.findings.map((f, i) => ({ key: `${f.rule}-${f.file}-${i}`, severity: f.severity, where: f.file, message: f.message, suggestion: f.suggestion }))}
        empty="Nothing to check here."
      />
      <CardGrid>
        {p.index && <FileCard title="MEMORY.md" badges={<Tag>index</Tag>} meta={`${p.index.lines} lines`} onOpen={() => setOpen({ title: 'MEMORY.md', path: `${dir} · memory`, text: p.index!.text })}>The index Claude reads first at the start of a session.</FileCard>}
        {p.notes.map((n) => (
          <FileCard
            key={n.file}
            title={n.name ?? n.file}
            onOpen={() => setOpen({ title: n.name ?? n.file, path: `${dir} · memory/${n.file}`, text: n.text })}
            badges={
              <>
                {n.type && <Tag>{TYPE_HINT[n.type] ? `${n.type}: ${TYPE_HINT[n.type]}` : n.type}</Tag>}
                {!n.indexed && <Tag tone="warn">not in index</Tag>}
              </>
            }
            meta={`~${formatTokens(n.tokens)} tokens${n.modifiedAt ? ` · ${timeAgo(n.modifiedAt)}` : ''}`}
          >
            {n.description}
          </FileCard>
        ))}
      </CardGrid>
      {open && <FileModal title={open.title} path={open.path} text={open.text} onClose={() => setOpen(undefined)} />}
    </article>
  )
}

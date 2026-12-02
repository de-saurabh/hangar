import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { LARGE_MEMORY_TOKENS, type MemoryFile, type RepoView } from '@hangar/shared'
import { api } from '../../api'
import { EmptyLine } from '../../components/Section'
import { Tag } from '../../components/Tag'
import { timeAgo } from '../../time'
import { FileModal } from './FileModal'
import { CardGrid, FileCard, Panel } from './Panel'

const KIND: Record<MemoryFile['kind'], string> = { user: 'Global', project: 'Project', local: 'Local', nested: 'Folder' }

/** The CLAUDE.md files Claude loads for this repo; click one to read it. */
export function KnowInstructions({ repo }: { repo: RepoView }) {
  const { data, isPending, error } = useQuery({ queryKey: ['memory', repo.id], queryFn: () => api.memory(repo.id) })
  const [open, setOpen] = useState<MemoryFile>()
  const files = data?.filter((f) => f.exists) ?? []
  const text = useQuery({ queryKey: ['know-instruction', repo.id, open?.path], queryFn: () => api.knowInstruction(repo.id, open!.path), enabled: !!open })

  return (
    <Panel title="Your instructions (CLAUDE.md)" count={files.length}>
      <p className="m-0 mb-3 text-[13px] text-muted">Files you wrote for Claude in {repo.name}, loaded in this order. Click one to read it.</p>
      {isPending && <EmptyLine>Loading…</EmptyLine>}
      {error && <p role="alert" className="m-0 text-sm text-error">Couldn't load CLAUDE.md files: {error.message}</p>}
      {data && files.length === 0 && <EmptyLine>No CLAUDE.md files found for this repo.</EmptyLine>}
      <CardGrid>
        {files.map((f) => (
          <FileCard
            key={f.path}
            title={f.label}
            onOpen={() => setOpen(f)}
            badges={
              <>
                <Tag>{KIND[f.kind]}</Tag>
                {(f.tokens ?? 0) > LARGE_MEMORY_TOKENS && <Tag tone="warn">large</Tag>}
              </>
            }
            meta={[f.tokens !== undefined ? `~${f.tokens.toLocaleString()} tokens` : '', f.lines !== undefined ? `${f.lines} lines` : '', f.modifiedAt ? timeAgo(f.modifiedAt) : ''].filter(Boolean).join(' · ')}
          >
            {f.error ?? (f.kind === 'nested' ? `Loaded when working in ${f.scopeDir}` : undefined)}
          </FileCard>
        ))}
      </CardGrid>
      {open && <FileModal title={open.label} path={open.path} text={text.data?.text} error={text.error?.message} onClose={() => setOpen(undefined)} />}
    </Panel>
  )
}

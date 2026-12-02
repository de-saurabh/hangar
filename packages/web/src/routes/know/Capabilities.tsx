import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { LIBRARY_KINDS, type LibraryItem, type LibraryKind, type McpServer, type RepoView } from '@hangar/shared'
import { api } from '../../api'
import { EmptyLine } from '../../components/Section'
import { Panel } from './Panel'
import { ScopeTag } from '../../components/ScopeTag'
import { Tag } from '../../components/Tag'

const KIND: Record<LibraryKind, { title: string; what: string }> = {
  skills: { title: 'Skills', what: 'Know-how Claude loads when a task calls for it.' },
  agents: { title: 'Agents', what: 'Specialists Claude can hand work to.' },
  commands: { title: 'Slash commands', what: 'Prompts you run yourself by typing /name.' },
  hooks: { title: 'Hooks', what: 'Commands that run automatically at set moments.' },
}

/** Ways to shape Claude, and where each one lives in Hangar. */
const LEVERS = [
  ['CLAUDE.md', 'Standing instructions Claude reads every session.', '/config'],
  ['Memory', 'Notes Claude keeps for itself.', null],
  ['Permissions', 'What it may run, never run, or must ask about.', '/config'],
  ['Skills, agents, commands', 'Reusable know-how, helpers and prompts.', '/library'],
  ['Hooks', 'Run your own commands on events.', '/config'],
  ['MCP servers', 'Tools and data from other programs.', '/config'],
] as const

/** What this repo can actually use right now, read from this machine rather than from a manual. */
export function KnowCapabilities({ repo }: { repo: RepoView | undefined }) {
  const library = useQuery({ queryKey: ['library'], queryFn: api.library })
  const mcp = useQuery({ queryKey: ['mcp', repo?.id], queryFn: () => api.mcp(repo!.id), enabled: !!repo })
  if (!repo) return <EmptyLine>Add a repo from "Manage repos" above to see what Claude can do in it.</EmptyLine>

  // This repo's own items plus the global ones every repo can use.
  const items = (library.data?.items ?? []).filter((i) => i.scope === 'user' || i.repoId === repo.id)
  const servers = (mcp.data?.servers ?? []).filter((s) => !s.overriddenBy)

  return (
    <div className="flex flex-col gap-6">
      <Panel title="Ways to shape Claude">
        <ul className="m-0 grid list-none grid-cols-1 gap-x-8 gap-y-2 p-0 min-[800px]:grid-cols-2">
          {LEVERS.map(([name, what, to]) => (
            <li key={name} className="text-[13.5px]">
              <b className="font-semibold">{name}.</b> <span className="text-muted">{what}</span>{' '}
              {to ? (
                <Link to={to} className="text-[13px]">
                  Open
                </Link>
              ) : (
                <span className="text-xs text-dim">(Memory tab)</span>
              )}
            </li>
          ))}
        </ul>
      </Panel>

      {library.error && <p role="alert" className="m-0 text-sm text-error">Couldn't read your skills and commands: {library.error.message}</p>}
      {(['skills', 'agents', 'commands', 'hooks'] as const satisfies readonly LibraryKind[]).map((k) => (
        <Capability key={k} kind={k} items={items.filter((i) => i.kind === k)} loading={library.isPending} />
      ))}

      <Panel title="MCP servers" count={servers.length}>
        <p className="m-0 mb-2 text-[13px] text-muted">Outside tools Claude can call in {repo.name}.</p>
        {mcp.isPending && <EmptyLine>Loading…</EmptyLine>}
        {mcp.data && servers.length === 0 && <EmptyLine>No MCP servers set up for this repo.</EmptyLine>}
        <ul className="m-0 list-none p-0">
          {servers.map((s) => (
            <ServerRow key={`${s.scope}:${s.name}`} s={s} />
          ))}
        </ul>
      </Panel>
    </div>
  )
}

function Capability({ kind, items, loading }: { kind: LibraryKind; items: LibraryItem[]; loading: boolean }) {
  const { title, what } = KIND[kind]
  return (
    <Panel title={title} count={items.length}>
      <p className="m-0 mb-2 text-[13px] text-muted">{what}</p>
      {loading && <EmptyLine>Loading…</EmptyLine>}
      {!loading && items.length === 0 && <EmptyLine>None found in ~/.claude or this repo.</EmptyLine>}
      <ul className="m-0 list-none p-0">
        {items.map((i) => (
          <li key={i.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-t border-border py-2 first:border-t-0">
            <span className="break-all font-mono text-[13.5px] font-semibold">{kind === 'commands' ? `/${i.name}` : i.name}</span>
            <Tag>{i.scope === 'user' ? 'Global' : (i.repoName ?? 'Repo')}</Tag>
            {i.description && <span className="basis-full text-[13px] text-soft">{i.description}</span>}
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function ServerRow({ s }: { s: McpServer }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-border py-2 first:border-t-0">
      <span className="font-mono text-[13.5px] font-semibold">{s.name}</span>
      <Tag>{s.transport}</Tag>
      <ScopeTag scope={s.scope} />
      {s.approval && s.approval !== 'approved' && <Tag tone="warn">{s.approval === 'rejected' ? 'rejected' : 'not approved yet'}</Tag>}
      <span className="basis-full break-all font-mono text-xs text-dim">{s.url ?? s.command ?? ''}</span>
    </li>
  )
}

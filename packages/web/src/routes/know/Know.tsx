import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../../api'
import { PageHeader } from '../../components/PageHeader'
import { Tabs } from '../../components/Tabs'
import { useScope } from '../../scope'
import { KnowCapabilities } from './Capabilities'
import { KnowMemory } from './Memory'
import { KnowRules } from './Rules'

type View = 'memory' | 'rules' | 'capabilities'

const TABS = [
  { id: 'memory', label: 'Memory' },
  { id: 'rules', label: 'Rules' },
  { id: 'capabilities', label: 'What Claude can do' },
] as const satisfies readonly { id: View; label: string }[]

/**
 * What Claude remembers, the rules you have set, and what it can do in your
 * repos. Read-only: Hangar points at things worth a look, you decide.
 */
export function KnowPage() {
  const [view, setView] = useState<View>('memory')
  const [scope] = useScope()
  const repos = useQuery({ queryKey: ['repos'], queryFn: api.repos })
  // Rules and capabilities are about one repo: the selected one, else the first.
  const repo = repos.data?.find((r) => r.id === scope) ?? repos.data?.[0]

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Know your Claude" subtitle="What Claude remembers, the rules you have set, and what it can do here. Hangar only reads and points things out." />
      <Tabs label="Know your Claude" tabs={TABS} value={view} onChange={setView}>
        {view === 'memory' && <KnowMemory repo={repo} />}
        {view === 'rules' && <KnowRules repo={repo} />}
        {view === 'capabilities' && <KnowCapabilities repo={repo} />}
      </Tabs>
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api'
import { Button } from '../components/Button'

/** Browse the machine's folders one level at a time and pick one. Starts in the home folder. */
export function FolderBrowser({ onPick, busy }: { onPick: (path: string) => void; busy?: boolean }) {
  const [path, setPath] = useState<string | undefined>()
  const { data, error, isFetching } = useQuery({ queryKey: ['dirs', path], queryFn: () => api.dirs(path), retry: false })

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Button variant="secondary" className="min-h-7 px-2 text-xs" disabled={!data?.parent} onClick={() => setPath(data?.parent)} aria-label="Up one folder">
          ↑ Up
        </Button>
        <p className="m-0 min-w-0 flex-1 truncate font-mono text-xs text-muted" title={data?.path}>
          {data?.path ?? '…'}
        </p>
      </div>
      <ul aria-label="Folders" className="m-0 max-h-56 list-none overflow-y-auto rounded-lg border border-border bg-bg p-1">
        {data?.entries.map((e) => (
          <li key={e.name}>
            <button
              type="button"
              onClick={() => setPath(`${data.path.replace(/[\\/]$/, '')}${data.path.includes('\\') ? '\\' : '/'}${e.name}`)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-[13px] text-text hover:bg-hover"
            >
              <span className="truncate">📁 {e.name}</span>
              {e.isRepo && <span className="shrink-0 text-[11px] text-running">repo</span>}
            </button>
          </li>
        ))}
        {data && data.entries.length === 0 && <li className="p-2 text-xs text-muted">No subfolders</li>}
        {error && (
          <li role="alert" className="p-2 text-xs text-error">
            {error.message}
          </li>
        )}
      </ul>
      <Button variant="primary" disabled={!data || busy || isFetching} onClick={() => data && onPick(data.path)}>
        Add this folder
      </Button>
    </div>
  )
}

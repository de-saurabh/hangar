import { useState } from 'react'
import { Button } from '../../components/Button'
import { Segmented } from '../../components/Controls'
import { ModalDialog } from '../../components/ModalDialog'
import { Markdown } from './Markdown'

type Mode = 'rendered' | 'raw'

/** A file's content in a modal, rendered as markdown with a raw view. `text` is undefined while loading; `error` replaces it. */
export function FileModal({ title, path, text, error, onClose }: { title: string; path?: string | undefined; text: string | undefined; error?: string | undefined; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>('rendered')
  return (
    <ModalDialog title={title} onClose={onClose} actions={(close) => <Button onClick={close}>Close</Button>}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {path ? <p className="m-0 min-w-0 break-all font-mono text-xs text-dim">{path}</p> : <span />}
        <Segmented
          label="View"
          value={mode}
          onChange={setMode}
          options={[
            ['rendered', 'Rendered'],
            ['raw', 'Raw'],
          ]}
        />
      </div>
      {error ? (
        <p role="alert" className="m-0 text-sm text-error">{error}</p>
      ) : text === undefined ? (
        <p className="m-0 text-sm text-muted">Loading…</p>
      ) : text === '' ? (
        <p className="m-0 text-sm text-dim">(empty file)</p>
      ) : (
        <div className="max-h-[65vh] overflow-auto rounded-md border border-border p-4">
          {mode === 'rendered' ? <Markdown text={text} /> : <pre className="m-0 whitespace-pre-wrap break-words font-mono text-xs">{text}</pre>}
        </div>
      )}
    </ModalDialog>
  )
}

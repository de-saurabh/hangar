import { ModalDialog } from '../../components/ModalDialog'
import { Button } from '../../components/Button'

/** A file's content in a modal. `text` is undefined while loading; `error` replaces it. */
export function FileModal({ title, path, text, error, onClose }: { title: string; path?: string | undefined; text: string | undefined; error?: string | undefined; onClose: () => void }) {
  return (
    <ModalDialog title={title} onClose={onClose} actions={(close) => <Button onClick={close}>Close</Button>}>
      {path && <p className="m-0 break-all font-mono text-xs text-dim">{path}</p>}
      {error ? (
        <p role="alert" className="m-0 text-sm text-error">{error}</p>
      ) : text === undefined ? (
        <p className="m-0 text-sm text-muted">Loading…</p>
      ) : (
        <pre className="m-0 max-h-[65vh] overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-bg p-3 font-mono text-xs">{text === '' ? '(empty file)' : text}</pre>
      )}
    </ModalDialog>
  )
}

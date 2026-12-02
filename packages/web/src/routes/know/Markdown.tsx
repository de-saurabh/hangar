import type { ComponentProps } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

const FRONT = /^﻿?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/

/** Splits a leading `---` block into rows, leaving the rest as the body. */
function splitFrontMatter(text: string): { rows: [string, string][]; body: string } {
  const m = FRONT.exec(text)
  if (!m) return { rows: [], body: text }
  const rows: [string, string][] = []
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^(\s*)([A-Za-z][\w-]*):\s*(.*)$/.exec(line)
    if (kv) rows.push([`${kv[1]!.length ? '· ' : ''}${kv[2]}`, kv[3]!])
  }
  return { rows, body: text.slice(m[0].length) }
}

const code = 'rounded bg-subtle px-1 py-px font-mono text-[0.9em]'

// Images are not loaded: Hangar makes no network requests on its own.
const components: Components = {
  h1: (p) => <h1 className="mb-3 mt-6 border-b border-border pb-1.5 text-xl font-semibold first:mt-0" {...p} />,
  h2: (p) => <h2 className="mb-2 mt-5 border-b border-border pb-1 text-lg font-semibold first:mt-0" {...p} />,
  h3: (p) => <h3 className="mb-2 mt-4 text-base font-semibold first:mt-0" {...p} />,
  h4: (p) => <h4 className="mb-1.5 mt-3 text-sm font-semibold first:mt-0" {...p} />,
  p: (p) => <p className="my-2 leading-relaxed" {...p} />,
  ul: (p) => <ul className="my-2 list-disc pl-6" {...p} />,
  ol: (p) => <ol className="my-2 list-decimal pl-6" {...p} />,
  li: (p) => <li className="my-0.5 leading-relaxed" {...p} />,
  blockquote: (p) => <blockquote className="my-3 border-l-[3px] border-border pl-3 text-muted" {...p} />,
  hr: () => <hr className="my-4 border-border" />,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer noopener" className="text-accent underline-offset-2 hover:underline">
      {children}
    </a>
  ),
  img: ({ alt }) => <span className="text-dim">[image{alt ? `: ${alt}` : ''}]</span>,
  pre: (p) => <pre className="my-3 overflow-auto rounded-md border border-border bg-bg p-3 font-mono text-xs leading-relaxed" {...p} />,
  code: ({ className, children, ...rest }: ComponentProps<'code'>) =>
    className?.startsWith('language-') ? (
      <code className={className} {...rest}>
        {children}
      </code>
    ) : (
      <code className={code} {...rest}>
        {children}
      </code>
    ),
  table: (p) => (
    <div className="my-3 overflow-auto">
      <table className="w-full border-collapse text-[13px]" {...p} />
    </div>
  ),
  th: (p) => <th className="border border-border bg-subtle px-2.5 py-1.5 text-left font-semibold" {...p} />,
  td: (p) => <td className="border border-border px-2.5 py-1.5 align-top" {...p} />,
}

/** Renders markdown the way a reader expects: headings, lists, tables, code. Raw HTML is never rendered. */
export function Markdown({ text }: { text: string }) {
  const { rows, body } = splitFrontMatter(text)
  return (
    <div className="text-[14px] text-text">
      {rows.length > 0 && (
        <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 rounded-lg border border-border bg-bg p-3 text-[13px]">
          {rows.map(([k, v], i) => (
            <div key={`${k}-${i}`} className="contents">
              <dt className="font-mono text-dim">{k}</dt>
              <dd className="m-0 break-words text-soft">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {body}
      </ReactMarkdown>
    </div>
  )
}

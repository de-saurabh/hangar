import type { Express } from 'express'
import type { AppContext } from '../context.js'

/** The live session snapshot, and the server-sent event stream the UI keeps open. */
export function liveRoutes(app: Express, { live }: AppContext): void {
  app.get('/api/live', async (_req, res) => {
    await live.poll()
    res.set('Cache-Control', 'no-store').json(live.snapshot())
  })

  /** Server-sent events: a full live snapshot on connect and after every change. */
  app.get('/api/events', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    res.flushHeaders()
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    send('live', live.snapshot())
    const onUpdate = (s: unknown) => send('live', s)
    const onTransition = (x: unknown) => send('transition', x)
    const onAttention = (x: unknown) => send('attention', x)
    live.on('update', onUpdate)
    live.on('transition', onTransition)
    live.on('attention', onAttention)
    const beat = setInterval(() => res.write(': keep-alive\n\n'), 20_000)
    req.on('close', () => {
      clearInterval(beat)
      live.off('update', onUpdate)
      live.off('transition', onTransition)
      live.off('attention', onAttention)
    })
  })
}

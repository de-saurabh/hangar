import type { ErrorRequestHandler, RequestHandler } from 'express'
import { RepoError } from '../config.js'

const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i

function isLoopbackOrigin(origin: string): boolean {
  try {
    return LOOPBACK_HOST.test(new URL(origin).host)
  } catch {
    return false
  }
}

/**
 * DNS-rebinding / CSRF guard. Hangar only listens on 127.0.0.1, but a hostile
 * web page could still point a DNS name at it or fire cross-site requests.
 * Reject any request whose Host (or Origin, if sent) is not loopback.
 */
export const loopbackOnly: RequestHandler = (req, res, next) => {
  const host = req.headers.host ?? ''
  const origin = req.headers.origin
  if (!LOOPBACK_HOST.test(host) || (origin !== undefined && !isLoopbackOrigin(origin))) {
    res.status(403).json({ error: 'Forbidden' })
    return
  }
  next()
}

export const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof RepoError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  if (err instanceof SyntaxError) {
    res.status(400).json({ error: 'Invalid JSON' })
    return
  }
  // Never log request bodies or transcript content; message only.
  console.error('[hangar] internal error:', err instanceof Error ? err.message : 'unknown')
  res.status(500).json({ error: 'Internal error' })
}

import { createApp } from '../server/index.js'

const app = createApp({ serveStatic: false })

export function handlerFor(route) {
  return (req, res) => {
    const queryStart = req.url?.indexOf('?') ?? -1
    const query = queryStart >= 0 ? req.url.slice(queryStart) : ''
    req.url = `${route}${query}`
    return app(req, res)
  }
}

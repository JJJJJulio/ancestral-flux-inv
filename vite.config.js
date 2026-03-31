import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'corpus-images',
      configureServer(server) {
        server.middlewares.use('/corpus/images', (req, res, next) => {
          const file = resolve('corpus/images', req.url.replace(/^\//, ''))
          if (existsSync(file)) {
            res.end(readFileSync(file))
          } else {
            next()
          }
        })
      },
    },
  ],
})

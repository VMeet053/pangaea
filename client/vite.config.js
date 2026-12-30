import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import uiLanguageBabel from './ui-language-babel.js'

const desktopUiVersion = {
  name: 'pangaea-desktop-ui-version',
  generateBundle(_options, bundle) {
    const files = Object.entries(bundle)
      .filter(([fileName]) => fileName !== 'desktop-version.json')
      .map(([fileName, output]) => {
        const content = output.type === 'chunk' ? output.code : output.source
        const contentHash = createHash('sha256').update(content).digest('hex')
        return `${fileName}:${contentHash}`
      })
      .sort()
      .join('\n')

    const version = createHash('sha256').update(files).digest('hex').slice(0, 20)
    this.emitFile({
      type: 'asset',
      fileName: 'desktop-version.json',
      source: JSON.stringify({ version }),
    })
  },
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react({ babel: { plugins: [uiLanguageBabel] } }), desktopUiVersion],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      }
    }
  }
})

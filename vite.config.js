import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The three large libraries get their own chunks: they download in parallel
// with the editor and stay cached when only the app's code changes.
const VENDOR_CHUNKS = [
  ['pdfjs', '/node_modules/pdfjs-dist/'],
  ['pdf-lib', '/node_modules/pdf-lib/'],
  ['pdf-lib', '/node_modules/@pdf-lib/standard-fonts/'],
  ['fabric', '/node_modules/fabric/'],
]

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          return VENDOR_CHUNKS.find(([, path]) => id.includes(path))?.[0]
        },
      },
    },
  },
})

import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

import { readFileSync } from 'node:fs'
// Языковые модели и движок OCR загружаются только при выборе фотографии.
export default defineConfig({
  plugins: [
    tailwindcss(),
    {
      name: 'local-ocr',
      generateBundle() {
        const assets = {
          'worker.min.js': 'tesseract.js/dist/worker.min.js',
          'core.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
        }
        for (const lang of ['eng', 'rus', 'uzb']) {
          const name = lang + '.traineddata.gz'
          assets[name] =
            '@tesseract.js-data/' + lang + '/4.0.0_best_int/' + name
        }
        for (const [name, path] of Object.entries(assets))
          this.emitFile({
            type: 'asset',
            fileName: 'ocr/' + name,
            source: readFileSync('node_modules/' + path),
          })
      },
    },
  ],
})

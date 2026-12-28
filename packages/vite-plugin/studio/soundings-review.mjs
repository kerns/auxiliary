// Serve a disposable Studio entry alongside the running Soundings dev site.
// Nothing in Soundings, its visitor build or the packaged editor imports Studio.
import { build } from 'vite'
import { resolve } from 'node:path'

await build({
  configFile: false,
  root: import.meta.dirname,
  publicDir: false,
  base: './',
  build: {
    outDir: '../../../examples/soundings/dist',
    emptyOutDir: false,
    rolldownOptions: {
      input: resolve(import.meta.dirname, 'review.html'),
      output: { entryFileNames: 'review.js', assetFileNames: 'review.[ext]' },
      onwarn(message, warn) {
        if (message.code !== 'MODULE_LEVEL_DIRECTIVE') warn(message)
      },
    },
  },
})

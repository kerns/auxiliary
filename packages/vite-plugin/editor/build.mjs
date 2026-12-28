import { build } from 'vite'
await build({
  root: import.meta.dirname,
  configFile: false,
  base: './',
  publicDir: false,
  build: {
    outDir: '../dist/ui',
    emptyOutDir: true,
    license: { fileName: 'THIRD-PARTY-NOTICES.md' },
    rolldownOptions: {
      onwarn(message, warn) {
        if (message.code === 'MODULE_LEVEL_DIRECTIVE' && message.message.includes('use client')) return
        warn(message)
      },
      output: {
        entryFileNames: 'editor.js',
        chunkFileNames: '[name].js',
        assetFileNames: (asset) =>
          asset.names.includes('ImageField.css')
            ? 'images.css'
            : asset.names.includes('MarkdownBlocks.css')
              ? 'blocks.css'
              : 'editor.[ext]',
      },
    },
  },
})

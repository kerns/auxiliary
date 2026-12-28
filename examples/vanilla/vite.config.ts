import { defineConfig } from 'vite'
import { auxiliary } from 'vite-plugin-auxiliary'

export default defineConfig({
  plugins: [
    auxiliary({
      file: 'content/home.json',
      fields: ['title', 'body'],
      editor: { field: 'title' },
    }),
  ],
})

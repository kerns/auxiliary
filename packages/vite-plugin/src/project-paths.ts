import { lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Conflict } from './errors.js'

export const draftDeclaration = (name: string) => 'auxiliary/collections/' + name + '.json'

// Check each parent before reading existing bytes. The exclusive writer checks
// again, including parents that appeared since preview.
export async function existing(root: string, file: string, directory = false) {
  let path = root
  const parts = file.split('/')
  for (const [index, part] of parts.entries()) {
    path = resolve(path, part)
    const stat = await lstat(path).catch(error => {
      if (error.code !== 'ENOENT') throw error
      return undefined
    })
    if (!stat) return false
    if (stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1)))
      throw Error('Use unlinked files and directories for ' + file)
    if (stat.isDirectory() !== (directory || index < parts.length - 1))
      throw new Conflict('A file or directory blocks setup at ' + parts.slice(0, index + 1).join('/'))
  }
  return true
}

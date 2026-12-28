// The choice belongs to the tab, never to the draft or the site files.
const key = 'auxiliary:preview-mode'
export type PreviewMode = 'Drafts' | 'Saved'
function initial(): PreviewMode {
  try {
    if (sessionStorage.getItem(key) === 'Saved') return 'Saved'
  } catch {
    // Storage is optional.
  }
  return 'Drafts'
}

export let previewMode = initial()

export function choosePreview(mode: PreviewMode) {
  previewMode = mode
  try {
    sessionStorage.setItem(key, mode)
  } catch {
    // The choice still works for the life of this editor.
  }
  window.parent.dispatchEvent(new Event('auxiliary:refresh'))
}

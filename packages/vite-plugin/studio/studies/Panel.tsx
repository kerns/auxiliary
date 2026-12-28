import '../page.css'

export default function Panel() {
  const name = location.pathname.split('/').filter(Boolean).at(-1)
  return (
    <>
      <div id="page" />
      <iframe
        src={name === 'shell' ? '/studio/frame' : '/studio/frame?' + name}
        title={name === 'sections' ? 'Sections' : name === 'blocks' ? 'Article blocks' : 'Editing panel'}
      />
    </>
  )
}

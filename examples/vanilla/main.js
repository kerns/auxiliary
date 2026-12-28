import page from 'virtual:aux/page'

function render(data) {
  document.title = data.title
  document.querySelector('h1').textContent = data.title
  document.querySelector('p').textContent = data.body
}

render(page)
if (import.meta.hot) {
  window.addEventListener('auxiliary:preview', ({ detail }) => {
    document.title = detail.value
    document.querySelector('h1').textContent = detail.value
  })
  window.dispatchEvent(new Event('auxiliary:refresh'))
  import.meta.hot.accept('virtual:aux/page', (update) => {
    if (update) render(update.default)
    window.dispatchEvent(new Event('auxiliary:refresh'))
  })
}

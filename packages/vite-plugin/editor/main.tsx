import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import App from './App'
import './style.css'

// Install the real panel dimensions before the host drops its first-paint rule.
const element = document.getElementById('editor')
if (!element) throw Error('Missing editor container')
const root = createRoot(element)
flushSync(() => root.render(<App />))

// Release listeners on the host document and the space reserved by the dock.
window.addEventListener('auxiliary:unmount', () => root.unmount(), { once: true })

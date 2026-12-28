import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './native.js'

// Browsers change a focused number field's value when you scroll over it, which
// silently altered pay amounts. Drop focus instead, so the page just scrolls and
// the value stays as typed. Applies to every number field in the app.
document.addEventListener('wheel', (event) => {
  const el = document.activeElement
  if (el && el.type === 'number' && el === event.target) el.blur()
}, { capture: true, passive: true })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

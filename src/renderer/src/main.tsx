import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/silkscreen/400.css'
import '@fontsource/silkscreen/700.css'
import './styles/index.css'
import App from './App'

// Apply the last known theme before React mounts so the boot screen matches
// instead of flashing light and switching once settings load.
try {
  const theme = window.localStorage.getItem('glastra.theme')
  if (theme === 'dark' || theme === 'light') {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
  }
} catch {
  // localStorage can be unavailable; the default light theme still renders.
}

const container = document.getElementById('root')

if (!container) {
  throw new Error('Root element not found')
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
)

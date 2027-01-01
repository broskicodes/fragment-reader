import { createRoot } from 'react-dom/client'
import '@fontsource-variable/source-serif-4/standard.css'
import '@fontsource-variable/source-serif-4/standard-italic.css'

const root = createRoot(document.getElementById('root')!)
if (location.pathname.replace(/\/$/, '') === '/dashboard') {
  document.title = 'Reading activity · Fragments'
  const { default: Dashboard } = await import('./dashboard.tsx')
  root.render(<Dashboard />)
} else {
  const { default: Reader } = await import('./reader.tsx')
  root.render(<Reader />)
}

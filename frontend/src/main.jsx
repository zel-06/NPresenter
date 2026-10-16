import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import DialogProvider from './Dialogs'
import Operator from './Operator'
import Output from './Output'
import Remote from './Remote'
import StageDisplay from './StageDisplay'
import { storedTheme } from './theme'
import './styles.css'

const PAGES = { '/output': Output, '/remote': Remote, '/stage': StageDisplay }
const Page = PAGES[window.location.pathname.replace(/\/$/, '')] ?? Operator

// Set before the first paint so the page doesn't flash the wrong theme.
document.documentElement.dataset.theme = storedTheme()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <DialogProvider>
      <Page />
    </DialogProvider>
  </StrictMode>,
)

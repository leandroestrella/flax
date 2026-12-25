import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { BrowserRouter } from 'react-router-dom'
import { BusyProvider, MascotProvider, TooltipProvider } from '@lndrstrll/pomuku-ui'
import './index.css'
import i18n from './i18n'
import App from './App'
import { ApplicationsProvider } from './api/ApplicationsProvider'
import { AuthProvider } from './auth/AuthProvider'
import { visit } from './backend'

visit()

// The mascot in every size the shared components draw it at: the still for
// places that shouldn't move and for visitors who ask for less motion, a small
// cut of the animation for the footer, and the whole of it for the hover.
// See docs/updating-the-mascot.md.
const MASCOT = { still: '/flax.png', footer: '/flax-footer.gif', large: '/flax.gif' }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <BrowserRouter>
        <MascotProvider images={MASCOT}>
          <BusyProvider>
            <TooltipProvider delayDuration={200}>
              <AuthProvider>
                {/* Applications load once, above the routes: the list and a
                    detail page share one copy, so opening a row costs no
                    round trip. */}
                <ApplicationsProvider>
                  <App />
                </ApplicationsProvider>
              </AuthProvider>
            </TooltipProvider>
          </BusyProvider>
        </MascotProvider>
      </BrowserRouter>
    </I18nextProvider>
  </StrictMode>,
)

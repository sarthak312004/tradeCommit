import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { JournalContextProvider } from './context/journalContextProvider.jsx'
import Home from './Home.jsx'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import MainJournal from './pages/MainJournal.jsx'
import LazyHomePage from './pages/LazyHomePage.jsx'
import AuthPage from './pages/AuthPage.jsx'
import MarketResearchPage from './pages/MarketResearchPage.jsx'
import OnboardingPage from './pages/OnboardingPage.jsx'
import BillingPage from './pages/BillingPage.jsx'
import TermsPage from './pages/TermsPage.jsx'
import PrivacyPage from './pages/PrivacyPage.jsx'
import RefundPolicyPage from './pages/RefundPolicyPage.jsx'
import CancellationPolicyPage from './pages/CancellationPolicyPage.jsx'
import ContactPage from './pages/ContactPage.jsx'
import PwaShell from './components/pwa/PwaShell.jsx'
import { Analytics } from '@vercel/analytics/react'

const router = createBrowserRouter([
  {
    path:'/auth',
    element:<AuthPage/>
  },
  {
    path:'/terms',
    element:<TermsPage/>
  },
  {
    path:'/privacy',
    element:<PrivacyPage/>
  },
  {
    path:'/refund-policy',
    element:<RefundPolicyPage/>
  },
  {
    path:'/cancellation-policy',
    element:<CancellationPolicyPage/>
  },
  {
    path:'/contact',
    element:<ContactPage/>
  },
  {
    path:'/onboarding',
    element:<OnboardingPage/>
  },
  {
    path:'/',
    element:<Home/>,
    children:[
      {
        path:'',
        element:<MainJournal/>
      },
      {
        path:'home',
        element:<LazyHomePage/>
      },
      {
        path:'calendar',
        element:<MainJournal/>
      },
      {
        path:'analysis',
        element:<MainJournal/>
      },
      {
        path:'planner/:plannerId',
        element:<Navigate to='/' replace/>
      },
      {
        path:'market-research',
        element:<MarketResearchPage/>
      },
      {
        path:'billing',
        element:<BillingPage/>
      },
      {
        path:'billing/success',
        element:<BillingPage/>
      },
    ]
  },
  {
    path:'*',
    element:<Navigate to='/' replace/>
  }
])
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <JournalContextProvider>
      <RouterProvider router={router}/>
    </JournalContextProvider>
    <PwaShell />
    <Analytics />
  </StrictMode>,
)

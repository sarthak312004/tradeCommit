import { useCallback, useContext, useEffect, useState } from 'react'
import Sidebar from './components/sidebar/Sidebar'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import { fetchPrefetched } from './utils/prefetch'
import { SessionError, SessionLoading } from './components/common/SessionScreen'
import DemoFlywheel from './components/demoFlywheel/DemoFlywheel'
import OnboardingGuide from './components/onboardingGuide/OnboardingGuide'
import { DeepFocusProvider } from './context/DeepFocusProvider'
import GuidanceProvider from './context/GuidanceProvider'
import DeepFocusDock from './components/rightContainer/planner/DeepFocusDock'
import ToastHost from './components/common/ToastHost'
import { UpgradeHost } from './components/common/UpgradeModal'
import { MOBILE_MEDIA_QUERY, useIsMobile } from './hooks/useMediaQuery'
import { journalContext } from './context/Context'
import { useProfile } from './hooks/useProfile'
import { getDemoFlywheelState, isDemoFlywheelFinished } from './utils/demoFlywheel'
import { savedTrades } from './utils/homeStats'

const AUTH_CHECK_TIMEOUT_MS = 60_000

const withTimeout = (promise) => {
  let timeoutId
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('Session check timed out')), AUTH_CHECK_TIMEOUT_MS)
  })

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId))
}

function Home() {
  const navigate = useNavigate()
  const location = useLocation()
  const { journals, isLoading: journalsLoading } = useContext(journalContext)
  const { profile } = useProfile()
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  // below `md` the sidebar is a slide-over menu that sits on top of the page instead of beside it
  const isMobile = useIsMobile()
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false)
  const navOpen = isMobile ? isMobileNavOpen : isSidebarOpen
  const setNavOpen = isMobile ? setIsMobileNavOpen : setIsSidebarOpen
  // which sidebar create form is open ('journals' | null); lifted so empty states open the same create form
  const [openFormSection, setOpenFormSection] = useState(null)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [needsOnboarding, setNeedsOnboarding] = useState(false)
  const [authError, setAuthError] = useState(false)
  const [authCheckAttempt, setAuthCheckAttempt] = useState(0)
  const [username, setUsername] = useState('')

  useEffect(() => {
    let isCurrent = true

    const checkAuth = async () => {
      try {
        const res = await withTimeout(fetchPrefetched('auth', '/api/v1/auth/check'))
        if (!isCurrent) return

        if (res.status === 401) {
          setIsAuthenticated(false)
          return
        }

        if (!res.ok) throw new Error(`Session check failed (${res.status})`)

        const payload = await withTimeout(res.json())
        if (!isCurrent) return

        setIsAuthenticated(true)
        setNeedsOnboarding(payload?.data?.user?.onboardingCompleted === false)
        setUsername(String(payload?.data?.user?.username ?? '').toLowerCase())
        setAuthError(false)
      } catch {
        if (isCurrent) {
          setIsAuthenticated(false)
          setAuthError(true)
        }
      } finally {
        if (isCurrent) setIsCheckingAuth(false)
      }
    }

    checkAuth()

    return () => {
      isCurrent = false
    }
  }, [authCheckAttempt])

  const openCreateForm = useCallback((section) => {
    setNavOpen(true)
    setOpenFormSection(section)
  }, [setNavOpen])

  const openMobileNav = useCallback(() => setIsMobileNavOpen(true), [])

  // Growing past the breakpoint (rotating a tablet) must not leave the slide-over "open".
  useEffect(() => {
    const media = window.matchMedia(MOBILE_MEDIA_QUERY)
    const closeOnDesktop = (event) => {
      if (!event.matches) setIsMobileNavOpen(false)
    }
    media.addEventListener('change', closeOnDesktop)
    return () => media.removeEventListener('change', closeOnDesktop)
  }, [])

  const retryAuthCheck = () => {
    setAuthError(false)
    setIsCheckingAuth(true)
    setAuthCheckAttempt((attempt) => attempt + 1)
  }

  useEffect(() => {
    const handleAuthExpired = () => setIsAuthenticated(false)
    window.addEventListener('auth-expired', handleAuthExpired)
    return () => window.removeEventListener('auth-expired', handleAuthExpired)
  }, [])

  useEffect(() => {
    if (!isAuthenticated || needsOnboarding || !username) return

    const sessionStartedKey = 'tradecommit:session-started'
    let started = false
    try {
      started = window.sessionStorage.getItem(sessionStartedKey) === '1'
      if (!started) window.sessionStorage.setItem(sessionStartedKey, '1')
    } catch {
      started = false
    }

    if (started) return

    let homeDefault = false
    try {
      homeDefault = window.localStorage.getItem(`tradecommit:home-default:${username}`) === '1'
    } catch {
      homeDefault = false
    }

    if (homeDefault && location.pathname !== '/home') {
      navigate('/home', { replace: true })
    }
  }, [isAuthenticated, needsOnboarding, username, location.pathname, navigate])

  useEffect(() => {
    if (!isAuthenticated || needsOnboarding || journalsLoading || !profile?.username) return

    const demoState = getDemoFlywheelState(profile.username) ?? profile.demoFlywheel ?? null
    if (!isDemoFlywheelFinished(demoState)) return

    const hasLoggedTrade = journals.some((journal) =>
      journal.mode !== 'backtest' && savedTrades(journal).length > 0
    )
    if (!hasLoggedTrade) return

    try {
      window.localStorage.setItem(
        `tradecommit:home-default:${String(profile.username).toLowerCase()}`,
        '1'
      )
    } catch {
      // Browser storage being unavailable does not affect the current session.
    }
  }, [isAuthenticated, needsOnboarding, journalsLoading, profile, journals])

  if (isCheckingAuth) return <SessionLoading />

  if (authError) return <SessionError onRetry={retryAuthCheck} />

  if (!isAuthenticated) {
    return <Navigate to="/auth" replace />
  }

  if (needsOnboarding) {
    return <Navigate to="/onboarding" replace />
  }

  return (
    <DeepFocusProvider>
    <GuidanceProvider>
    <>
      <div className="fixed inset-0 flex overflow-hidden bg-canvas text-zinc-900 transition-colors duration-200 dark:bg-night dark:text-zinc-100">
        {isMobile && (
          <div
            aria-hidden="true"
            onClick={() => setIsMobileNavOpen(false)}
            className={`fixed inset-0 z-[35] bg-black/40 transition-opacity duration-300 motion-reduce:transition-none ${isMobileNavOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
          />
        )}

        <Sidebar
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          isMobile={isMobile}
          isMobileOpen={isMobileNavOpen}
          onMobileClose={() => setIsMobileNavOpen(false)}
          openFormSection={openFormSection}
          setOpenFormSection={setOpenFormSection}
        />

        <main className="tc-ambient relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <Outlet context={{ isSidebarOpen, openCreateForm, openMobileNav }} />
        </main>
      </div>

      <DeepFocusDock />
      <ToastHost />
      <UpgradeHost />
      <DemoFlywheel />
      <OnboardingGuide isNavOpen={navOpen} setNavOpen={setNavOpen} autoCloseNav={isMobile} openCreateForm={openCreateForm} />
    </>
    </GuidanceProvider>
    </DeepFocusProvider>
  )
}

export default Home
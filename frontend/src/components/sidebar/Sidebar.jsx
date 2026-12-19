import { Suspense, lazy, useContext, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useLocation, useNavigate } from "react-router"
import { journalContext } from "../../context/Context"
import JournalCard from "./JournalCard"
import JournalCreateForm from "./JournalCreateForm"
import DialogSkeleton from "../common/DialogSkeleton"
import SidebarSection from "./SidebarSection"
import GuardrailsDrawer from "./GuardrailsDrawer"
import { ThemeCycleButton, ThemeSegmented } from "./ThemeToggle"
import { useFeedbackPrompt } from "../../hooks/useFeedbackPrompt"
import { usePwa } from "../../hooks/usePwa"
import { usePlan } from "../../hooks/usePlan"
import { useTheme } from "../../hooks/useTheme"
import { openUpgrade } from "../../utils/upgrade"
import { ChevronsLeftIcon, CloseIcon, DownloadIcon, FileIcon, LogoutIcon, MessageSquareIcon } from "../../utils/Icons.jsx"
import { EASE, FADE_BASE, fade, ghostBtn } from "./sidebarStyles"

const FeedbackDialog = lazy(() => import("../feedback/FeedbackDialog"))

function Sidebar({ isSidebarOpen: isSidebarOpenProp, setIsSidebarOpen, isMobile = false, isMobileOpen = false, onMobileClose, openFormSection, setOpenFormSection }) {
  // on phones the sidebar is a slide-over menu: always the full (expanded) layout, shown or hidden as a whole
  const isSidebarOpen = isMobile ? true : isSidebarOpenProp
  const { journals, selectedJournal, selectJournal } = useContext(journalContext)
  const { theme, setTheme } = useTheme()
  const { showInstallNudge, isPromptingInstall, requestInstall, dismissInstallEntry } = usePwa()
  const { entitlements, loading: planLoading } = usePlan()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  // which page is showing decides which section highlights its selected row
  const activeJournalId = pathname === "/market-research" || pathname === "/home" ? null : selectedJournal?.id ?? null

  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false)
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false)
  const [isGuardrailsOpen, setIsGuardrailsOpen] = useState(false)

  // pops the feedback dialog up by itself once, after the user's first 10 trades
  const tradeCount = journals.reduce((total, journal) => total + (journal.trades ?? []).filter((trade) => !trade.isDraft).length, 0)
  const { isPromptOpen, closePrompt } = useFeedbackPrompt(tradeCount)

  useEffect(() => {
    if (!isLogoutConfirmOpen) return
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !isLoggingOut) setIsLogoutConfirmOpen(false)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isLogoutConfirmOpen, isLoggingOut])

  const toggleSidebar = () => (isMobile ? onMobileClose?.() : setIsSidebarOpen((prev) => !prev))
  const openHome = () => {
    navigate("/home")
    if (isMobile) onMobileClose?.()
  }
  const openMarketResearch = () => {
    navigate("/market-research")
    if (isMobile) onMobileClose?.()
  }

  // Escape puts the slide-over away (unless a dialog opened from it is using the key)
  useEffect(() => {
    if (!isMobile || !isMobileOpen || isLogoutConfirmOpen || isFeedbackOpen) return undefined
    const onKeyDown = (event) => {
      if (event.key === "Escape") onMobileClose?.()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isMobile, isMobileOpen, isLogoutConfirmOpen, isFeedbackOpen, onMobileClose])

  // choosing a journal is the end of the menu's job on a phone
  const handleSectionsClick = (event) => {
    if (isMobile && event.target.closest("[data-nav-select]")) onMobileClose?.()
  }

  // Uses the existing POST /api/v1/auth/logout controller (clears cookies + refresh token).
  const handleLogout = async () => {
    if (isLoggingOut) return
    setIsLoggingOut(true)
    try {
      await fetch("/api/v1/auth/logout", {
        method: "POST",
        credentials: "include",
      })
    } catch {
      /* network failure: still leave the session view */
    } finally {
      try { window.sessionStorage.removeItem("tradecommit:session-started") } catch { /* continue */ }
      window.dispatchEvent(new Event("auth-state-changed"))
      navigate("/auth", { replace: true })
    }
  }

  // limits come from the plan's entitlements (null = unlimited, so no counter); the server enforces them too
  const maxJournals = planLoading ? null : entitlements?.maxJournals ?? null
  const journalsAtLimit = maxJournals !== null && journals.length >= maxJournals

  const journalRailItems = journals.map((journal) => ({
    id: journal.id,
    label: journal.name,
    isSelected: activeJournalId === journal.id,
    onSelect: () => {
      selectJournal(journal.id)
      navigate(pathname === "/calendar" || pathname === "/analysis" ? pathname : "/")
    },
  }))

  return (
    <aside
      aria-label="Sidebar"
      inert={isMobile && !isMobileOpen}
      className={
        isMobile
          ? // slides in with `left` (not a transform) so the dialogs rendered inside it keep covering the whole screen
            `fixed inset-y-0 z-40 flex w-[260px] flex-col overflow-hidden border-r border-zinc-600/40 transition-[left,visibility,background-color] duration-300 ${isGuardrailsOpen ? "bg-zinc-300 dark:bg-[#111111]" : "bg-sidebar dark:bg-side"} ${EASE} motion-reduce:transition-none dark:border-white/[0.10] ${
              isMobileOpen ? "visible left-0 shadow-2xl" : "invisible -left-[264px]"
            }`
          : `${
              isSidebarOpen ? "w-[260px]" : "w-[56px]"
            } relative flex shrink-0 flex-col overflow-hidden border-r border-zinc-600/40 transition-[width,background-color] duration-300 ${isGuardrailsOpen ? "bg-zinc-300 dark:bg-[#111111]" : "bg-sidebar dark:bg-side"} ${EASE} will-change-[width] motion-reduce:transition-none dark:border-white/[0.10]`
      }
    >
      {/* ------------------------------ Header ------------------------------ */}
      <div className="flex h-12 shrink-0 items-center">
        <div className="flex w-[260px] shrink-0 items-center justify-between pl-[10px] pr-2">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md ${ghostBtn}`}
            >
              <img src="/favicon.svg" alt="" className="h-6 w-6 object-contain" />
            </button>
            <span
              className={`whitespace-nowrap text-sm font-medium text-zinc-800 dark:text-zinc-100 ${FADE_BASE} ${fade(isSidebarOpen)}`}
            >
              TradeCommit
            </span>
          </div>

          <button
            type="button"
            onClick={toggleSidebar}
            title={isMobile ? "Close menu" : "Collapse sidebar"}
            aria-label={isMobile ? "Close menu" : "Collapse sidebar"}
            aria-expanded={isSidebarOpen}
            className={`flex shrink-0 items-center justify-center rounded-md ${isMobile ? "h-9 w-9" : "h-7 w-7"} ${ghostBtn} ${FADE_BASE} ${fade(isSidebarOpen)}`}
          >
            {isMobile ? <CloseIcon className="h-4 w-4" /> : <ChevronsLeftIcon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* ------------------------------ Home ------------------------------ */}
      <div className="shrink-0 px-2 pb-1">
        <button
          type="button"
          onClick={openHome}
          title={isSidebarOpen ? undefined : "Home"}
          aria-label="Home"
          aria-current={pathname === "/home" ? "page" : undefined}
          className={`flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] ${isSidebarOpen ? "w-full" : "w-8"} ${ghostBtn} ${pathname === "/home" ? "bg-zinc-200/70 text-zinc-950 dark:bg-white/[0.08] dark:text-zinc-50" : ""}`}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3 11 9-8 9 8" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" />
          </svg>
          <span className={`truncate ${FADE_BASE} ${fade(isSidebarOpen)}`}>Home</span>
        </button>
      </div>

      {/* ------------------------------ Sections ------------------------------ */}
      <div className="flex min-h-0 flex-1 flex-col" onClick={handleSectionsClick}>
        <SidebarSection
          title="Journals"
          tourId="sidebar-journals"
          addLabel="New journal"
          usage={maxJournals !== null ? `${journals.length} of ${maxJournals}` : ""}
          atLimit={journalsAtLimit}
          addDisabled={planLoading}
          onLimit={() => openUpgrade("maxJournals")}
          isSidebarOpen={isSidebarOpen}
          setIsSidebarOpen={setIsSidebarOpen}
          isFormOpen={openFormSection === "journals"}
          onFormOpenChange={(isOpen) => setOpenFormSection(isOpen ? "journals" : null)}
          renderForm={({ open, close, reopen }) => <JournalCreateForm open={open} onClose={close} onReopen={reopen} />}
          railIcon={FileIcon}
          railItems={journalRailItems}
          isEmpty={journals.length === 0}
          emptyText="No journals yet."
        >
          {journals.map((journal) => (
            <JournalCard key={journal.id} journal={journal} isSelected={activeJournalId === journal.id} />
          ))}
        </SidebarSection>

      </div>

      <GuardrailsDrawer
        journal={selectedJournal}
        isSidebarOpen={isSidebarOpen}
        setIsSidebarOpen={setIsSidebarOpen}
        isMobile={isMobile}
        onMobileClose={onMobileClose}
        onOpenChange={setIsGuardrailsOpen}
      />

      {/* ------------------------------ Footer ------------------------------ */}
      <div className={`relative ${showInstallNudge ? "h-[200px]" : "h-[164px]"} shrink-0 border-t border-zinc-300 dark:border-white/[0.10]`}>
        {/* Expanded */}
        <div
          className={`absolute inset-y-0 left-0 flex w-[260px] flex-col justify-center gap-1 px-2 ${FADE_BASE} ${fade(isSidebarOpen)}`}
        >
          {/* all rows are h-8 with the same px-2 inset, so label, icons and text share two left edges */}
          <div className="flex h-8 items-center justify-between px-2">
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Theme</span>
            <ThemeSegmented theme={theme} setTheme={setTheme} />
          </div>
          {showInstallNudge && (
            <div className="flex h-8 items-center gap-0.5">
              <button
                type="button"
                disabled={isPromptingInstall}
                onClick={() => {
                  requestInstall()
                  if (isMobile) onMobileClose?.()
                }}
                className={`flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 text-[13px] disabled:opacity-60 ${ghostBtn}`}
              >
                <DownloadIcon className="h-4 w-4 shrink-0" />
                <span className="truncate">Install app</span>
              </button>
              <button
                type="button"
                onClick={dismissInstallEntry}
                aria-label="Dismiss install app option"
                title="Dismiss"
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-500 dark:text-zinc-400 ${ghostBtn}`}
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={openMarketResearch}
            aria-current={pathname === "/market-research" ? "page" : undefined}
            className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] ${ghostBtn} ${pathname === "/market-research" ? "bg-zinc-200/70 text-zinc-950 dark:bg-white/[0.08] dark:text-zinc-50" : ""}`}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 19V5M4 19h16" /><path d="m7 15 4-4 3 2 5-6" /><path d="M16 5h3v3" />
            </svg>
            <span className="truncate">Market research</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFeedbackOpen(true)}
            data-tour="sidebar-feedback"
            className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] ${ghostBtn}`}
          >
            <MessageSquareIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">Feedback &amp; bugs</span>
          </button>
          <button
            type="button"
            onClick={() => setIsLogoutConfirmOpen(true)}
            className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] ${ghostBtn}`}
          >
            <LogoutIcon className="h-4 w-4 shrink-0" />
            <span className="truncate">Log out</span>
          </button>
        </div>

        {/* Collapsed */}
        <div
          className={`absolute inset-y-0 left-0 flex w-[56px] flex-col items-center justify-center gap-1 ${FADE_BASE} ${fade(!isSidebarOpen)}`}
        >
          <ThemeCycleButton theme={theme} setTheme={setTheme} />
          {showInstallNudge && (
            <button
              type="button"
              disabled={isPromptingInstall}
              onClick={() => requestInstall()}
              title="Install app"
              aria-label="Install app"
              className={`flex h-8 w-8 items-center justify-center rounded-md disabled:opacity-60 ${ghostBtn}`}
            >
              <DownloadIcon className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={openMarketResearch}
            title="Market research"
            aria-label="Market research"
            aria-current={pathname === "/market-research" ? "page" : undefined}
            className={`flex h-8 w-8 items-center justify-center rounded-md ${ghostBtn}`}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 19V5M4 19h16" /><path d="m7 15 4-4 3 2 5-6" /><path d="M16 5h3v3" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setIsFeedbackOpen(true)}
            title="Feedback & bugs"
            aria-label="Feedback and bug reports"
            className={`flex h-8 w-8 items-center justify-center rounded-md ${ghostBtn}`}
          >
            <MessageSquareIcon className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsLogoutConfirmOpen(true)}
            title="Log out"
            aria-label="Log out"
            className={`flex h-8 w-8 items-center justify-center rounded-md ${ghostBtn}`}
          >
            <LogoutIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
      {(isFeedbackOpen || isPromptOpen) && (
        <Suspense fallback={<DialogSkeleton variant="feedback" />}>
          <FeedbackDialog
            isAutoPrompt={isPromptOpen && !isFeedbackOpen}
            onClose={() => {
              setIsFeedbackOpen(false)
              if (isPromptOpen) closePrompt()
            }}
          />
        </Suspense>
      )}
      {isLogoutConfirmOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !isLoggingOut) {
                setIsLogoutConfirmOpen(false)
              }
            }}
          >
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="logout-title"
              aria-describedby="logout-desc"
              className="w-full max-w-[340px] rounded-xl border border-zinc-300 bg-white p-5 shadow-[0_16px_48px_-12px_rgba(0,0,0,0.3)] dark:border-white/[0.13] dark:bg-panel-hi"
            >
              <h2
                id="logout-title"
                className="text-sm font-semibold text-zinc-900 dark:text-zinc-50"
              >
                Log out of TradeCommit?
              </h2>
              <p
                id="logout-desc"
                className="mt-1.5 text-[13px] leading-snug text-zinc-600 dark:text-zinc-300"
              >
                You&apos;ll need to sign in again to access your journals.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  autoFocus
                  disabled={isLoggingOut}
                  onClick={() => setIsLogoutConfirmOpen(false)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${ghostBtn}`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="cursor-pointer rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 disabled:cursor-wait disabled:opacity-60 dark:bg-rose-500 dark:hover:bg-rose-600"
                >
                  {isLoggingOut ? "Logging out…" : "Log out"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </aside>
  )
}

export default Sidebar

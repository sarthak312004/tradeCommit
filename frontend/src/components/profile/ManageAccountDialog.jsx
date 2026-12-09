import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { accountDeletionApi } from '../../services/profileApi'
import { errorText } from '../../services/authApi'
import { CloseIcon, TrashIcon } from '../../utils/Icons.jsx'
import { dialogInputClass, focusRing, linkButtonClass, primaryButtonClass } from './profileStyles'

const OTP_LENGTH = 6

function ManageAccountDialog({ email, onClose }) {
  const [step, setStep] = useState('intro')
  const [code, setCode] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [deletionToken, setDeletionToken] = useState('')
  const [notice, setNotice] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  useEffect(() => {
    const handleKeyDown = (event) => event.key === 'Escape' && !busy && onClose()
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [busy, onClose])

  const run = async (action) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (requestError) {
      setError(errorText(requestError))
    } finally {
      setBusy(false)
    }
  }

  const sendCode = (isResend = false) => run(async () => {
    const data = await accountDeletionApi.sendCode()
    setCooldown(data.retryAfter)
    setNotice(!data.sent ? 'A code was sent a moment ago. Check your inbox and spam folder.' : isResend ? 'A new code is on its way.' : '')
    setStep('code')
  })

  const submitCode = (event) => {
    event.preventDefault()
    if (code.length !== OTP_LENGTH) return
    run(async () => {
      const data = await accountDeletionApi.verifyCode(code)
      setDeletionToken(data.deletionToken)
      setStep('confirm')
    })
  }

  const deleteAccount = (event) => {
    event.preventDefault()
    if (confirmation !== 'DELETE') return
    run(async () => {
      await accountDeletionApi.deleteAccount(deletionToken, confirmation)
      window.dispatchEvent(new Event('auth-state-changed'))
      window.location.assign('/auth')
    })
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => event.target === event.currentTarget && !busy && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label="Manage account" className="relative w-full max-w-md rounded-2xl border border-zinc-300 bg-white p-6 shadow-2xl dark:border-white/[0.14] dark:bg-panel">
        <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className={`absolute right-3 top-3 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-50 dark:hover:bg-white/10 dark:hover:text-zinc-200 ${focusRing}`}>
          <CloseIcon className="h-4 w-4" />
        </button>

        {step === 'intro' && (
          <div>
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-rose-500/10 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300">
              <TrashIcon className="h-5 w-5" />
            </span>
            <h2 className="mt-4 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">Delete your account</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
              This permanently deletes your profile, journals, trades, planners, plans, reviews, uploads, feedback, and account settings. This cannot be undone.
            </p>
            {error && <p role="alert" className="mt-3 text-xs text-rose-500">{error}</p>}
            <button type="button" onClick={() => sendCode()} disabled={busy} className={`${primaryButtonClass} mt-5 !bg-rose-700 hover:!bg-rose-800 dark:!bg-rose-400 dark:!text-zinc-950 dark:hover:!bg-rose-300`}>
              {busy ? 'Sending…' : 'Continue with email verification'}
            </button>
          </div>
        )}

        {step === 'code' && (
          <form onSubmit={submitCode} noValidate>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">Enter the code</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
              We sent a 6-digit code to <span className="font-medium text-zinc-800 dark:text-zinc-100">{email}</span>. It expires in 10 minutes.
            </p>
            {notice && <p className="mt-3 text-xs text-emerald-600 dark:text-emerald-400">{notice}</p>}
            <input
              autoFocus
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={OTP_LENGTH}
              placeholder="••••••"
              aria-label="Verification code"
              className={`${dialogInputClass} mt-4 h-12 text-center text-xl tabular-nums tracking-[0.5em]`}
            />
            {error && <p role="alert" className="mt-3 text-xs text-rose-500">{error}</p>}
            <button type="submit" disabled={busy || code.length !== OTP_LENGTH} className={`${primaryButtonClass} mt-4`}>
              {busy ? 'Verifying…' : 'Verify code'}
            </button>
            <div className="mt-3 text-center">
              <button type="button" onClick={() => sendCode(true)} disabled={cooldown > 0 || busy} className={linkButtonClass}>
                {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}

        {step === 'confirm' && (
          <form onSubmit={deleteAccount} noValidate>
            <h2 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">Final confirmation</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-zinc-600 dark:text-zinc-300">
              Email verified. Type <span className="font-semibold text-zinc-900 dark:text-zinc-100">DELETE</span> to permanently remove this account and all of its data.
            </p>
            <input
              autoFocus
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
              placeholder="DELETE"
              aria-label="Delete confirmation"
              className={`${dialogInputClass} mt-4`}
            />
            {error && <p role="alert" className="mt-3 text-xs text-rose-500">{error}</p>}
            <button type="submit" disabled={busy || confirmation !== 'DELETE'} className={`${primaryButtonClass} mt-4 !bg-rose-700 hover:!bg-rose-800 disabled:!opacity-40 dark:!bg-rose-400 dark:!text-zinc-950 dark:hover:!bg-rose-300`}>
              {busy ? 'Deleting…' : 'Delete account permanently'}
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body
  )
}

export default ManageAccountDialog

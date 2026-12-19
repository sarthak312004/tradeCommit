import { Suspense, lazy } from 'react'

// The Home page loads on the first visit to /home, so it adds nothing to the journal's first paint.
const HomePage = lazy(() => import('./HomePage.jsx'))

function LazyHomePage() {
  return (
    <Suspense fallback={<div aria-busy="true" className="flex-1" />}>
      <HomePage />
    </Suspense>
  )
}

export default LazyHomePage

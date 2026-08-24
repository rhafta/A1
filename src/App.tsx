import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import Home from './pages/Home'

// three.js and the scene are the bulk of the bundle, and only /nature needs them.
const Nature = lazy(() => import('./pages/Nature'))

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route
        path="/nature"
        element={
          <Suspense fallback={<div className="scene" />}>
            <Nature />
          </Suspense>
        }
      />
    </Routes>
  )
}

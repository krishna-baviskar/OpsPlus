import { Link, Route, Routes } from 'react-router'
import { Foundation } from './pages/Foundation'

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Foundation />} />
      <Route
        path="*"
        element={
          <main className="shell">
            <h1>Page unavailable</h1>
            <Link to="/">Back to OpsPlus</Link>
          </main>
        }
      />
    </Routes>
  )
}

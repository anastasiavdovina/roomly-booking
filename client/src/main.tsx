import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { GuestOnly, Layout, RequireAuth } from './components/Layout'
import { MetaProvider } from './components/MetaContext'
import { ToastProvider } from './components/Toast'
import { Empty } from './components/ui'
import { AdminPage } from './pages/AdminPage'
import { LoginPage, RegisterPage } from './pages/AuthPages'
import { FindPage } from './pages/FindPage'
import { MyBookingsPage } from './pages/MyBookingsPage'
import { RoomPage } from './pages/RoomPage'
import { RoomsPage } from './pages/RoomsPage'
import './styles.css'

function NotFound() {
  return (
    <Empty>
      Page not found <Link to="/">go to main page</Link>
    </Empty>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <MetaProvider>
          <AuthProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route element={<GuestOnly />}>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                </Route>
                <Route element={<RequireAuth />}>
                  <Route path="/" element={<RoomsPage />} />
                  <Route path="/rooms/:id" element={<RoomPage />} />
                  <Route path="/find" element={<FindPage />} />
                  <Route path="/my" element={<MyBookingsPage />} />
                </Route>
                <Route element={<RequireAuth admin />}>
                  <Route path="/admin" element={<AdminPage />} />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </AuthProvider>
        </MetaProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
)

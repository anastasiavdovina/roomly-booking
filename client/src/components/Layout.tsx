import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { Spinner } from './ui'

export function Layout() {
  const { user, logout } = useAuth()
  return (
    <>
      <header className="header">
        <div className="container header-inner">
          <Link to="/" className="logo">
            <span className="logo-mark">R</span> Roomly
          </Link>
          {user && (
            <nav className="nav">
              <NavLink to="/" end>
                Rooms
              </NavLink>
              <NavLink to="/find">Find free room</NavLink>
              <NavLink to="/my">My bookings</NavLink>
              {user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
            </nav>
          )}
          {user && (
            <div className="user-box">
              <span className="user-name">
                {user.full_name}
                {user.role === 'admin' && <span className="role-tag">admin</span>}
              </span>
              <button className="btn btn-ghost btn-small" onClick={logout}>
                Log out
              </button>
            </div>
          )}
        </div>
      </header>
      <main className="container main">
        <Outlet />
      </main>
    </>
  )
}

// пускает только залогиненных, и если admin=true то только админа
export function RequireAuth({ admin = false }: { admin?: boolean }) {
  const { user, initializing } = useAuth()
  const location = useLocation()
  if (initializing) return <Spinner />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />
  return <Outlet />
}

// login/register, после входа кидаем туда куда юзер шел
export function GuestOnly() {
  const { user, initializing } = useAuth()
  const location = useLocation()
  if (initializing) return <Spinner />
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  if (user) return <Navigate to={from} replace />
  return <Outlet />
}

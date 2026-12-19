import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { toApiError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { ErrorBox, Field, SubmitButton } from '../components/ui'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function LoginPage() {
  const { login } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const errs: Record<string, string> = {}
    if (!EMAIL_RE.test(email.trim())) errs.email = 'Enter valid email'
    if (!password) errs.password = 'Enter password'
    setErrors(errs)
    setFormError('')
    if (Object.keys(errs).length) return

    setLoading(true)
    try {
      await login(email.trim(), password) // редирект сделает GuestOnly
    } catch (err) {
      const apiErr = toApiError(err)
      setFormError(apiErr.message)
      setErrors(apiErr.fieldErrors)
      setLoading(false)
    }
  }

  return (
    <div className="auth-card card">
      <h1>Log in</h1>
      <p className="muted">Book classrooms and meeting rooms in a couple of clicks</p>
      {formError && <ErrorBox error={formError} />}
      <form onSubmit={onSubmit} noValidate>
        <Field label="Email" error={errors.email}>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </Field>
        <Field label="Password" error={errors.password}>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <SubmitButton loading={loading}>Log in</SubmitButton>
      </form>
      <p className="auth-switch">
        No account?{' '}
        <Link to="/register" state={location.state}>
          Sign up
        </Link>
      </p>
      <div className="demo-hint">
        <b>Demo accounts</b>
        <span>Student: student@roomly.dev / student123</span>
        <span>Admin: admin@roomly.dev / admin12345</span>
      </div>
    </div>
  )
}

export function RegisterPage() {
  const { register } = useAuth()
  const location = useLocation()
  const [form, setForm] = useState({ full_name: '', email: '', password: '', password2: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(false)

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  function validate() {
    const errs: Record<string, string> = {}
    const name = form.full_name.trim()
    if (name.length < 2) errs.full_name = 'At least 2 characters'
    else if (name.length > 100) errs.full_name = 'Max 100 characters'
    if (!EMAIL_RE.test(form.email.trim())) errs.email = 'Enter valid email'
    if (form.password.length < 8) errs.password = 'At least 8 characters'
    else if (!/\p{L}/u.test(form.password) || !/\d/.test(form.password))
      errs.password = 'Password needs at least one letter and one digit'
    else if (new TextEncoder().encode(form.password).length > 72) errs.password = 'Password is too long'
    if (form.password2 !== form.password) errs.password2 = "Passwords don't match"
    return errs
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const errs = validate()
    setErrors(errs)
    setFormError('')
    if (Object.keys(errs).length) return

    setLoading(true)
    try {
      await register({ full_name: form.full_name.trim(), email: form.email.trim(), password: form.password })
    } catch (err) {
      const apiErr = toApiError(err)
      if (apiErr.status === 409) setErrors({ email: apiErr.message })
      else {
        setFormError(apiErr.message)
        setErrors(apiErr.fieldErrors)
      }
      setLoading(false)
    }
  }

  return (
    <div className="auth-card card">
      <h1>Sign up</h1>
      {formError && <ErrorBox error={formError} />}
      <form onSubmit={onSubmit} noValidate>
        <Field label="Full name" error={errors.full_name}>
          <input value={form.full_name} onChange={set('full_name')} autoComplete="name" autoFocus />
        </Field>
        <Field label="Email" error={errors.email}>
          <input type="email" value={form.email} onChange={set('email')} autoComplete="email" />
        </Field>
        <Field label="Password" error={errors.password} hint="8+ characters, letters and digits">
          <input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" />
        </Field>
        <Field label="Repeat password" error={errors.password2}>
          <input type="password" value={form.password2} onChange={set('password2')} autoComplete="new-password" />
        </Field>
        <SubmitButton loading={loading}>Create account</SubmitButton>
      </form>
      <p className="auth-switch">
        Already have an account?{' '}
        <Link to="/login" state={location.state}>
          Log in
        </Link>
      </p>
    </div>
  )
}

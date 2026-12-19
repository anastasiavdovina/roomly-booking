import type { ReactNode } from 'react'
import type { ApiError } from '../api/client'
import type { EquipmentCode } from '../api/types'
import { useEquipmentLabel, useMeta } from './MetaContext'

export function Spinner({ label = 'Loading...', small = false }: { label?: string; small?: boolean }) {
  return (
    <div className={small ? 'spinner-inline' : 'spinner-block'} role="status">
      <span className="spinner" aria-hidden />
      {label && <span>{label}</span>}
    </div>
  )
}

export function ErrorBox({ error, onRetry }: { error: ApiError | string; onRetry?: () => void }) {
  const text = typeof error === 'string' ? error : error.message
  return (
    <div className="alert alert-error" role="alert">
      <span>{text}</span>
      {onRetry && (
        <button type="button" className="btn btn-small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function Field({
  label,
  error,
  hint,
  group = false,
  children,
}: {
  label: string
  error?: string
  hint?: string
  // для группы кнопок нужен div а не label
  group?: boolean
  children: ReactNode
}) {
  const Tag = group ? 'div' : 'label'
  return (
    <Tag className={`field ${error ? 'field-invalid' : ''}`} role={group ? 'group' : undefined} aria-label={group ? label : undefined}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </Tag>
  )
}

export function SubmitButton({ loading, children, className = 'btn btn-primary' }: { loading: boolean; children: ReactNode; className?: string }) {
  return (
    <button type="submit" className={className} disabled={loading}>
      {loading ? <Spinner small label="" /> : null}
      {children}
    </button>
  )
}

export function EquipmentBadges({ items }: { items: EquipmentCode[] }) {
  const label = useEquipmentLabel()
  if (!items.length) return <span className="muted">No equipment</span>
  return (
    <div className="badges">
      {items.map((e) => (
        <span key={e} className="badge">
          {label(e)}
        </span>
      ))}
    </div>
  )
}

export function EquipmentPicker({ value, onChange }: { value: EquipmentCode[]; onChange: (v: EquipmentCode[]) => void }) {
  const meta = useMeta()
  const toggle = (code: EquipmentCode) =>
    onChange(value.includes(code) ? value.filter((c) => c !== code) : [...value, code])
  return (
    <div className="chips">
      {meta.equipment.map((e) => (
        <button
          type="button"
          key={e.value}
          className={`chip ${value.includes(e.value) ? 'chip-on' : ''}`}
          aria-pressed={value.includes(e.value)}
          onClick={() => toggle(e.value)}
        >
          {e.label}
        </button>
      ))}
    </div>
  )
}

export function StatusBadge({ status, ended }: { status: 'active' | 'cancelled'; ended?: boolean }) {
  if (status === 'cancelled') return <span className="status status-cancelled">Cancelled</span>
  if (ended) return <span className="status status-past">Finished</span>
  return <span className="status status-active">Active</span>
}

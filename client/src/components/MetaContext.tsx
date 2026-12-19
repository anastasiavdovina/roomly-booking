import { createContext, useContext, type ReactNode } from 'react'
import { api } from '../api/endpoints'
import type { EquipmentCode, Meta } from '../api/types'
import { useQuery } from '../utils/useQuery'
import { ErrorBox, Spinner } from './ui'

const MetaContext = createContext<Meta | null>(null)

// сначала грузим правила бронирования и список оборудования, потом рисуем приложение
export function MetaProvider({ children }: { children: ReactNode }) {
  const { data, loading, error, reload } = useQuery(api.meta, [])

  if (error)
    return (
      <div className="center-screen">
        <ErrorBox error={error} onRetry={reload} />
      </div>
    )
  if (loading || !data)
    return (
      <div className="center-screen">
        <Spinner label="Connecting to server..." />
      </div>
    )
  return <MetaContext.Provider value={data}>{children}</MetaContext.Provider>
}

export function useMeta(): Meta {
  const ctx = useContext(MetaContext)
  if (!ctx) throw new Error('useMeta outside MetaProvider')
  return ctx
}

export function useEquipmentLabel() {
  const meta = useMeta()
  return (code: EquipmentCode) => meta.equipment.find((e) => e.value === code)?.label ?? code
}

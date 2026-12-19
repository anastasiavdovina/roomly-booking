import { useCallback, useEffect, useState } from 'react'
import { ApiError, toApiError } from '../api/client'

interface QueryState<T> {
  data: T | undefined
  loading: boolean
  error: ApiError | undefined
}

// грузит данные когда меняются deps, отдает loading/error и reload
export function useQuery<T>(fetcher: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<QueryState<T>>({ data: undefined, loading: true, error: undefined })
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState((s) => ({ ...s, loading: true, error: undefined }))
    fetcher()
      .then((data) => !cancelled && setState({ data, loading: false, error: undefined }))
      .catch((e) => !cancelled && setState((s) => ({ ...s, loading: false, error: toApiError(e) })))
    return () => {
      cancelled = true
    }
  }, [...deps, version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { ...state, reload }
}

// debounce для поиска, чтобы не дергать апи на каждую букву
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}

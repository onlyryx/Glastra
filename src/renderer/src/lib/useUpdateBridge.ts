import { useEffect } from 'react'
import { api } from './api'
import { useAppStore } from '../store/useAppStore'

export function useUpdateBridge(): void {
  const setAppUpdateState = useAppStore((state) => state.setAppUpdateState)

  useEffect(() => {
    let active = true

    const unsubscribe = window.glastra.updates.onStateChange((state) => {
      if (active) setAppUpdateState(state)
    })

    api.updates
      .getState()
      .then((state) => {
        if (active) setAppUpdateState(state)
      })
      .catch(() => undefined)

    return () => {
      active = false
      unsubscribe()
    }
  }, [setAppUpdateState])
}

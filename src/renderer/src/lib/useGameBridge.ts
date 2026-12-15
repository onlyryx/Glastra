import { useEffect } from 'react'
import { api } from './api'
import { useAppStore } from '../store/useAppStore'

export function useGameBridge(): void {
  const setGameState = useAppStore((state) => state.setGameState)

  useEffect(() => {
    let active = true

    const unsubscribe = window.glastra.game.onStateChange((state) => {
      if (active) setGameState(state)
    })

    api.game
      .getState()
      .then((state) => {
        if (active) setGameState(state)
      })
      .catch(() => undefined)

    return () => {
      active = false
      unsubscribe()
    }
  }, [setGameState])
}

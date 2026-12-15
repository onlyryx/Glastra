import { useCallback, useEffect, useState } from 'react'

export function useWindowControls(): {
  maximized: boolean
  minimize: () => void
  toggleMaximize: () => void
  close: () => void
} {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    let active = true

    window.glastra.window
      .isMaximized()
      .then((value) => {
        if (active) setMaximized(value)
      })
      .catch(() => undefined)

    const unsubscribe = window.glastra.window.onMaximizedChange((value) => {
      if (active) setMaximized(value)
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const minimize = useCallback(() => window.glastra.window.minimize(), [])
  const toggleMaximize = useCallback(() => window.glastra.window.toggleMaximize(), [])
  const close = useCallback(() => window.glastra.window.close(), [])

  return { maximized, minimize, toggleMaximize, close }
}

import type { GlastraApi } from '@shared/models'

declare global {
  interface Window {
    glastra: GlastraApi
  }
}

export {}

import type { ReactNode } from 'react'

export function PageHeader({
  title,
  actions
}: {
  title: string
  actions?: ReactNode
}): React.JSX.Element {
  return (
    <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="page-title-mark" aria-hidden="true" />
        <h1 className="page-title">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  )
}
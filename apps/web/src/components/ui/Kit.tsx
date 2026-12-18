import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { X, RefreshCw } from 'lucide-react'
import { pretty } from '../../services/workspace'
export function Brand() {
  return (
    <div className="wordmark">
      <svg
        aria-hidden="true"
        viewBox="0 0 40 40"
        width="36"
        height="36"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
      >
        <path d="M33 17A14 14 0 1 0 20 34" />
        <path d="M29 21v16m-8-8h16" />
      </svg>
      <span>OpsPlus</span>
    </div>
  )
}
export function Badge({ value }: { value: string }) {
  return (
    <span key={value} className={'badge ' + value}>
      {value.startsWith('P') ? value : pretty(value)}
    </span>
  )
}
export function Time({ date }: { date?: string }) {
  return date ? (
    <time dateTime={date} title={new Date(date).toLocaleString()}>
      {new Date(date).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })}
    </time>
  ) : (
    <>—</>
  )
}
export function Loading() {
  return (
    <div className="skeleton" role="status">
      Loading…
    </div>
  )
}
export function Alert({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="alert" role="alert">
      {error.message}{' '}
      {retry && (
        <button onClick={retry}>
          <RefreshCw />
          Retry
        </button>
      )}
    </div>
  )
}
export function Modal({
  title,
  close,
  children,
  drawer = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  drawer?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    const opener = document.activeElement
    node.showModal()
    node.querySelector<HTMLElement>('input,textarea,select')?.focus()
    return () => {
      node.close()
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])
  return (
    <dialog
      className={drawer ? 'drawer' : ''}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

import type { LucideIcon } from 'lucide-react'

export function StatusCard({
  icon: Icon,
  title,
  detail,
  status,
  tone,
}: {
  icon: LucideIcon
  title: string
  detail: string
  status: string
  tone: 'neutral' | 'good' | 'bad'
}) {
  return (
    <article className="status-card">
      <Icon aria-hidden="true" size={22} className="tile-icon" />
      <h3>{title}</h3>
      <p>{detail}</p>
      <span className={`status ${tone}`} role="status">
        <i aria-hidden="true" />
        {status}
      </span>
    </article>
  )
}

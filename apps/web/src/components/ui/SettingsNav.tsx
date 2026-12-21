import {
  Activity,
  Building2,
  Github,
  KeyRound,
  LockKeyhole,
  Settings2,
  ShieldAlert,
  UserRound,
  UsersRound,
  RefreshCw,
} from 'lucide-react'

const icons: Record<string, typeof Activity> = {
  General: Settings2,
  GitHub: Github,
  Synchronization: RefreshCw,
  Members: UsersRound,
  Advanced: ShieldAlert,
  Profile: UserRound,
  'Connected Accounts': KeyRound,
  Memberships: Building2,
  Password: LockKeyhole,
  Recovery: KeyRound,
  Activity,
}
export function SettingsNav({
  items,
  active,
  select,
}: {
  items: string[]
  active: string
  select: (value: string) => void
}) {
  return (
    <div className="settings-nav" role="group" aria-label="Settings sections">
      {items.map((item) => {
        const Icon = icons[item]!
        return (
          <button
            key={item}
            type="button"
            aria-pressed={item === active}
            onClick={() => select(item)}
          >
            <Icon size={16} aria-hidden />
            {item}
          </button>
        )
      })}
    </div>
  )
}

import { Sun, Moon } from 'lucide-react'
import type { useTheme } from '../../services/theme'

export function ThemeToggle({
  dark,
  changeTheme,
}: Pick<ReturnType<typeof useTheme>, 'dark' | 'changeTheme'>) {
  return (
    <div className="scheme">
      {[Sun, Moon].map((Icon, i) => (
        <button
          key={i}
          aria-label={i ? 'Dark mode' : 'Light mode'}
          aria-pressed={dark === !!i}
          onClick={() => changeTheme(!!i)}
        >
          <Icon />
        </button>
      ))}
    </div>
  )
}

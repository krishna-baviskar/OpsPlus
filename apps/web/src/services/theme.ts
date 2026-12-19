import { useState } from 'react'
export function useTheme() {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('opsplus-theme') === 'dark'
    } catch {
      return false
    }
  })
  function changeTheme(value: boolean) {
    setDark(value)
    try {
      localStorage.setItem('opsplus-theme', value ? 'dark' : 'light')
    } catch {
      /* Storage is optional. */
    }
  }
  return { theme: dark ? 'overview night' : 'overview', dark, changeTheme }
}

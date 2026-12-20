import '@testing-library/jest-dom/vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { it, expect, afterEach } from 'vitest'
import Identity, { Secret } from '../pages/Identity'
afterEach(cleanup)
it('keeps a new passphrase masked until explicitly revealed', () => {
  render(<Secret label="Password" name="password" fresh />)
  const field = screen.getByLabelText('Password')
  expect(field).toHaveAttribute('type', 'password')
  fireEvent.change(field, { target: { value: 'long enough passphrase' } })
  expect(screen.getByText('Length requirement met')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
  expect(field).toHaveAttribute('type', 'text')
  fireEvent.click(screen.getByRole('button', { name: 'Hide password' }))
  expect(field).toHaveAttribute('type', 'password')
})
it('blocks registration with mismatched passwords', () => {
  render(
    <MemoryRouter initialEntries={['/register']}>
      <Identity />
    </MemoryRouter>,
  )
  const field = screen.getByLabelText('Password') as HTMLInputElement
  fireEvent.change(field, { target: { value: 'long enough passphrase' } })
  fireEvent.submit(field.form!)
  expect(screen.getByText('Passwords must match.')).toBeVisible()
})

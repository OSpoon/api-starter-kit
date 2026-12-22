import type { TotpAccount } from './totp.ts'

export type AccountSortMode = 'manual' | 'ascending' | 'descending'

/** Favorites are listed first in every sort mode; relative order is otherwise kept. */
function favoritesFirst(accounts: TotpAccount[]): TotpAccount[] {
  if (!accounts.some((account) => account.favorite)) return accounts
  return [
    ...accounts.filter((account) => account.favorite),
    ...accounts.filter((account) => !account.favorite),
  ]
}

export function orderAccounts(
  accounts: TotpAccount[],
  mode: AccountSortMode,
  locale: string
): TotpAccount[] {
  if (mode === 'manual') return favoritesFirst(accounts)

  const direction = mode === 'ascending' ? 1 : -1
  return favoritesFirst(
    [...accounts].sort(
      (left, right) =>
        direction *
        (left.issuer.localeCompare(right.issuer, locale, { sensitivity: 'base' }) ||
          left.name.localeCompare(right.name, locale, { sensitivity: 'base' }))
    )
  )
}

/** Moves an account past its nearest neighbour that is in the same favorite tier. */
export function moveAccount(
  accounts: TotpAccount[],
  accountId: string,
  direction: -1 | 1
): TotpAccount[] {
  const index = accounts.findIndex((account) => account.id === accountId)
  if (index < 0) return accounts
  const tier = Boolean(accounts[index]!.favorite)

  let destination = index + direction
  while (
    destination >= 0 &&
    destination < accounts.length &&
    Boolean(accounts[destination]!.favorite) !== tier
  ) {
    destination += direction
  }
  if (destination < 0 || destination >= accounts.length) return accounts

  const nextAccounts = [...accounts]
  const [account] = nextAccounts.splice(index, 1)
  nextAccounts.splice(destination, 0, account!)
  return nextAccounts
}

export function listGroups(accounts: TotpAccount[], locale: string): string[] {
  return [...new Set(accounts.map((account) => account.group).filter(Boolean) as string[])].sort(
    (left, right) => left.localeCompare(right, locale, { sensitivity: 'base' })
  )
}

export type GroupFilter = { kind: 'all' } | { kind: 'favorites' } | { kind: 'group'; name: string }

export function filterByGroup(accounts: TotpAccount[], filter: GroupFilter): TotpAccount[] {
  if (filter.kind === 'favorites') return accounts.filter((account) => account.favorite)
  if (filter.kind === 'group') return accounts.filter((account) => account.group === filter.name)
  return accounts
}

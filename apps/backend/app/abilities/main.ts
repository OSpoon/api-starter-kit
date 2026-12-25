/*
|--------------------------------------------------------------------------
| Bouncer abilities
|--------------------------------------------------------------------------
|
| You may export multiple abilities from this file and pre-register them
| when creating the Bouncer instance.
|
| Pre-registered policies and abilities can be referenced as a string by their
| name. Also they are must if want to perform authorization inside Edge
| templates.
|
*/

import { Bouncer } from '@adonisjs/bouncer'

import type Role from '#models/role'
import type User from '#models/user'

const cachedRolesByUser = new WeakMap<User, Promise<Role[]>>()

function loadRolesForUser(user: User) {
  let pending = cachedRolesByUser.get(user)
  if (!pending) {
    pending = user
      .related('roles')
      .query()
      .preload('permissions')
      .then((roles) => roles)
    cachedRolesByUser.set(user, pending)
  }
  return pending
}

export const access = Bouncer.ability(async (user: User, permission: string) => {
  const roles = await loadRolesForUser(user)

  return roles.some(
    (role) =>
      role.code === 'super-admin' || role.permissions.some((item) => item.code === permission)
  )
})

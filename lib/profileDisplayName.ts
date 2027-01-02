type NamedProfile = {
  full_name?: string | null
  username?: string | null
}

/** Sign-up saves this when nobody gave a name, for example with Sign in with Apple. */
const NO_NAME_GIVEN = 'new user'

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * The name other people see for a profile. An account still saved as "New User"
 * goes by its username, which at least says who it is. Empty when there is nothing to show.
 */
export function profileDisplayName(profile: NamedProfile | null | undefined): string {
  const fullName = clean(profile?.full_name)
  if (fullName && fullName.toLowerCase() !== NO_NAME_GIVEN) return fullName
  return clean(profile?.username) || fullName
}

/** The same profile, with `full_name` set to the name other people see. */
export function withDisplayName<T extends NamedProfile>(profile: T): T {
  const name = profileDisplayName(profile)
  return name ? { ...profile, full_name: name } : profile
}

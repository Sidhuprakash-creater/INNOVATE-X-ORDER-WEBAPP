import { supabase } from './supabase'

let pending = null

/**
 * Participants never see a login form. On first visit we open an anonymous
 * Supabase Auth session; that session is what scopes RLS (and Realtime) to
 * their own orders. Concurrent callers share one in-flight request.
 */
export function ensureParticipantSession() {
  if (!pending) {
    pending = start().catch((error) => {
      pending = null
      throw error
    })
  }
  return pending
}

async function start() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return data.session

  const { data: anon, error } = await supabase.auth.signInAnonymously()
  if (error) throw new Error(explain(error))
  if (!anon.session) throw new Error('Could not start a session. Please reload the page.')
  return anon.session
}

function explain(error) {
  const text = `${error?.code ?? ''} ${error?.message ?? ''}`.toLowerCase()
  if (text.includes('anonymous') || text.includes('signup')) {
    return 'Participant sign-in is turned off. Ask the organiser to enable "Allow anonymous sign-ins" in Supabase (Authentication → Providers), then reload.'
  }
  if (!error?.code) {
    return 'Could not reach the server. Check your connection and try again.'
  }
  return error.message || 'Could not start a session. Please try again.'
}

const ORDERS_KEY = 'hackathon_orders'
const ACTIVE_PROFILE_KEY = 'hackathon_active_profile'
const TEAMS_PREFIX = 'hackathon_team_'

/** Save or update a team profile by its unique Team ID. */
export function saveTeamProfile(profile) {
  if (!profile || !profile.teamId) return
  const normalizedId = profile.teamId.trim().toUpperCase()
  const data = {
    ...profile,
    teamId: normalizedId,
    updatedAt: new Date().toISOString(),
  }
  try {
    localStorage.setItem(ACTIVE_PROFILE_KEY, JSON.stringify(data))
    localStorage.setItem(`${TEAMS_PREFIX}${normalizedId}`, JSON.stringify(data))
  } catch {}
  return data
}

/** Get a saved profile for a specific Team ID. */
export function getTeamProfile(teamId) {
  if (!teamId) return null
  const normalizedId = teamId.trim().toUpperCase()
  try {
    const raw = localStorage.getItem(`${TEAMS_PREFIX}${normalizedId}`)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** Get currently active participant/team profile. */
export function getActiveTeamProfile() {
  try {
    const raw = localStorage.getItem(ACTIVE_PROFILE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** Records a newly placed order ID to local storage (both global and per-team). */
export function recordPlacedOrder(orderId, teamId) {
  if (!orderId) return
  try {
    const raw = localStorage.getItem(ORDERS_KEY)
    const list = raw ? JSON.parse(raw) : []
    if (!list.includes(orderId)) {
      list.unshift(orderId)
      localStorage.setItem(ORDERS_KEY, JSON.stringify(list.slice(0, 50)))
    }

    if (teamId) {
      const teamKey = `${TEAMS_PREFIX}${teamId.trim().toUpperCase()}_orders`
      const teamRaw = localStorage.getItem(teamKey)
      const teamList = teamRaw ? JSON.parse(teamRaw) : []
      if (!teamList.includes(orderId)) {
        teamList.unshift(orderId)
        localStorage.setItem(teamKey, JSON.stringify(teamList.slice(0, 50)))
      }
    }
  } catch {}
}

/** Returns all order IDs placed for a specific team, or all device orders. */
export function getPlacedOrderIds(teamId) {
  try {
    if (teamId) {
      const teamKey = `${TEAMS_PREFIX}${teamId.trim().toUpperCase()}_orders`
      const teamRaw = localStorage.getItem(teamKey)
      if (teamRaw) {
        const teamList = JSON.parse(teamRaw)
        if (teamList.length > 0) return teamList
      }
    }
    const raw = localStorage.getItem(ORDERS_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}



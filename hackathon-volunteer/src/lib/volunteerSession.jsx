import { createContext, useContext, useEffect, useState } from 'react'

const VolunteerContext = createContext(null)
const VOLUNTEER_NAME_KEY = 'hackathon_active_volunteer_name'

export function VolunteerProvider({ children }) {
  const [name, setNameState] = useState(() => {
    try {
      return localStorage.getItem(VOLUNTEER_NAME_KEY) || ''
    } catch {
      return ''
    }
  })
  const [showPrompt, setShowPrompt] = useState(false)

  useEffect(() => {
    if (!name) {
      setShowPrompt(true)
    }
  }, [name])

  const setVolunteerName = (newName) => {
    const trimmed = (newName || '').trim()
    setNameState(trimmed)
    try {
      if (trimmed) {
        localStorage.setItem(VOLUNTEER_NAME_KEY, trimmed)
      } else {
        localStorage.removeItem(VOLUNTEER_NAME_KEY)
      }
    } catch {}
    if (trimmed) setShowPrompt(false)
  }

  return (
    <VolunteerContext.Provider
      value={{
        volunteerName: name,
        setVolunteerName,
        showPrompt,
        setShowPrompt,
      }}
    >
      {children}
    </VolunteerContext.Provider>
  )
}

export function useVolunteer() {
  const context = useContext(VolunteerContext)
  if (!context) throw new Error('useVolunteer must be used inside VolunteerProvider')
  return context
}

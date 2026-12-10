// A signed-in account with credits. Fictional.
const profile = { id: 'phone-check', credits: 1000 }
export const useAuth = () => ({ profile, session: { user: { id: 'phone-check' } }, refreshProfile: async () => null })
export const AuthProvider = ({ children }: { children: unknown }) => children

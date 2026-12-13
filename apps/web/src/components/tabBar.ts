// A focused step (a page with its own sticky main button, such as Create's
// "What should it do?") hides the phone tab bar, so the tab bar can never sit
// on top of that button. Found 12 Dec by the browser test (#1555): at 390x844
// the tab bar (z-40) covered Create's Continue, so it could not be tapped.
import { createContext, useContext, useEffect } from 'react'

export const TabBarContext = createContext<(hidden: boolean) => void>(() => {})

/** While `hidden` is true, the phone tab bar is not shown. */
export function useHideTabBar(hidden: boolean): void {
  const set = useContext(TabBarContext)
  useEffect(() => {
    set(hidden)
    return () => set(false)
  }, [hidden, set])
}

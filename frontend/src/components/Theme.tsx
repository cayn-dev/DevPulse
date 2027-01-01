import { createContext, useContext, useEffect } from 'react'

type ThemeValue = { theme: 'dark' }
const ThemeContext = createContext<ThemeValue|null>(null)

export function ThemeProvider({children}:{children:React.ReactNode}) {
  useEffect(()=>{
    localStorage.setItem('devpulse-theme','dark')
    document.documentElement.dataset.theme='dark'
    document.documentElement.dataset.preference='dark'
  },[])
  return <ThemeContext.Provider value={{theme:'dark'}}>{children}</ThemeContext.Provider>
}
export function useTheme(){
  const theme=useContext(ThemeContext)
  if(!theme)throw new Error('Theme provider is unavailable')
  return theme
}

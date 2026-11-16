import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

function motionEnabled() {
  return !document.documentElement.classList.contains('display-0') &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function InteractionMotion() {
  const { pathname } = useLocation()
  useEffect(() => {
    function press(event: MouseEvent) {
      if (!motionEnabled() || !(event.target instanceof Element)) return
      const control = event.target.closest<HTMLElement>('button, a[href], summary, select, [role="button"], input[type="checkbox"], input[type="radio"]')
      if (!control || control.matches(':disabled,[aria-disabled="true"]') || control.closest('.monaco-editor')) return
      control.animate([{ scale: '.975', filter: 'brightness(1.18)' }, { scale: '1', filter: 'brightness(1)' }],
        { duration: 180, easing: 'cubic-bezier(.18,.8,.2,1)' })
    }
    document.addEventListener('click', press, true)
    return () => document.removeEventListener('click', press, true)
  }, [])
  useEffect(() => {
    const panel = document.getElementById('main-content')
    if (!panel || !motionEnabled()) return
    const animation = panel.animate([{ opacity: .65, translate: '0 5px' }, { opacity: 1, translate: '0 0' }],
      { duration: 210, easing: 'ease-out' })
    return () => animation.cancel()
  }, [pathname])
  return null
}

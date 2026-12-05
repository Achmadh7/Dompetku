export interface IosPwaStatus {
  isIosSafari: boolean
  isStandalone: boolean
}

export function detectIosPwaStatus(): IosPwaStatus {
  if (typeof window === 'undefined') {
    return { isIosSafari: false, isStandalone: false }
  }

  try {
    const ua = window.navigator.userAgent.toLowerCase()
    const isIos = ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')
    const isIpadDesktopUa = ua.includes('macintosh') && window.navigator.maxTouchPoints > 1
    const isAppleMobile = isIos || isIpadDesktopUa

    const isSafari =
      ua.includes('safari') &&
      !ua.includes('crios') &&
      !ua.includes('fxios') &&
      !ua.includes('edgios')

    const standaloneMatch = window.matchMedia('(display-mode: standalone)').matches
    const nav = window.navigator as Navigator & { standalone?: boolean }
    const navigatorStandalone = nav.standalone === true

    return {
      isIosSafari: isAppleMobile && isSafari,
      isStandalone: standaloneMatch || navigatorStandalone,
    }
  } catch {
    return { isIosSafari: false, isStandalone: false }
  }
}

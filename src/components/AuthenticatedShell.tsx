import { AppLockGate } from './AppLockGate'
import { AppShell } from './AppShell'
import { ToastHost } from './ToastHost'
import { DompetkuProvider } from '../hooks/useDompetkuData'

export function AuthenticatedShell({ userId }: { userId: string }) {
  return (
    <AppLockGate>
      <DompetkuProvider key={userId}>
        <ToastHost />
        <AppShell />
      </DompetkuProvider>
    </AppLockGate>
  )
}

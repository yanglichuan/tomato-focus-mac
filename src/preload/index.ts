import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('focusBridge', {
  notify: (payload: { title: string; body: string; urgent?: boolean }) =>
    ipcRenderer.invoke('system:notify', payload),
  setAlwaysOnTop: (enabled: boolean) => ipcRenderer.invoke('window:set-always-on-top', enabled),
  setCompact: (enabled: boolean) => ipcRenderer.invoke('window:set-compact', enabled),
  setPreventSleep: (enabled: boolean) => ipcRenderer.invoke('power:set-prevent-sleep', enabled),
  onTimerCommand: (handler: (command: 'toggle' | 'reset' | 'skip' | 'compact-toggle') => void) => {
    const listeners = [
      ['timer:toggle', () => handler('toggle')],
      ['timer:reset', () => handler('reset')],
      ['timer:skip', () => handler('skip')],
      ['timer:compact-toggle', () => handler('compact-toggle')]
    ] as const

    listeners.forEach(([channel, listener]) => ipcRenderer.on(channel, listener))

    return () => {
      listeners.forEach(([channel, listener]) => ipcRenderer.removeListener(channel, listener))
    }
  }
})

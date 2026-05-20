import { app, BrowserWindow, ipcMain, Menu, Notification, powerSaveBlocker, shell } from 'electron'
import { join } from 'node:path'

let mainWindow: BrowserWindow | null = null
let blockerId: number | null = null

const isMac = process.platform === 'darwin'

function createMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const }
            ]
          }
        ]
      : []),
    {
      label: 'Timer',
      submenu: [
        {
          label: 'Start / Pause',
          accelerator: 'Space',
          click: () => mainWindow?.webContents.send('timer:toggle')
        },
        {
          label: 'Reset',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.webContents.send('timer:reset')
        },
        {
          label: 'Skip Phase',
          accelerator: 'CmdOrCtrl+Right',
          click: () => mainWindow?.webContents.send('timer:skip')
        },
        { type: 'separator' },
        {
          label: 'Compact Mode',
          accelerator: 'CmdOrCtrl+M',
          click: () => mainWindow?.webContents.send('timer:compact-toggle')
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 900,
    minHeight: 620,
    title: 'Tomato Focus',
    backgroundColor: '#101114',
    show: false,
    trafficLightPosition: { x: 18, y: 18 },
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url).catch(() => undefined)
    return { action: 'deny' }
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (rendererUrl) {
    mainWindow.loadURL(rendererUrl).catch(() => undefined)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html')).catch(() => undefined)
  }
}

function startPreventSleep(): void {
  if (blockerId === null) {
    blockerId = powerSaveBlocker.start('prevent-display-sleep')
  }
}

function stopPreventSleep(): void {
  if (blockerId !== null && powerSaveBlocker.isStarted(blockerId)) {
    powerSaveBlocker.stop(blockerId)
  }
  blockerId = null
}

app.whenReady().then(() => {
  app.setName('Tomato Focus')
  createMenu()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  stopPreventSleep()
  if (!isMac) app.quit()
})

ipcMain.handle('system:notify', (_event, payload: { title: string; body: string; urgent?: boolean }) => {
  if (Notification.isSupported()) {
    new Notification({
      title: payload.title,
      body: payload.body,
      urgency: payload.urgent ? 'critical' : 'normal'
    }).show()
  }

  mainWindow?.show()
  mainWindow?.focus()
  if (isMac) app.dock?.bounce(payload.urgent ? 'critical' : 'informational')
  return true
})

ipcMain.handle('window:set-always-on-top', (_event, enabled: boolean) => {
  mainWindow?.setAlwaysOnTop(enabled, 'floating')
  return enabled
})

ipcMain.handle('window:set-compact', (_event, enabled: boolean) => {
  if (!mainWindow) return enabled
  if (enabled) {
    mainWindow.setMinimumSize(460, 460)
    mainWindow.setSize(460, 520, true)
  } else {
    mainWindow.setMinimumSize(900, 620)
    mainWindow.setSize(1120, 760, true)
  }
  mainWindow.center()
  return enabled
})

ipcMain.handle('power:set-prevent-sleep', (_event, enabled: boolean) => {
  if (enabled) startPreventSleep()
  else stopPreventSleep()
  return enabled
})

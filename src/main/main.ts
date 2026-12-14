import { app, BrowserWindow, ipcMain, screen, shell } from 'electron';
import { mkdir, readFile, rename, writeFile, copyFile } from 'node:fs/promises';
import { mkdirSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppConfig } from '../renderer/persistence/config.js';
import { sanitizeConfig } from '../renderer/persistence/config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const configDirectory = join(process.env.XDG_CONFIG_HOME || join(app.getPath('home'), '.config'), 'desktop-fish');
const configPath = join(configDirectory, 'config.json');
let mainWindow: BrowserWindow | null = null;
let saveTimer: NodeJS.Timeout | undefined;
let latestConfig: AppConfig | undefined;
let startupNotice = '';

function visibleBounds(config: AppConfig): AppConfig['window'] {
  const fallback = { ...config.window };
  const displays = screen.getAllDisplays();
  const display = displays.find(({ workArea }) => {
    const w = fallback;
    return w.x < workArea.x + workArea.width - 80 && w.x + w.width > workArea.x + 80
      && w.y < workArea.y + workArea.height - 80 && w.y + w.height > workArea.y + 80;
  });
  if (display) return fallback;
  const area = screen.getPrimaryDisplay().workArea;
  return {
    ...fallback,
    width: Math.min(fallback.width, area.width),
    height: Math.min(fallback.height, area.height),
    x: Math.max(area.x, area.x + Math.round((area.width - fallback.width) / 2)),
    y: Math.max(area.y, area.y + Math.round((area.height - fallback.height) / 2)),
  };
}

async function readStoredConfig(): Promise<AppConfig> {
  try {
    const raw = await readFile(configPath, 'utf8');
    return sanitizeConfig(JSON.parse(raw));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return sanitizeConfig({});
    try {
      const backup = `${configPath}.corrupt-${Date.now()}`;
      if (existsSync(configPath)) await copyFile(configPath, backup);
      startupNotice = '配置文件无法读取，已保留备份并恢复默认设置。';
    } catch { /* A read-only config directory must not block startup. */ }
    console.error('Failed to read Desktop Fish config:', error);
    return sanitizeConfig({});
  }
}

async function writeConfig(config: AppConfig): Promise<boolean> {
  latestConfig = sanitizeConfig(config);
  try {
    await mkdir(configDirectory, { recursive: true });
    const temporary = `${configPath}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(latestConfig, null, 2)}\n`, 'utf8');
    await rename(temporary, configPath);
    return true;
  } catch (error) {
    console.error('Failed to save Desktop Fish config:', error);
    mainWindow?.webContents.send('config:notice', '设置暂时无法保存，请检查配置目录权限。');
    return false;
  }
}

function writeConfigSync(config: AppConfig): void {
  latestConfig = sanitizeConfig(config);
  mkdirSync(configDirectory, { recursive: true });
  const temporary = `${configPath}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(latestConfig, null, 2)}\n`, 'utf8');
  renameSync(temporary, configPath);
}

function captureWindow(window: BrowserWindow): void {
  if (!latestConfig) return;
  const maximized = window.isMaximized();
  const bounds = maximized ? window.getNormalBounds() : window.getBounds();
  latestConfig = { ...latestConfig, window: { ...bounds, maximized } };
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (latestConfig) {
      try { writeConfigSync(latestConfig); }
      catch (error) { console.error('Failed to save Desktop Fish window config:', error); }
    }
  }, 350);
}

function registerIpc(): void {
  ipcMain.handle('config:load', () => readStoredConfig());
  ipcMain.handle('config:save', (_event, value: unknown) => {
    try { writeConfigSync(sanitizeConfig(value)); return true; }
    catch (error) { console.error('Failed to save Desktop Fish config:', error); return false; }
  });
  ipcMain.handle('config:flush', () => {
    if (saveTimer) clearTimeout(saveTimer);
    return latestConfig ? writeConfig(latestConfig) : Promise.resolve(false);
  });
  ipcMain.handle('window:command', (_event, command: string) => {
    if (!mainWindow) return;
    if (command === 'minimize') mainWindow.minimize();
    if (command === 'maximize') mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
    if (command === 'close') mainWindow.close();
  });
  ipcMain.handle('window:always-on-top', (_event, enabled: boolean) => {
    mainWindow?.setAlwaysOnTop(enabled === true);
  });
  ipcMain.handle('window:resize', (_event, width: unknown, height: unknown) => {
    if (!mainWindow || typeof width !== 'number' || typeof height !== 'number') return;
    const area = screen.getDisplayMatching(mainWindow.getBounds()).workArea;
    const safeWidth = Math.round(Math.max(240, Math.min(width, area.width)));
    const safeHeight = Math.round(Math.max(180, Math.min(height, area.height)));
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    mainWindow.setSize(safeWidth, safeHeight, true);
  });
  ipcMain.on('window:move', (_event, deltaX: unknown, deltaY: unknown) => {
    if (!mainWindow || typeof deltaX !== 'number' || typeof deltaY !== 'number') return;
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY) || mainWindow.isMaximized()) return;
    const [x = 0, y = 0] = mainWindow.getPosition();
    mainWindow.setPosition(Math.round(x + deltaX), Math.round(y + deltaY));
  });
}

async function createWindow(): Promise<void> {
  const config = await readStoredConfig();
  latestConfig = config;
  const bounds = visibleBounds(config);
  mainWindow = new BrowserWindow({
    title: 'Desktop Fish',
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 240,
    minHeight: 180,
    frame: false,
    show: false,
    backgroundColor: '#c6e9e4',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.webContents.once('did-finish-load', () => {
    if (startupNotice) mainWindow?.webContents.send('config:notice', startupNotice);
    startupNotice = '';
  });
  mainWindow.setAlwaysOnTop(config.ui.alwaysOnTop);
  mainWindow.on('resize', () => mainWindow && captureWindow(mainWindow));
  mainWindow.on('move', () => mainWindow && captureWindow(mainWindow));
  mainWindow.on('maximize', () => mainWindow && captureWindow(mainWindow));
  mainWindow.on('unmaximize', () => mainWindow && captureWindow(mainWindow));
  mainWindow.on('minimize', () => mainWindow?.webContents.send('window:visibility', true));
  mainWindow.on('restore', () => mainWindow?.webContents.send('window:visibility', false));
  mainWindow.on('hide', () => mainWindow?.webContents.send('window:visibility', true));
  mainWindow.on('show', () => mainWindow?.webContents.send('window:visibility', false));
  mainWindow.on('closed', () => { mainWindow = null; });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (bounds.maximized) mainWindow.maximize();
  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl) await mainWindow.loadURL(rendererUrl);
  else await mainWindow.loadFile(join(__dirname, '../../dist/index.html'));
}

app.whenReady().then(async () => {
  registerIpc();
  await createWindow();
  app.on('activate', () => { if (!mainWindow) void createWindow(); });
});

app.on('before-quit', () => {
  if (saveTimer) clearTimeout(saveTimer);
  if (mainWindow && latestConfig) {
    const maximized = mainWindow.isMaximized();
    const bounds = maximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    latestConfig = { ...latestConfig, window: { ...bounds, maximized } };
    try { writeConfigSync(latestConfig); }
    catch (error) { console.error('Failed to save Desktop Fish config on exit:', error); }
  }
});
app.on('window-all-closed', () => app.quit());

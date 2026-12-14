import type { AppConfig } from '../renderer/persistence/config.js';
import type { SpeciesId } from '../renderer/species/catalog.js';

export type WindowCommand = 'minimize' | 'maximize' | 'close';

export interface DesktopApi {
  loadConfig(): Promise<Partial<AppConfig>>;
  saveConfig(config: AppConfig): Promise<boolean>;
  flushConfig(): Promise<boolean>;
  window(command: WindowCommand): Promise<void>;
  setAlwaysOnTop(enabled: boolean): Promise<void>;
  resizeWindow(width: number, height: number): Promise<void>;
  moveWindow(deltaX: number, deltaY: number): void;
  onVisibilityChange(callback: (hidden: boolean) => void): () => void;
  onConfigNotice(callback: (message: string) => void): () => void;}

export type { AppConfig, SpeciesId };

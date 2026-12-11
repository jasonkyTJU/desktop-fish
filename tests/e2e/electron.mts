import { _electron as electron, expect } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const configHome = mkdtempSync(join(tmpdir(), 'desktop-fish-electron-'));
const options = {
  executablePath: process.env.DESKTOP_FISH_BINARY || 'node_modules/electron/dist/electron',
  args: process.env.DESKTOP_FISH_BINARY ? ['--no-sandbox'] : ['.', '--no-sandbox'],
  env: {
    ...process.env,
    DISPLAY: process.env.DISPLAY || ':1',
    XAUTHORITY: process.env.XAUTHORITY || '/run/user/1000/gdm/Xauthority',
    XDG_CONFIG_HOME: configHome,
  },
};

let application = await electron.launch(options);
try {
  let page = await application.firstWindow();
  await expect(page.locator('canvas')).toBeVisible();
  expect(await page.evaluate(() => typeof window.desktop)).toBe('object');
  await page.getByTitle('选择鱼儿').click();
  await page.getByRole('button', { name: '增加金鱼', exact: true }).click();
  await expect(page.locator('.count-badge')).toHaveText('9');
  await page.getByRole('button', { name: '关闭选鱼面板' }).click();
  await page.getByTitle('喂食 (F)').click();
  await page.getByTestId('aquarium').click({ position: { x: 480, y: 210 } });
  await expect(page.getByRole('status')).toContainText('开饭啦');
  await application.close();

  const saved = JSON.parse(readFileSync(join(configHome, 'desktop-fish/config.json'), 'utf8')) as { fish: { goldfish: number } };
  expect(saved.fish.goldfish).toBe(1);
  application = await electron.launch(options);
  page = await application.firstWindow();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('.count-badge')).toHaveText('9');
  console.log('PASS: desktop API, fish selection, feeding, atomic config save and restart restoration');
} finally {
  await application.close();
  rmSync(configHome, { recursive: true, force: true });
}

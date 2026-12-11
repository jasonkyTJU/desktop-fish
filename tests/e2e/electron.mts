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
  await page.getByTitle('设置').click();
  await page.getByLabel('每次投喂粒数', { exact: true }).fill('1');
  await page.getByRole('button', { name: '关闭设置' }).click();
  await page.keyboard.press('f');
  await expect(page.getByRole('status')).toContainText('已从水面撒下 1 粒鱼食');
  await page.waitForTimeout(450);
  await page.getByTitle('设置').click();
  await page.getByLabel('每次投喂粒数', { exact: true }).fill('20');
  await page.getByRole('button', { name: '关闭设置' }).click();
  await page.keyboard.press('f');
  await expect(page.getByRole('status')).toContainText('已从水面撒下 20 粒鱼食');
  await application.close();

  const saved = JSON.parse(readFileSync(join(configHome, 'desktop-fish/config.json'), 'utf8')) as { fish: { goldfish: number }; feeding: { pelletCount: number } };
  expect(saved.fish.goldfish).toBe(1);
  expect(saved.feeding.pelletCount).toBe(20);
  application = await electron.launch(options);
  page = await application.firstWindow();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('.count-badge')).toHaveText('9');
  await expect(page.getByRole('button', { name: '喂食 · 20 粒', exact: true })).toBeVisible();
  console.log('PASS: desktop API, fish selection, feeding, atomic config save and restart restoration');
} finally {
  await application.close();
  rmSync(configHome, { recursive: true, force: true });
}

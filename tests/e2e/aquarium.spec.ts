import { test, expect } from '@playwright/test';

test('启动、选鱼、定点喂食、暂停与配置恢复', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByTestId('aquarium').locator('canvas')).toBeVisible();
  await expect(page.getByText('正在布置你的鱼缸')).toBeHidden();
  await expect(page.locator('.count-badge')).toHaveText('8');

  await page.getByTitle('选择鱼儿').click();
  await expect(page.locator('.species-row')).toHaveCount(12);
  await page.getByRole('button', { name: '增加金鱼', exact: true }).click();
  await expect(page.getByLabel('金鱼数量', { exact: true })).toHaveText('1');
  await page.getByRole('button', { name: '关闭选鱼面板' }).click();

  await page.getByTitle('喂食 (F)').click();
  await page.getByTestId('aquarium').click({ position: { x: 550, y: 250 } });
  await expect(page.getByRole('status')).toContainText('开饭啦');
  await page.getByTitle('暂停 / 继续 (空格)').click();
  await expect(page.getByTitle('喂食 (F)')).toBeDisabled();

  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByText('正在布置你的鱼缸')).toBeHidden();
  await expect(page.locator('.count-badge')).toHaveText('9');
  expect(errors).toEqual([]);
});

test('小窗口、设置、清空鱼群与空缸提示', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.getByText('正在布置你的鱼缸')).toBeHidden();
  await page.screenshot({ path: 'artifacts/aquarium-small.png' });
  await page.getByTitle('设置').click();
  await page.getByRole('button', { name: '低', exact: true }).click();
  await expect(page.getByRole('button', { name: '低', exact: true })).toHaveClass('selected');
  await page.keyboard.press('Escape');
  await page.getByTitle('选择鱼儿').click();
  await page.getByRole('button', { name: '清空鱼群' }).click();
  await page.getByRole('button', { name: '确定清空' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: '鱼缸空空的' })).toBeVisible();
  await page.getByRole('button', { name: '添加鱼儿' }).click();
  await page.getByRole('button', { name: '增加金鱼', exact: true }).click();
  await expect(page.getByLabel('金鱼数量', { exact: true })).toHaveText('1');
});

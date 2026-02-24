import { test, expect } from '@playwright/test';

test.describe('Copilot Web Relay', () => {
  test('ページが正常に読み込まれる', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Copilot Web Relay/);
  });

  test('ツールバーが表示される', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.title')).toHaveText('Copilot Web Relay');
    await expect(page.locator('.btn-start')).toBeVisible();
  });

  test('WebSocket 接続が確立される', async ({ page }) => {
    await page.goto('/');
    // 接続状態が "connected" になるまで待つ
    await expect(page.locator('.status-text')).toHaveText('connected', { timeout: 5000 });
  });

  test('Start Session ボタンをクリックできる', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.status-text')).toHaveText('connected', { timeout: 5000 });

    const startBtn = page.locator('.btn-start');
    await expect(startBtn).toBeEnabled();

    // WebSocket メッセージの監視
    const wsMessages: string[] = [];
    page.on('websocket', (ws) => {
      ws.on('framesent', (frame) => {
        wsMessages.push(frame.payload as string);
      });
    });

    await startBtn.click();

    // セッション開始メッセージが送信されたことを確認
    await page.waitForTimeout(1000);
    const sessionMsg = wsMessages.find((m) => {
      try {
        const parsed = JSON.parse(m);
        return parsed.type === 'session' && parsed.action === 'start';
      } catch {
        return false;
      }
    });
    expect(sessionMsg).toBeDefined();
  });
});

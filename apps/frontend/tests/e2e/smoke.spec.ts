import { expect, test } from '@playwright/test'

test.describe('Frontend core flows', () => {
  test('renders public landing page at root', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/.+/)
    await expect(page.locator('body')).toBeVisible()
  })

  test('redirects unauthenticated visitors from protected console routes to login', async ({
    page,
  }) => {
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/login\?redirect=(?:%2F|\/)dashboard/)
    await expect(page.locator('input[type="email"], input[name="email"]').first()).toBeVisible()
    await expect(page.locator('input[type="password"]').first()).toBeVisible()
  })

  test('renders 404 page for unknown routes', async ({ page }) => {
    await page.goto('/non-existent-route-e2e-check')
    await expect(page.locator('body')).toBeVisible()
    await expect(page).toHaveURL(/non-existent-route-e2e-check/)
  })
})

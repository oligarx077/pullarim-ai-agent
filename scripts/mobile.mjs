import { chromium } from 'playwright-core'
import { memoryDb } from '../test/finance.test.js'
import { service } from '../tgcloud/lib/service.js'
import { preview } from 'vite'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
// Тест работает в памяти и заменяет подключение Telegram. Личные данные не нужны.
test('мобильная версия, ввод, отмена и OCR', async () => {
  const server = await preview({
    preview: { host: '127.0.0.1', port: 4291, strictPort: true },
  })
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const page = await browser.newPage({
      viewport: { width: 360, height: 780 },
    })
    const db = memoryDb()
    await service(db, 1, { action: 'language', lang: 'ru' })
    await page.exposeFunction('fixture', async (input) => {
      const data = await service(db, 1, input)
      return { ...data, count: data.rows.length }
    })
    await page.route('https://telegram.org/**', (r) =>
      r.fulfill({
        contentType: 'application/javascript',
        body: `window.Telegram={WebApp:{ready(){},expand(){},initData:'test',Serverless:{call(m,i,cb){window.fixture(i).then(v=>cb(null,v),e=>cb(e))}}}}`,
      }),
    )
    page.on('pageerror', (e) => console.log(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 140))
    })
    page.setDefaultTimeout(5000)
    await page.goto(
      process.env.CHECK_PUBLISHED === '1'
        ? 'https://app9109996733.tgcloud.ai/'
        : 'http://127.0.0.1:4291',
    )
    const click = async (name) =>
      page.getByRole('button', { name, exact: true }).first().click()
    const save = async () => {
      await click('Подтвердить')
      await page.waitForSelector('.sheet', { state: 'hidden' })
    }
    await click('Начальный остаток')
    await page.fill('[name=amount]', '1500000')
    await save()
    await page.fill('.quick input', 'Бензин 150 тыс сум')
    await page.press('.quick input', 'Enter')
    await save()
    mkdirSync('private/previews', { recursive: true })
    const shot = async (name) => {
      await page.waitForTimeout(450)
      await page.screenshot({ path: 'private/previews/' + name + '.png' })
    }
    await page.waitForFunction(
      () => document.querySelector('.wallet-art img')?.naturalWidth > 0,
    )
    assert.match(
      await page.locator('.wallet-art img').evaluate((img) => img.currentSrc),
      /app\.webp/,
    )
    await shot('home')
    await click('Язык')
    await shot('languages')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await click('Language')
    await click('O‘zbekcha')
    await page.setViewportSize({ width: 320, height: 650 })
    await shot('uz')
    await click('Til')
    await click('Русский')
    await click('Помощь')
    await shot('help')
    await click('Команды для бота')
    await page.getByText('/balance', { exact: false }).first().waitFor()
    await click('Назад')
    await click('Как работать?')
    await click('Назад')
    await click('Назад')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.waitForFunction(() =>
      document.querySelector('.wallet-art img').currentSrc.endsWith('app.png'),
    )
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await click('История')
    await page.setViewportSize({ width: 360, height: 780 })
    await page.waitForSelector('section svg g', { timeout: 15000 })
    await shot('history')
    await page.getByText('Бензин', { exact: true }).first().click()
    await page.fill('[name=amount]', '25000')
    await save()
    assert.equal((await service(db, 1, { action: 'get' })).total, '147500000')
    await page.getByText('Бензин', { exact: true }).first().click()
    await click('Отменить операцию')
    await save()
    await page.setViewportSize({ width: 320, height: 650 })
    for (const name of [
      'История',
      'Календарь',
      'Счета',
      'Настройки',
      'Главная',
    ]) {
      await click(name)
      if (name === 'Настройки') {
        const motion = page.getByRole('checkbox', { name: 'Анимации Spark 3D' })
        await motion.uncheck()
        await page.waitForFunction(() =>
          document
            .querySelector('header img')
            .currentSrc.endsWith('language.png'),
        )
        await motion.check()
        await shot('settings')
      }
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        ),
        false,
      )
    }
    await page.setViewportSize({ width: 430, height: 890 })
    await shot('wide')
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 860
      c.height = 350
      const ctx = c.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, 860, 350)
      ctx.font = 'bold 48px Arial'
      ctx.fillStyle = 'black'
      ctx.fillText('МАГАЗИН', 45, 75)
      ctx.fillText('ИТОГО 45000', 45, 220)
      return c.toDataURL().split(',')[1]
    })
    await page.setInputFiles('.capture input', {
      name: 'test.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    })
    await page.waitForSelector('[name=amount]', { timeout: 45000 })
    assert.equal(Number(await page.inputValue('[name=amount]')), 45000)
    assert.equal((await service(db, 1, { action: 'get' })).total, '150000000')
  } finally {
    await browser?.close()
    await server.close()
  }
})

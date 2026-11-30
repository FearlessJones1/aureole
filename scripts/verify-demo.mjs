import puppeteer from 'puppeteer-core'

const url = process.argv[2]
if (!url) {
  console.error('Usage: node scripts/verify-demo.mjs http://127.0.0.1:PORT')
  process.exit(1)
}

const errors = []
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--autoplay-policy=no-user-gesture-required',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
  ],
})

try {
  const page = await browser.newPage()
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => {
    errors.push(String(error))
  })
  page.on('requestfailed', (request) => {
    const failedUrl = request.url()
    if (failedUrl.endsWith('/favicon.ico')) return
    errors.push(`request failed: ${failedUrl} ${request.failure()?.errorText ?? ''}`)
  })

  await page.setViewport({ width: 1180, height: 820, deviceScaleFactor: 2 })
  await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 })

  const title = await page.title()
  if (title !== 'Aureole') errors.push(`unexpected title: ${title}`)

  const theme = await page.$eval('.app', (node) => node.getAttribute('data-theme'))
  if (theme !== 'gold') errors.push(`default theme was ${theme}`)

  const clicked = await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find((node) =>
      node.textContent?.includes('Watch a demo'),
    )
    if (!(button instanceof HTMLButtonElement)) return false
    button.click()
    return true
  })
  if (!clicked) errors.push('could not find the demo button')
  await page.waitForFunction(
    () => document.querySelector('.app')?.getAttribute('data-mode') === 'demo',
    { timeout: 5000 },
  )

  const sample = () =>
    page.evaluate(() => {
      const canvas = document.querySelector('canvas')
      if (!canvas) return null
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      const width = 96
      const height = 54
      const copy = document.createElement('canvas')
      copy.width = width
      copy.height = height
      const copyCtx = copy.getContext('2d')
      if (!copyCtx) return null
      copyCtx.drawImage(canvas, 0, 0, width, height)
      const data = copyCtx.getImageData(0, 0, width, height).data
      let gold = 0
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i] ?? 0
        const g = data[i + 1] ?? 0
        const b = data[i + 2] ?? 0
        if (r > 90 && g > 45 && b < 120 && r > b + 15) gold += 1
      }
      return { pixels: Array.from(data), gold }
    })

  const first = await sample()
  await new Promise((resolve) => setTimeout(resolve, 450))
  const second = await sample()
  if (!first || !second) errors.push('could not read the canvas')
  else {
    let changed = 0
    const length = Math.min(first.pixels.length, second.pixels.length)
    for (let i = 0; i < length; i += 4) {
      if (
        first.pixels[i] !== second.pixels[i] ||
        first.pixels[i + 1] !== second.pixels[i + 1] ||
        first.pixels[i + 2] !== second.pixels[i + 2]
      ) {
        changed += 1
      }
    }
    if (changed < 30) errors.push(`demo did not animate (${changed} pixels changed)`)
    if (second.gold < 12) errors.push(`gold theme was not visible (${second.gold} gold pixels)`)
    console.log(`animated pixels: ${changed}, gold pixels: ${second.gold}`)
  }

  const energy = await page.evaluate(() => {
    const meter = document.querySelector('[role="meter"]')
    return meter ? meter.getAttribute('aria-valuenow') : null
  })
  console.log(`meter: ${energy}`)

  await page.screenshot({ path: process.env.SCREENSHOT || '/tmp/aureole-gold-demo.png' })
} finally {
  await browser.close()
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log('demo verified')

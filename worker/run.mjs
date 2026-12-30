import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { recognize } from './openai.mjs'
import { reserve } from '../tgcloud/lib/recognition.js'
import { hiddenKey } from './prompt.mjs'

const owner = Number(
  process.env.PULLARIM_OWNER ||
    JSON.parse(
      readFileSync('private/worker.json', 'utf8').replace(/^\uFEFF/, ''),
    ).owner,
)
if (!Number.isSafeInteger(owner) || owner < 1) throw Error('PULLARIM_OWNER')
const check = process.argv.includes('--check')
const piped = process.argv.includes('--stdin')
function cloud(op, params = {}) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, NO_COLOR: '1' }
    delete env.OPENAI_API_KEY
    delete env.TGCLOUD_DEBUG
    const proc = spawn(process.execPath, ['worker/bridge.mjs'], {
      env,
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
      timeout: 45000,
    })
    let text = ''
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (s) => {
      text += s
      if (text.length > 3000000) proc.kill()
    })
    proc.once('error', () => reject(Error('cloud')))
    proc.stdin.on('error', () => reject(Error('stdin')))
    proc.once('close', (code) => {
      const match = /PULL_RESULT(.+?)PULL_END/.exec(text)
      if (code !== 0 || !match) return reject(Error('bridge'))
      try {
        resolve(JSON.parse(match[1]))
      } catch {
        reject(Error('parse'))
      }
    })
    proc.stdin.end(JSON.stringify({ op, owner, ...params }))
  })
}
if (check || !piped) {
  const status = await cloud('check').catch(() => null)
  if (!status?.ready) {
    console.error(
      'Telegram Serverless недоступен. Проверьте сеть и вход tgcloud.',
    )
    process.exit(1)
  }
  console.log('Telegram Serverless: доступен')
}
if (!check) {
  // Сохраняем совместимость с запуском через SecureString из PowerShell.
  const key = piped ? readFileSync(0, 'utf8').trim() : await hiddenKey()
  if (!key) process.exit(0)
  if (!/^sk-[a-zA-Z0-9_-]{20,}$/.test(key)) {
    console.error('Проверьте формат проектного ключа')
    process.exit(1)
  }
  // Проверяем доступность моделей до включения распознавания.
  for (const model of ['gpt-transcribe', 'gpt-6-luna']) {
    const res = await fetch('https://api.openai.com/v1/models/' + model, {
      headers: { Authorization: 'Bearer ' + key },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok)
      throw Error('Нет доступа к ' + model + ' (HTTP ' + res.status + ')')
  }
  let running = true
  process.on('SIGINT', () => {
    running = false
  })
  process.on('SIGTERM', () => {
    running = false
  })
  console.log('Pullarim 0.5 · Обработчик запущен. Остановка — Ctrl+C.')
  try {
    while (running) {
      try {
        const job = await cloud('poll')
        if (job) {
          let outcome = { cost: reserve, result: null }
          try {
            outcome = await recognize(job, key)
          } catch (e) {
            console.warn(
              /^http \d{3}$/.test(e.message)
                ? e.message
                : 'Не удалось распознать файл',
            )
          }
          await cloud('finish', { mid: job.mid, ...outcome })
          continue
        }
      } catch {
        console.warn(
          'Проверьте соединение с Telegram Serverless и авторизацию tgcloud',
        )
      }
      if (running) await sleep(12000)
    }
  } finally {
    await cloud('stop').catch(() => {})
  }
}

// Административная задача tgcloud run. Публичной HTTP-точки для неё нет.
import { api, db, cache } from 'sdk'
import { copy, validate, maxSize, period, reserve } from '../lib/recognition.js'
import { ledger } from '../lib/ledger.js'
import { defaults } from '../lib/finance.js'
import { formatMoney, labels } from '../lib/pilot.js'
import { button } from '../lib/keyboard.js'
import { withSpark } from '../lib/spark.js'

// В среде Telegram нет Buffer. Разбиваем результат на небольшие блоки.
function encode(bytes) {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const parts = []
  let part = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n =
      (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0)
    part +=
      chars[n >> 18] +
      chars[(n >> 12) & 63] +
      (i + 1 < bytes.length ? chars[(n >> 6) & 63] : '=') +
      (i + 2 < bytes.length ? chars[n & 63] : '=')
    if (part.length >= 8192) {
      parts.push(part)
      part = ''
    }
  }
  return parts.join('') + part
}
function output(value) {
  return 'PULL_RESULT' + JSON.stringify(value) + 'PULL_END'
}
export default async function (input) {
  const { owner, op } = input
  if (!Number.isSafeInteger(owner) || owner < 1) throw Error('owner')
  const now = Math.floor(Date.now() / 1000)
  if (op === 'check') {
    await db.get('SELECT COUNT(*) AS n FROM recognition WHERE owner=:o', {
      ':o': owner,
    })
    return output({ ready: true })
  }
  const book = ledger(db, owner)
  const lang = (await book.language()) || 'uz'
  const t = copy[lang]
  if (op === 'poll') {
    await cache.set('online/' + owner, true, { ttl: 55 })
    const job = await db.get(
      "SELECT job FROM recognition WHERE owner=:o AND state='queued' AND expires>=:now AND period=:p ORDER BY expires LIMIT 1",
      { ':o': owner, ':now': now, ':p': period(now) },
    )
    if (!job) return output(null)
    const key = { ':j': job.job, ':o': owner }
    const changed = await db.run(
      "UPDATE recognition SET state='running' WHERE job=:j AND owner=:o AND state='queued'",
      key,
    )
    if (!changed.rowsAffected) return output(null)
    const k = 'file/' + job.job
    try {
      const info = await cache.get(k)
      if (!info) throw Error('expired')
      const bytes = await api.getFileContent(info.file)
      if (!bytes.length || bytes.length > maxSize) throw Error('size')
      return output({
        mid: info.mid,
        mime: info.mime,
        duration: info.duration,
        base64: encode(bytes),
      })
    } catch {
      await db.run(
        "UPDATE recognition SET state='failed',cost=0 WHERE job=:j AND owner=:o",
        key,
      )
      await api.sendMessage({ chat_id: owner, text: t.failed })
      return output(null)
    }
  }
  if (op === 'stop') {
    await cache.delete('online/' + owner)
    return output(null)
  }
  if (op !== 'finish' || !Number.isSafeInteger(input.mid))
    throw Error('operation')
  const job = owner + '/' + input.mid
  const k = 'file/' + job
  const info = await cache.get(k)
  const entry = validate(input.result)
  const cost =
    Number.isInteger(input.cost) && input.cost > 0 && input.cost <= reserve
      ? input.cost
      : reserve
  const changed = await db.run(
    "UPDATE recognition SET state='done',cost=:c WHERE job=:j AND owner=:o AND state='running' AND expires>=:now",
    { ':c': cost, ':j': job, ':o': owner, ':now': now },
  )
  if (!changed.rowsAffected) return output(false)
  await cache.delete(k)
  if (!entry || !info) {
    await api.sendMessage({ chat_id: owner, text: t.failed })
    return output(false)
  }
  if (!(await book.draft(info.mid, info.date, entry))) return output(false)
  const l = labels[lang]
  const category = defaults(lang).categories.find(
    (c) => c.id === entry.category,
  )
  const text = [
    t.review,
    'Pullarim · ' + l[entry.kind] + ' · ' + category.name,
    formatMoney(entry.units),
  ].join('\n')
  const keys = [
    [
      button('✓ ' + l.yes, 'yes:' + info.mid, 'success'),
      button('× ' + l.no, 'no:' + info.mid),
    ],
  ]
  await withSpark(keys, (inline_keyboard) =>
    api.sendMessage({
      chat_id: owner,
      text,
      reply_markup: { inline_keyboard },
    }),
  )
  return output(true)
}

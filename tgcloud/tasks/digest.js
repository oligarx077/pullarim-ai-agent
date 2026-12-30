import { api, db } from 'sdk'
import { snapshot } from '../lib/service.js'
import { notifications } from '../lib/reports.js'

// Очередь сохраняется в БД. Пропущенный запуск обрабатывается следующим тиком.
export default async function () {
  const now = Math.floor(Date.now() / 1000)
  await db.run(
    "UPDATE recognition SET state='expired',cost=0 WHERE state='queued' AND expires<:now",
    { ':now': now },
  )
  await db.run('DELETE FROM recognition WHERE expires<:cutoff', {
    ':cutoff': now - 32 * 86400,
  })
  const users = await db.all(
    'SELECT owner,version FROM settings WHERE next_run>0 AND next_run<=:now ORDER BY next_run LIMIT 20',
    { ':now': now },
  )
  for (const { owner, version } of users) {
    const keys = { ':owner': owner, ':version': version }
    const claim = await db.run(
      'UPDATE settings SET next_run=:next WHERE owner=:owner AND version=:version AND next_run>0 AND next_run<=:now',
      { ...keys, ':now': now, ':next': now + 600 },
    )
    if (!claim.rowsAffected) continue
    const data = await snapshot(db, owner)
    if (data.version !== version) continue
    for (const item of notifications(data)) {
      const token = { ':token': owner + '/' + item.key }
      const lock = await db.run(
        'INSERT INTO notices(token,owner,sent) VALUES(:token,:owner,:now) ON CONFLICT(token) DO NOTHING',
        { ...token, ':owner': owner, ':now': now },
      )
      if (!lock.rowsAffected) continue
      try {
        await api.sendMessage({ chat_id: owner, text: item.text })
      } catch (error) {
        // Повторяем только явно отклонённый запрос, исключая повтор при потере ответа.
        if (error.code === 429 || error.code >= 500) {
          await db.run('DELETE FROM notices WHERE token=:token', token)
          await db.run(
            'UPDATE settings SET next_run=:next WHERE owner=:owner AND version=:version',
            {
              ...keys,
              ':next': now + Math.max(error.parameters?.retry_after || 0, 300),
            },
          )
        } else if (error.code === 403) {
          await db.run(
            'UPDATE settings SET next_run=0 WHERE owner=:owner AND version=:version',
            keys,
          )
          break
        } else console.warn('Delivery uncertain', error.code)
      }
    }
  }
}

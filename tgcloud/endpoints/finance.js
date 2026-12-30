import { db, EndpointError } from 'sdk'
import { service } from '../lib/service.js'

// Telegram проверяет initData до вызова. Идентификатор из формы игнорируется.
export default async function (input, ctx) {
  const owner = ctx.initData?.user?.id
  if (!owner) throw new EndpointError('auth')
  try {
    const data = await service(db, owner, input)
    // История передаётся частями, статистика рассчитана по всем записям.
    const offset =
      input.action === 'get' &&
      Number.isSafeInteger(input.offset) &&
      input.offset > 0
        ? input.offset
        : 0
    return {
      ...data,
      count: data.rows.length,
      rows: data.rows.slice(offset, offset + 50),
    }
  } catch (error) {
    if (['stale', 'amount', 'invalid'].includes(error.message))
      throw new EndpointError(error.message)
    throw error
  }
}

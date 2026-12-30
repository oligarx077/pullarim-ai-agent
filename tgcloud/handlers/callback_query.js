import { api } from 'sdk'
import { handle } from '../lib/bot.js'

export default async function (query) {
  // Истёкший идентификатор кнопки не должен мешать обработке подтверждения.
  try {
    await api.answerCallbackQuery({ callback_query_id: query.id })
  } catch (error) {
    if (error.code !== 400) throw error
  }
  await handle(query.message, query)
}

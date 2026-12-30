// Идентификаторы из Telegram getStickerSet. Храним строками для точности.
// https://t.me/addemoji/PullarimCyberLime_by_pullarimagent
export const spark = {
  app: '5307627181743059283',
  income: '5307514155383695964',
  expense: '5307712234980419156',
  balance: '5307994848123464327',
  history: '5305633290420533613',
  help: '5308015807563872398',
  language: '5305303475586906088',
  'help:how': '5307787594476595465',
  'help:list': '5307503821692382653',
  nav: '5307609417758324231',
  yes: '5305635373479671679',
  no: '5305740643128095404',
}

function decorate(key) {
  const action = key.web_app ? 'app' : key.callback_data || ''
  if (action.startsWith('lang:') && key.style === 'success')
    return {
      ...key,
      text: key.text.replace(/\s+✓$/u, ''),
      icon_custom_emoji_id: spark.yes,
    }
  const id = spark[action] || spark[action.split(':')[0]]
  if (!id) return key
  // Все три локализации используют один и тот же набор декоративных префиксов.
  const text = key.text
    .replace(/^(?:＋|−|💳|🕘|💡|🌐|📖|⚡|←|✓|×)\s+/u, '')
    .replace(/ ↗$/u, '')
  return { ...key, text, icon_custom_emoji_id: id }
}

// Повторяем только запрос, явно отклонённый из-за значков. Сетевые ошибки не дублируем.
export async function withSpark(keys, deliver) {
  const styled = keys.map((row) => row.map(decorate))
  try {
    return await deliver(styled)
  } catch (error) {
    const reason = [error.description, error.message].join(' ')
    if (
      error.code !== 400 ||
      !/emoji|premium|icon_custom|BUTTON_ICON/i.test(reason) ||
      !styled.flat().some((k) => k.icon_custom_emoji_id)
    )
      throw error
    return deliver(keys)
  }
}

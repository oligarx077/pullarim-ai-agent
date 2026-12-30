import { labels } from './pilot.js'

// Нейтральные кнопки наследуют тему клиента. Знаки сохраняют смысл без цвета.
export const button = (text, callback_data, style) =>
  style ? { text, callback_data, style } : { text, callback_data }

// Общий порядок и название каждого языка для бота и Mini App.
export const locales = [
  ['uz', '🇺🇿', 'O‘zbekcha', 'Tilni tanlang'],
  ['ru', '🇷🇺', 'Русский', 'Выберите язык'],
  ['en', '🇬🇧', 'English', 'Choose a language'],
]
export function languageMenu(lang) {
  const active = locales.find(([code]) => code === lang)
  const heading = active ? active[3] : locales.map((l) => l[3]).join('\n')
  const keys = locales.map(([code, flag, name]) => [
    button(
      flag + '  ' + name + (code === lang ? '  ✓' : ''),
      'lang:' + code,
      code === lang ? 'success' : undefined,
    ),
  ])
  if (active) keys.push([keyboard(lang).back('nav:main')])
  return { text: '🌐  Pullarim AI Agent\n\n' + heading, keys }
}

const copy = {
  ru: ['Открыть Pullarim', 'История', 'Назад', 'Главное меню'],
  uz: ['Pullarimni ochish', 'Tarix', 'Orqaga', 'Asosiy menyu'],
  en: ['Open Pullarim', 'History', 'Back', 'Main menu'],
}
export function keyboard(language) {
  const lang = ['ru', 'uz', 'en'].includes(language) ? language : 'uz'
  const [open, history, back, title] = copy[lang]
  const t = labels[lang]
  const app = {
    text: open + ' ↗',
    style: 'primary',
    web_app: { url: 'https://app9109996733.tgcloud.ai/' },
  }
  return {
    app,
    title: 'Pullarim · ' + title,
    back: (target) => button('← ' + back, target),
    main: [
      [app],
      [
        button('＋ ' + t.income, 'income', 'success'),
        button('− ' + t.expense, 'expense', 'danger'),
      ],
      [
        button('💳 ' + t.balance, 'balance'),
        button('🕘 ' + history, 'history'),
      ],
      [button('💡 ' + t.help, 'help'), button('🌐 ' + t.language, 'language')],
    ],
  }
}

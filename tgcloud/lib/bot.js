import { api, db, cache } from 'sdk'
import { mediaFlow } from './recognition.js'
import { ledger } from './ledger.js'
import { formatMoney, labels, parseEntry } from './pilot.js'
import { snapshot, loadSettings } from './service.js'
import { describeDue, report } from './reports.js'
import { classify, localClock } from './finance.js'
import { helpPage } from './help.js'

import { keyboard, button, languageMenu } from './keyboard.js'
import { withSpark, spark } from './spark.js'
const examples = {
  opening: '/opening 100000',
  income: '+500000',
  expense: '-25000',
}

function describe(t, row) {
  const kind =
    row.kind === 'transfer' ? '⇄' : row.kind === 'debt' ? '↘' : t[row.kind]
  return (
    kind + ' · ' + formatMoney(row.units) + (row.note ? ' · ' + row.note : '')
  )
}

// Обе точки входа используют один сценарий. В группах и каналах бот молчит.
export async function handle(message, callback) {
  const owner = callback ? callback.from.id : message?.from?.id
  if (!owner || message?.chat?.type !== 'private' || message.chat.id !== owner)
    return
  const book = ledger(db, owner)
  const input = callback ? callback.data || '' : (message.text || '').trim()
  const language = /^lang:(uz|ru|en)$/.exec(input)
  if (callback && language) await book.setLanguage(language[1])
  const lang = await book.language()
  const t = labels[lang] || labels.uz
  const { main, app, title } = keyboard(lang)
  const send = (text, keys = main) =>
    withSpark(keys, (inline_keyboard) =>
      api.sendMessage({
        chat_id: owner,
        text,
        reply_markup: { inline_keyboard },
      }),
    )
  if (
    await mediaFlow({
      db,
      cache,
      owner,
      m: message,
      callback,
      lang,
      now: Math.floor(Date.now() / 1000),
      reply: (text, keys) =>
        keys
          ? api.sendMessage({
              chat_id: owner,
              text,
              reply_parameters: { message_id: message.message_id },
              reply_markup: { inline_keyboard: keys },
            })
          : send(text),
      edit: (text) =>
        api.editMessageText({
          chat_id: owner,
          message_id: message.message_id,
          text,
          reply_markup: { inline_keyboard: [] },
        }),
    })
  )
    return
  const guide =
    'Pullarim AI Agent · UZS\n\n' +
    t.guide +
    '\n\n' +
    Object.entries(examples)
      .map(([kind, sample]) => t[kind] + '  ' + sample)
      .join('\n') +
    '\n' +
    {
      ru: 'Бензин 150 тыс сум',
      uz: 'Benzin 150 ming so‘m',
      en: 'Fuel 150000 UZS',
    }[lang || 'uz']
  const action = callback
    ? input
    : input
        .split(' ')[0]
        .replace(/@pullarimagent$/i, '')
        .replace(/^\//, '')
  // Сохраняем исходный отчёт или квитанцию. Внутри справки меняем одно сообщение.
  if (
    callback &&
    (language ||
      ['nav:main', 'nav:help', 'help:how', 'help:list'].includes(action))
  ) {
    const page = language
      ? {
          text:
            'Pullarim  ·  ' +
            { ru: 'Русский', uz: 'O‘zbekcha', en: 'English' }[lang] +
            '  ✓\n\n' +
            guide.split('\n\n').slice(1).join('\n\n'),
          keys: main,
        }
      : action === 'nav:main'
        ? { text: title, keys: main }
        : helpPage(lang, action)
    try {
      return await withSpark(page.keys, (inline_keyboard) =>
        api.editMessageText({
          chat_id: owner,
          message_id: message.message_id,
          text: page.text,
          reply_markup: { inline_keyboard },
        }),
      )
    } catch (error) {
      if (error.code !== 400) throw error
      if (/message is not modified/i.test(error.description || error.message))
        return
      // Старое сообщение может быть недоступно для редактирования.
      return send(page.text, page.keys)
    }
  }
  if (action === 'help') {
    const page = helpPage(lang, action)
    return send(page.text, page.keys)
  }
  if (action === 'app') return send('Pullarim AI Agent', [[app]])
  if (
    action === 'start' ||
    action === 'language' ||
    (!lang && !callback && !input.startsWith('/') && !parseEntry(input))
  ) {
    const page = languageMenu(lang)
    // Позиции сущностей Telegram считаются в кодовых единицах UTF-16.
    const titleOffset = page.text.indexOf('Pullarim')
    try {
      return await withSpark(page.keys, (inline_keyboard) =>
        api.sendMessage({
          chat_id: owner,
          text: page.text,
          entities: [
            {
              type: 'custom_emoji',
              offset: 0,
              length: '🌐'.length,
              custom_emoji_id: spark.language,
            },
            {
              type: 'bold',
              offset: titleOffset,
              length: 'Pullarim AI Agent'.length,
            },
          ],
          reply_markup: { inline_keyboard },
        }),
      )
    } catch (error) {
      if (error.code !== 400) throw error
      return send(page.text, page.keys)
    }
  }
  if (action === 'balance')
    return send(t.balance + ' · ' + formatMoney(await book.balance()))
  if (['accounts', 'payments', 'report', 'budget'].includes(action)) {
    const data = await snapshot(db, owner)
    if (action === 'accounts')
      return send(
        data.accounts
          .slice(0, 30)
          .map((a) => a.name + ' · ' + formatMoney(a.balance))
          .join('\n'),
      )
    if (action === 'payments')
      return send(describeDue(data, data.due) || t.empty)
    if (action === 'budget')
      return send(
        t.expense +
          ' · ' +
          formatMoney(data.month.expense) +
          ' / ' +
          (data.budget ? formatMoney(data.budget) : '∞'),
      )
    return send(report(data, 'month', data.day))
  }
  if (action === 'history') {
    const rows = await book.history()
    const { config } = await loadSettings(db, owner)
    const lines = rows.map((row) => {
      const day = localClock(row.created * 1000, config.zone).day
      return day + '  ' + describe(t, row)
    })
    return send(lines.length ? t.history + '\n\n' + lines.join('\n') : t.empty)
  }
  const decision = /^(yes|no):(\d+)$/.exec(input)
  if (callback && decision) {
    const { row, changed } = await book.resolve(
      decision[2],
      decision[1] === 'yes',
    )
    if (!changed) return send(t.stale)
    const result = row.status === 'posted' ? t.saved : t[row.status]
    const text =
      result +
      '\n' +
      describe(t, row) +
      '\n' +
      t.balance +
      ' · ' +
      formatMoney(await book.balance())
    return withSpark(main, (inline_keyboard) =>
      api.editMessageText({
        chat_id: owner,
        message_id: message.message_id,
        text,
        reply_markup: { inline_keyboard },
      }),
    )
  }
  if (Object.keys(examples).includes(action) && !input.includes(' ')) {
    return send(t.guide + '\n' + examples[action])
  }
  const entry = callback ? null : parseEntry(input)
  if (!entry) return send(guide)
  const id = message.message_id
  if (await book.draft(id, message.date, entry)) {
    const { config } = await loadSettings(db, owner)
    const category = config.categories.find(
      (c) => c.id === classify(entry.kind, entry.note),
    )
    return send(
      describe(t, entry) +
        '\nPullarim' +
        (category ? ' · ' + category.name : ''),
      [
        [
          button('✓ ' + t.yes, 'yes:' + id, 'success'),
          button('× ' + t.no, 'no:' + id),
        ],
      ],
    )
  }
}

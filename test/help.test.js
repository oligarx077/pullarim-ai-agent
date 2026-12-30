import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Подменяем только Telegram SDK. Тестируем реальные обработчики без отправки сообщений.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name !== 'sdk') return next(name, context)
    const code = `
   export const cache={}
   export const db={lang:null,get:async()=>({lang:db.lang}),run:async(_,params)=>{db.lang=params[':lang']}}
   export const api={sent:[],answerCallbackQuery:async()=>{},sendMessage:async msg=>api.sent.push(msg),editMessageText:async msg=>api.sent.push(msg)}
  `
    return {
      shortCircuit: true,
      url: 'data:text/javascript,' + encodeURIComponent(code),
    }
  },
})
const { api, db } = await import('sdk')
const { default: message } = await import('../tgcloud/handlers/message.js')
const { default: callback } =
  await import('../tgcloud/handlers/callback_query.js')
hooks.deregister()
const chat = {
  message_id: 77,
  from: { id: 1 },
  chat: { type: 'private', id: 1 },
}
const click = (data) =>
  callback({ id: 'q', from: chat.from, message: chat, data })
test('Выбор языка по одной кнопке в строке и возврат после смены', async () => {
  db.lang = undefined
  await message({ ...chat, text: '/start' })
  assert.equal(
    api.sent.at(-1).entities[0].custom_emoji_id,
    '5305303475586906088',
  )
  const grid = () => api.sent.at(-1).reply_markup.inline_keyboard
  assert.deepEqual(
    grid().map((row) => row.length),
    [1, 1, 1],
  )
  assert.match(
    api.sent.at(-1).text,
    /Tilni tanlang\nВыберите язык\nChoose a language/,
  )
  for (const [i, code] of ['uz', 'ru', 'en'].entries()) {
    await click(grid()[i][0].callback_data)
    assert.equal(db.lang, code)
    assert.equal(api.sent.at(-1).message_id, 77)
    assert.ok(grid()[0][0].web_app)
    await click('language')
    assert.equal(grid()[i][0].style, 'success')
    assert.ok(grid()[i][0].icon_custom_emoji_id)
    assert.equal(grid()[3][0].callback_data, 'nav:main')
  }
})
const commands =
  'start app opening income expense balance accounts history payments budget report language help'.split(
    ' ',
  )
for (const [lang, how, list, phrase, description] of [
  [
    'ru',
    'Как работать?',
    'Команды для бота',
    'Укажите начальный остаток',
    'Записать расход',
  ],
  [
    'uz',
    'Qanday foydalaniladi?',
    'Bot buyruqlari',
    'Boshlang‘ich qoldiqni kiriting',
    'Xarajatni kiritish',
  ],
  [
    'en',
    'How to use Pullarim',
    'Bot commands',
    'Set your opening balance',
    'Record an expense',
  ],
]) {
  test('Помощь, инструкция и все команды · ' + lang, async () => {
    db.lang = lang
    api.sent.length = 0
    await click('help')
    await message({ ...chat, text: '/help' })
    await message({ ...chat, text: '/help@pullarimagent' })
    assert.equal(api.sent.length, 3)
    const menu = api.sent[0]
    assert.deepEqual(api.sent, [menu, menu, menu])
    const buttons = menu.reply_markup.inline_keyboard.flat()
    assert.deepEqual(
      buttons.map((b) => b.text),
      [how, list, { ru: 'Назад', uz: 'Orqaga', en: 'Back' }[lang]],
    )
    assert.doesNotMatch(menu.text, /100000/)
    await click(buttons[0].callback_data)
    assert.ok(api.sent[3].text.includes(phrase))
    await click(buttons[1].callback_data)
    const text = api.sent[4].text
    assert.ok(text.includes(description))
    assert.deepEqual(
      [...text.matchAll(/^\/(\w+) /gm)].map((m) => m[1]),
      commands,
    )
    assert.equal(api.sent.length, 5)
    assert.equal(buttons[0].style, 'primary')
    assert.ok(buttons.every((b) => b.icon_custom_emoji_id))
    for (const detail of api.sent.slice(3, 5)) {
      const keys = detail.reply_markup.inline_keyboard.flat()
      assert.equal(detail.message_id, 77)
      assert.equal(keys.length, 1)
      assert.equal(keys[0].text, buttons[2].text)
      await click(keys[0].callback_data)
      assert.deepEqual(api.sent.at(-1).reply_markup, menu.reply_markup)
      assert.equal(api.sent.at(-1).message_id, 77)
    }
    await click(buttons[2].callback_data)
    const main = api.sent.at(-1)
    assert.equal(main.message_id, 77)
    const grid = main.reply_markup.inline_keyboard
    assert.ok(grid.flat().every((b) => b.icon_custom_emoji_id))
    assert.deepEqual(
      grid.map((r) => r.length),
      [1, 2, 2, 2],
    )
    assert.equal(grid[0][0].style, 'primary')
    assert.equal(grid[0][0].web_app.url, 'https://app9109996733.tgcloud.ai/')
    assert.deepEqual(
      grid[1].map((b) => b.style),
      ['success', 'danger'],
    )
    assert.deepEqual(
      grid
        .slice(1)
        .flat()
        .map((b) => b.callback_data),
      ['income', 'expense', 'balance', 'history', 'help', 'language'],
    )
    assert.ok(
      grid[2][1].text.endsWith(
        { ru: 'История', uz: 'Tarix', en: 'History' }[lang],
      ),
    )
  })
}
test('Если старое сообщение недоступно, справка приходит отдельным сообщением', async () => {
  const edit = api.editMessageText
  db.lang = 'ru'
  api.editMessageText = async () => {
    throw { code: 400, description: 'message to edit not found' }
  }
  try {
    await click('nav:help')
    assert.equal(api.sent.at(-1).message_id, undefined)
    assert.equal(
      api.sent.at(-1).reply_markup.inline_keyboard[2][0].callback_data,
      'nav:main',
    )
  } finally {
    api.editMessageText = edit
  }
})
test('Учитывается текущий язык даже при нажатии старой кнопки', async () => {
  db.lang = 'ru'
  await click('help')
  const old = api.sent.at(-1).reply_markup.inline_keyboard.flat()
  db.lang = 'uz'
  await click(old[1].callback_data)
  assert.match(api.sent.at(-1).text, /^Bot buyruqlari/)
})

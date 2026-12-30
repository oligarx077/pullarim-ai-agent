import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { registerHooks } from 'node:module'
import { recognize } from '../worker/openai.mjs'
import {
  attachment,
  validate,
  mediaFlow,
  enqueue,
  reserve,
  copy,
} from '../tgcloud/lib/recognition.js'
import { ledger } from '../tgcloud/lib/ledger.js'

// Телеграм, медиа и API полностью имитируются. Платных запросов нет.
const sql = new DatabaseSync(':memory:')
sql.exec(`CREATE TABLE recognition(job TEXT PRIMARY KEY,owner INTEGER,period TEXT,state TEXT,expires INTEGER,cost INTEGER);
CREATE TABLE profiles(owner INTEGER PRIMARY KEY,lang TEXT);
CREATE TABLE entries(source TEXT PRIMARY KEY,owner INTEGER,created INTEGER,kind TEXT,units INTEGER,note TEXT,status TEXT,category TEXT,fee INTEGER DEFAULT 0,account TEXT DEFAULT 'main',target TEXT DEFAULT '');`)
const db = {
  get: (q, p) => sql.prepare(q).get(p),
  run: (q, p) => ({ rowsAffected: sql.prepare(q).run(p).changes }),
}
const cache = new Map()
cache.add = (k, v) => {
  if (cache.has(k)) return false
  cache.set(k, v)
  return true
}
const sent = []
const api = {
  sendMessage: (m) => sent.push(m),
  getFileContent: () => Buffer.from('ffd8ff0012', 'hex'),
}
globalThis.testSdk = { api, db, cache }
const hook = registerHooks({
  resolve(name, ctx, next) {
    return name === 'sdk'
      ? {
          url: 'data:text/javascript,export const {api,db,cache}=globalThis.testSdk',
          shortCircuit: true,
        }
      : next(name, ctx)
  },
})
const task = (await import('../tgcloud/tasks/recognize.js')).default
hook.deregister()
const run = async (args) =>
  JSON.parse((await task(args)).slice('PULL_RESULT'.length, -'PULL_END'.length))
const result = {
  status: 'ok',
  currency: 'UZS',
  amount: '123.45',
  kind: 'expense',
  category: 'fuel',
}
const now = Math.floor(Date.now() / 1000)
const photo = { file_id: 'photo', file_size: 80, width: 100, height: 50 }
const mock = async (url, opts) => {
  assert.ok(url.endsWith('/responses'))
  const body = JSON.parse(opts.body)
  assert.equal(body.store, false)
  assert.equal(body.text.format.strict, true)
  return Response.json({
    status: 'completed',
    usage: { input_tokens: 100, output_tokens: 35 },
    output: [
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify(result) }],
      },
    ],
  })
}
test('фото, согласие, очередь, черновик, однократное подтверждение', async () => {
  const owner = 1
  const book = ledger(db, owner)
  await book.setLanguage('ru')
  const options = {
    db,
    cache,
    owner,
    m: { message_id: 27, date: now, photo: [photo] },
    now,
    lang: 'ru',
    reply: (text) => sent.push(text),
    edit: (text) => sent.push(text),
  }
  await mediaFlow(options)
  assert.equal(sent.pop(), copy.ru.offline)
  await run({ owner, op: 'poll' })
  await mediaFlow(options)
  assert.equal(sent.pop(), copy.ru.consent)
  assert.equal(await run({ owner, op: 'poll' }), null)
  const consent = { ...options, callback: { data: 'ai:yes:27' } }
  await mediaFlow({ ...consent, owner: 2 })
  assert.equal(sent.pop(), copy.ru.stale)
  await mediaFlow(consent)
  assert.equal(sent.pop(), copy.ru.queued)
  await mediaFlow(consent)
  assert.equal(sent.pop(), copy.ru.stale)
  const job = await run({ owner, op: 'poll' })
  assert.equal(job.base64, api.getFileContent().toString('base64'))
  assert.equal(await run({ owner, op: 'poll' }), null)
  const response = await recognize(job, 'fixture', mock)
  assert.ok(response.cost < reserve)
  const finish = { owner, op: 'finish', mid: 27, ...response }
  assert.equal(await run(finish), true)
  assert.equal(await run(finish), false)
  assert.match(sent.at(-1).text, /Топливо/)
  assert.equal(await book.balance(), '0')
  assert.equal((await book.resolve(27, true)).changed, true)
  assert.equal((await book.resolve(27, true)).changed, false)
  assert.equal(await book.balance(), '-12345')
  assert.equal(cache.has('file/1/27'), false)
})
test('отказ и истечение срока согласия не создают задач', async () => {
  const base = {
    db,
    cache,
    owner: 1,
    lang: 'en',
    now,
    reply: () => {},
    edit: () => {},
  }
  for (const id of [28, 29]) {
    await mediaFlow({
      ...base,
      m: { date: now, message_id: id, photo: [photo] },
    })
    await mediaFlow({
      ...base,
      callback: { data: id === 28 ? 'ai:no:28' : 'ai:yes:29' },
      now: id === 28 ? now : now + 301,
    })
  }
  assert.equal(await run({ owner: 1, op: 'poll' }), null)
})
test('банковский скриншот в PNG, неподдерживаемые файлы и неоднозначные данные', async () => {
  const info = attachment({ document: { ...photo, mime_type: 'image/png' } })
  assert.equal(
    (
      await recognize(
        {
          ...info,
          base64: Buffer.from('89504e470d0a1a0a', 'hex').toString('base64'),
        },
        'fixture',
        mock,
      )
    ).result.amount,
    '123.45',
  )
  assert.equal(
    attachment({ document: { ...photo, mime_type: 'application/pdf' } }),
    null,
  )
  assert.equal(attachment({ voice: { ...photo, duration: 61 } }), null)
  for (const patch of [
    { kind: 'income' },
    { currency: 'USD' },
    { amount: '-3' },
    { status: 'unclear' },
    { amount: '0' },
    { category: 'other_income' },
    { amount: '1000.001' },
  ])
    assert.equal(validate({ ...result, ...patch }), null)
})
test('голосовое проходит через транскрипцию, затем Responses API', async () => {
  const voice = {
    base64: Buffer.from('OggSvoice').toString('base64'),
    duration: 9,
    mime: 'audio/ogg',
  }
  const calls = []
  const reply = await recognize(voice, 'fixture', async (url, opts) => {
    calls.push(url)
    if (url.endsWith('/transcriptions')) {
      assert.equal(opts.body.get('model'), 'gpt-transcribe')
      assert.equal(opts.body.get('file').type, 'audio/ogg')
      return Response.json({ text: 'Benzin 123,45' })
    }
    assert.ok(opts.body.includes('Benzin'))
    return mock(url, opts)
  })
  assert.equal(calls.length, 2)
  assert.deepEqual(reply.result, result)
  await assert.rejects(
    recognize(voice, 'fixture', async () => new Response('', { status: 429 })),
    /429/,
  )
})
test('помесячное резервирование независимо для разных пользователей', async () => {
  for (let i = 0; i < 12; i++) assert.ok(await enqueue(db, 3, '3/' + i, now))
  assert.equal(await enqueue(db, 3, '3/99', now), false)
  assert.ok(await enqueue(db, 4, '4/99', now))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { service, snapshot } from '../tgcloud/lib/service.js'
import { ledger } from '../tgcloud/lib/ledger.js'
import { dueDate, forecast, localClock, shift } from '../tgcloud/lib/finance.js'
import { notifications, report } from '../tgcloud/lib/reports.js'

test('лимит распределяет бюджет до конца месяца с учётом счетов', () => {
  const bills = [{ date: '2028-02-29', kind: 'expense', units: 2000 }]
  assert.equal(
    forecast('90000', bills, '2028-02-28', 7000, '1000').safe,
    '2000',
  )
})
test('совет за месяц учитывает кафе и подписки', async () => {
  const d = await snapshot(memoryDb(), 1)
  d.lang = 'ru'
  d.rows = ['c6', 'c7', 'c1'].map((category) => ({
    category,
    date: d.day,
    kind: 'expense',
    units: -50000,
    fee: 0,
  }))
  assert.match(report(d, 'month', d.day), /около 100,00 UZS/)
})

export function memoryDb() {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE profiles(owner INTEGER PRIMARY KEY,lang TEXT);
 CREATE TABLE entries(source TEXT PRIMARY KEY,owner INTEGER,created INTEGER,kind TEXT,units INTEGER,note TEXT,status TEXT,account TEXT DEFAULT 'main',target TEXT DEFAULT '',fee INTEGER DEFAULT 0,category TEXT DEFAULT '',revision INTEGER DEFAULT 0);
 CREATE TABLE settings(owner INTEGER PRIMARY KEY,version INTEGER,data TEXT,next_run INTEGER);`)
  return {
    run: (sql, p) => ({ rowsAffected: sqlite.prepare(sql).run(p).changes }),
    get: (sql, p) => sqlite.prepare(sql).get(p),
    all: (sql, p) => sqlite.prepare(sql).all(p),
  }
}
const id = () => crypto.randomUUID()
test('редактирование и отмена ограничены владельцем и версией', async () => {
  const db = memoryDb()
  const original = await service(db, 1, {
    action: 'entry',
    id: id(),
    kind: 'expense',
    amount: '51',
    account: 'main',
    category: 'c1',
  })
  const edit = {
    action: 'edit',
    id: id(),
    revision: 0,
    source: original.rows[0].source,
    amount: '55.25',
    category: 'c7',
    note: 'Обед',
  }
  await assert.rejects(service(db, 2, edit))
  const result = await service(db, 1, edit)
  assert.equal(result.total, '-5525')
  assert.equal(result.trend[5].expense, '5525')
  await assert.rejects(service(db, 1, edit))
  assert.equal(
    (await service(db, 1, { ...edit, action: 'void', revision: 1 })).total,
    '0',
  )
})
test('отмена взноса возвращает срок и блокирует повтор старого запроса', async () => {
  const db = memoryDb()
  const start = (await snapshot(db, 1)).day
  const p = {
    action: 'importPlans',
    version: 0,
    id: id(),
    items: [
      {
        id: id(),
        name: 'Card',
        repeat: 'once',
        kind: 'debt',
        amount: '10',
        start,
        grace: true,
      },
    ],
  }
  await assert.rejects(
    service(db, 1, { ...p, items: [...p.items, ...p.items] }),
  )
  const d = await service(db, 1, p)
  assert.equal(d.debts[0].remaining, '1000')
  const pay = { action: 'pay', id: id(), key: d.due[0].key, revision: 0 }
  const r = await service(db, 1, pay)
  assert.equal(r.debts[0].remaining, '0')
  const undo = await service(db, 1, {
    action: 'void',
    id: id(),
    source: r.rows[0].source,
    revision: 0,
  })
  assert.equal(undo.total, '0')
  await assert.rejects(service(db, 1, pay))
  assert.equal(
    (await service(db, 1, { ...pay, revision: undo.due[0].revision })).total,
    '-1000',
  )
})
test('остатки старого журнала, проверка владельца и переводы с комиссией', async () => {
  const db = memoryDb()
  const book = ledger(db, 1)
  await book.draft(1, 100, { kind: 'opening', units: 10000, note: '' })
  await book.resolve(1, true)
  const target = id()
  await service(db, 1, {
    action: 'account',
    name: 'Card',
    version: 0,
    id: target,
  })
  const input = {
    action: 'entry',
    id: id(),
    account: 'main',
    kind: 'transfer',
    amount: '50',
    target,
    fee: '1.21',
  }
  await service(db, 1, input)
  const result = await service(db, 1, input)
  assert.deepEqual(
    result.accounts.map((a) => a.balance),
    ['4879', '5000'],
  )
  assert.equal(result.month.expense, '121')
  assert.equal(result.total, await book.balance())
  assert.equal(result.month.income, '0')
  await assert.rejects(service(db, 2, input))
  await assert.rejects(service(db, 1, { ...input, target: 'main' }))
  await assert.rejects(
    service(db, 1, {
      action: 'category',
      name: 'Old',
      id: id(),
      version: 0,
      kind: 'expense',
    }),
  )
  assert.equal((await snapshot(db, 2)).total, '0')
})
test('план и факт разделены, двойная оплата исключена', async () => {
  const db = memoryDb()
  const start = (await snapshot(db, 1)).day
  const data = await service(db, 1, {
    action: 'plan',
    id: id(),
    version: 0,
    account: 'main',
    kind: 'debt',
    name: 'Debt',
    repeat: 'monthly',
    count: 3,
    start,
    amount: '33333.33',
    last: '33333.34',
  })
  assert.equal(data.total, '0')
  assert.equal(
    data.due.reduce((s, p) => s + p.units, 0),
    10000000,
  )
  const pay = { action: 'pay', id: id(), key: data.due[0].key }
  const result = await service(db, 1, pay)
  assert.equal(result.month.debt, '3333333')
  assert.equal(result.month.expense, '0')
  assert.equal(result.due.length, 2)
  await assert.rejects(service(db, 1, { ...pay, id: id() }))
  assert.equal((await snapshot(db, 1)).total, '-3333333')
})
test('короткие месяцы, пятница, переход года и часовой пояс', () => {
  const plan = { repeat: 'monthly', start: '2027-01-31' }
  assert.equal(dueDate(plan, 1), '2027-02-28')
  assert.equal(dueDate(plan, 2), '2027-03-31')
  assert.equal(dueDate({ ...plan, weekdays: true }, 0), '2027-01-29')
  assert.deepEqual(
    localClock(Date.parse('2026-12-31T19:00Z'), 'Asia/Tashkent'),
    { day: '2027-01-01', hour: 0 },
  )
})
test('уведомления за неделю, три дня, сутки, в срок и после срока', async () => {
  const data = await snapshot(memoryDb(), 1, Date.parse('2027-02-01T04:00Z'))
  data.reports = ['day', 'week', 'month']
  data.reminders = true
  data.due = [-1, 0, 1, 2, 3, 7].map((n) => ({
    date: shift(data.day, n),
    kind: 'expense',
    name: 'bill' + n,
    units: 100,
  }))
  const messages = notifications(data)
  assert.equal(messages.length, 4)
  assert.match(messages[2].text, /2027-01-01 — 2027-01-31/)
  assert.doesNotMatch(messages[3].text, /bill2/)
  for (const n of [-1, 0, 1, 3, 7])
    assert.ok(messages[3].text.includes('bill' + n))
  assert.equal(notifications({ ...data, hour: 8 }).length, 0)
})
test('дефицит до зарплаты при плановых платежах', () => {
  const due = [
    { date: '2027-01-02', kind: 'expense', units: 5000000 },
    { date: '2027-01-05', kind: 'income', units: 90000000 },
  ]
  const risk = forecast('100000', due, '2027-01-01', 0, '0')
  assert.equal(risk.safe, '0')
  assert.equal(risk.shortfall, '2027-01-02')
  assert.equal(risk.days, 4)
})

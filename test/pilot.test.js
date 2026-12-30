import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { ledger } from '../tgcloud/lib/ledger.js'
import { formatMoney, parseEntry } from '../tgcloud/lib/pilot.js'
import { receiptTotal } from '../web/receipt.js'
test('свободный ввод и неоднозначные сообщения', () => {
  for (const [text, units] of [
    ['Бензин 150 тыс сум', -15000000],
    ['Maosh 5 mln', 500000000],
    ['Taksi 25 ming so‘m', -2500000],
    ['Paid 123.45 UZS', -12345],
    ['аванс 1,5 млн', 150000000],
  ])
    assert.equal(parseEntry(text)?.units, units, text)
  for (const text of [
    '123',
    'зарплата 20000 кафе 300',
    'такси 3 USD',
    'бензин 10.001',
    'такси 10 и 20',
  ])
    assert.equal(parseEntry(text), null)
})
test('в чеке нужен однозначный итог', () => {
  assert.equal(
    receiptTotal('Товар 550\nИТОГО: 15 000,50\nСдача 700'),
    '15000.50',
  )
  assert.equal(receiptTotal('JAMI 45000'), '45000')
  assert.equal(receiptTotal('TOTAL 250\nJami 350'), '')
  assert.equal(receiptTotal('КАРТА 55555555'), '')
})

test('целые суммы, тийины и проверка неоднозначного ввода', () => {
  assert.equal(
    formatMoney(parseEntry('-25 000,01 кафе').units),
    '−25 000,01 UZS',
  )
  assert.equal(parseEntry('/income 500').units, 50000)
  for (const input of [
    '+0',
    '-2.001',
    '-10 20',
    '-10 хлеб +30',
    '/income -3',
  ]) {
    assert.equal(parseEntry(input), null)
  }
})

test('личные счета, повторное подтверждение, отмена и начальный остаток', async () => {
  // Временная SQLite повторяет схему облачного пилота и интерфейс сырых запросов.
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE profiles(owner INTEGER PRIMARY KEY,lang TEXT);
    CREATE TABLE entries(source TEXT PRIMARY KEY,owner INTEGER,created INTEGER,
      kind TEXT,units INTEGER,note TEXT,status TEXT,account TEXT DEFAULT 'main',target TEXT DEFAULT '',fee INTEGER DEFAULT 0,category TEXT DEFAULT '')`)
  const db = {
    run: (sql, p) => ({ rowsAffected: sqlite.prepare(sql).run(p).changes }),
    get: (sql, p) => sqlite.prepare(sql).get(p),
    all: (sql, p) => sqlite.prepare(sql).all(p),
  }
  const a = ledger(db, 1)
  const b = ledger(db, 2)
  await a.setLanguage('ru')
  assert.equal(await a.language(), 'ru')
  assert.equal(await b.language(), undefined)
  await a.draft(1, 1, parseEntry('/opening 50'))
  assert.equal(await a.balance(), '0')
  assert.equal((await b.resolve(1, true)).changed, false)
  await a.resolve(1, true)
  assert.equal((await a.resolve(1, true)).changed, false)
  assert.equal(await a.draft(1, 1, parseEntry('+1')), false)
  await a.draft(2, 2, parseEntry('/opening 50'))
  assert.equal((await a.resolve(2, true)).row.status, 'conflict')
  await a.draft(3, 3, parseEntry('-1'))
  await a.resolve(3, false)
  await a.draft(4, 4, parseEntry('-0,01'))
  await a.resolve(4, true)
  assert.equal(await a.balance(), '4999')
  assert.equal((await a.history()).length, 2)
  assert.equal(await b.balance(), '0')
  sqlite.close()
})

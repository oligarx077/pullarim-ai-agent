import test from 'node:test'
import assert from 'node:assert/strict'
import { dailyLimit, parseAmount } from '../tgcloud/lib/money.js'

test('точность за пределами безопасного целого Number', () => {
  assert.equal(parseAmount('9007199254740993,01'), 900719925474099301n)
  assert.equal(parseAmount('-0.1'), -10n)
  assert.equal(parseAmount('0.01') + parseAmount('0.09'), 10n)
})

test('отклоняем неоднозначный ввод и избыточную точность', () => {
  for (const value of ['1.001', '1e2', '1,2.3', '', 0.1]) {
    assert.throws(() => parseAmount(value), TypeError)
  }
})

test('резерв исключается однократно, дневной лимит округляется вниз', () => {
  assert.deepEqual(dailyLimit(1100n, 100n, [0n, 200n, 0n]),
    { limit: 266n, available: 800n, firstShortfallDay: null })
})

test('дефицит в одну сотую фиксируется в день возникновения', () => {
  assert.deepEqual(dailyLimit(99n, 0n, [0n, 100n, 0n]),
    { limit: 0n, available: -1n, firstShortfallDay: 2 })
})

test('нулевой горизонт и отрицательные обязательства требуют уточнения', () => {
  assert.throws(() => dailyLimit(0n, 0n, []), TypeError)
  assert.throws(() => dailyLimit(0n, 0n, [-1n]), TypeError)
})

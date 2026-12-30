import test from 'node:test'
import assert from 'node:assert/strict'
import { keyboard, button } from '../tgcloud/lib/keyboard.js'
import { helpPage } from '../tgcloud/lib/help.js'
import { withSpark, spark } from '../tgcloud/lib/spark.js'
test('12 разных эмодзи в основной клавиатуре, помощи и подтверждении', async () => {
  const keys = [
    ...keyboard('ru').main,
    ...helpPage('ru', 'help').keys,
    [
      button('✓ Подтвердить', 'yes:131', 'success'),
      button('× Отменить', 'no:131'),
    ],
  ]
  const result = await withSpark(keys, (k) => k.flat())
  assert.deepEqual(
    result.map((b) => b.icon_custom_emoji_id),
    Object.values(spark),
  )
  assert.equal(new Set(Object.values(spark)).size, 12)
  assert.deepEqual(
    result.map((b) => b.callback_data),
    keys.flat().map((b) => b.callback_data),
  )
  assert.deepEqual(
    result.slice(-2).map((b) => b.text),
    ['Подтвердить', 'Отменить'],
  )
})
test('резервные кнопки и защита от повторной отправки', async () => {
  const keys = keyboard('uz').main
  let count = 0
  const r = await withSpark(keys, async (k) => {
    if (++count === 1) throw { code: 400, description: 'CUSTOM_EMOJI_INVALID' }
    return k
  })
  assert.equal(r, keys)
  await assert.rejects(
    withSpark(keys, async () => {
      count++
      throw Error('timeout')
    }),
  )
  assert.equal(count, 3)
})

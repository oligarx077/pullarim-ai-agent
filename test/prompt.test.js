import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { hiddenKey } from '../worker/prompt.mjs'

for (const cancel of [false, true]) {
  test(
    cancel ? 'Ctrl+C отменяет ввод ключа' : 'Терминал скрывает введённый ключ',
    async () => {
      const input = new PassThrough()
      const output = new PassThrough()
      input.isTTY = output.isTTY = true
      const modes = []
      input.setRawMode = (flag) => modes.push(flag)
      let log = ''
      output.on('data', (chunk) => {
        log += chunk
      })
      const pending = hiddenKey(input, output)
      input.write('fake-test-value')
      input.write(cancel ? '\x03' : '\r')
      assert.equal(await pending, cancel ? '' : 'fake-test-value')
      assert.deepEqual(modes, [true, false])
      assert.match(log, /hidden/)
      assert.doesNotMatch(log, /fake-test-value/)
    },
  )
}

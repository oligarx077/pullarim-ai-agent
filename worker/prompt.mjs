import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'

// Терминал обрабатывает ввод без эха. Ввод не попадает в историю оболочки.
export function hiddenKey(input = process.stdin, output = process.stdout) {
  if (!input.isTTY || !output.isTTY)
    throw Error('Запустите Start-Pullarim.cmd в интерактивном терминале.')
  return new Promise((resolve) => {
    const sink = new Writable({
      write(_chunk, _encoding, done) {
        done()
      },
    })
    const rl = createInterface({
      input,
      output: sink,
      terminal: true,
      historySize: 0,
    })
    let value = ''
    rl.once('SIGINT', () => rl.close())
    rl.once('close', () => {
      output.write('\n')
      sink.end()
      resolve(value)
    })
    rl.question('', (answer) => {
      value = answer.trim()
      rl.close()
    })
    output.write('OpenAI project API key (hidden) > ')
  })
}

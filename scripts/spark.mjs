// Генератор оригинальных миниатюр Spark 3D. Рисуем слои с запасом разрешения.
import { createCanvas, Path2D } from '@napi-rs/canvas'
import { mkdirSync, writeFileSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const dir = 'Spark-3D'
mkdirSync(dir + '/webm', { recursive: true })
const names = [
  'app',
  'income',
  'expense',
  'balance',
  'history',
  'help',
  'language',
  'guide',
  'commands',
  'back',
  'confirm',
  'cancel',
]
const ff = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe'
const canvas = createCanvas(400, 400),
  c = canvas.getContext('2d'),
  tau = Math.PI * 2
const boards = Array.from({ length: 60 }, () => createCanvas(640, 480))
const path = (s) => new Path2D(s)
function rect(x, y, w, h, r) {
  const p = new Path2D()
  p.roundRect(x, y, w, h, r)
  return p
}
function oval(x, y, w, h = w) {
  const p = new Path2D()
  p.ellipse(x, y, w, h, 0, 0, tau)
  return p
}
function gradient(y, h, colors, x = 0) {
  const g = c.createLinearGradient(0, y, x, y + h)
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
  return g
}
const dark = () =>
  gradient(5, 84, ['#58585e', '#303035', '#222226', '#19191c', '#08080b'], 20)
const lime = () =>
  gradient(8, 82, ['#f8ff98', '#d4ff03', '#b5f100', '#cfff00', '#94bd00'])
function fill(p, color) {
  c.fillStyle = color
  c.fill(p)
}
function line(p, w, col) {
  c.lineWidth = w
  c.strokeStyle = col
  c.stroke(p)
}
function move(x, y, fn) {
  c.save()
  c.translate(x, y)
  fn()
  c.restore()
}
function pivot(x, y, r, fn) {
  move(x, y, () => {
    c.rotate(r)
    c.translate(-x, -y)
    fn()
  })
}
function body(p, y = 5, h = 85) {
  move(0, 2, () => fill(p, '#070709'))
  fill(
    p,
    gradient(y, h, ['#aaa9a6', '#4a4a4e', '#242427', '#101012', '#030305'], 12),
  )
  c.save()
  c.clip(p)
  line(p, 4, '#00000044')
  move(0, 2, () => {
    fill(p, dark())
    line(p, 2, '#ffffff18')
  })
  c.restore()
}
// Фаски, рассеянный свет и тень у выступающих лаймовых деталей.
function tube(p, w = 8) {
  move(0, 2, () => line(p, w + 1, '#000000aa'))
  move(0, 1, () => line(p, w, '#577500'))
  line(p, w, lime())
  move(-0.35, -0.75, () => line(p, w * 0.68, '#ddff1e'))
  move(-0.65, -w * 0.22, () => line(p, w * 0.23, '#faffb67a'))
}
function star(x, y, r) {
  move(x, y, () => {
    c.scale(r, r)
    fill(
      path('M0 -1 Q.12 -.14 1 0 Q.12 .12 0 1 Q-.12 .12 -1 0 Q-.14 -.15 0 -1'),
      '#faffdf',
    )
  })
}
function draw(i, t) {
  c.resetTransform()
  c.clearRect(0, 0, 400, 400)
  c.scale(4, 4)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const a = t * tau,
    pulse = (1 - Math.cos(a)) / 2,
    beat = Math.sin(a),
    flash = Math.pow(Math.sin(a / 2), 8)
  if ([1, 2, 9, 10, 11].includes(i)) {
    body(oval(50, 49, 45))
    tube(oval(50, 49, 41), 8)
    move(50, 49, () => {
      if (i < 3) {
        const s = 1 + 0.18 * beat
        c.scale(s, s)
        tube(path(i === 1 ? 'M-20 0H20 M0 -20V20' : 'M-20 0H20'), 11)
      } else if (i === 9) {
        move(3 - 7 * pulse, 0, () =>
          tube(path('M-4 -18L-22 0L-4 18M-22 0H20'), 9),
        )
      } else {
        const p = path(
          i === 10 ? 'M-22 0L-7 15L21 -16' : 'M-15 -15L15 15M15 -15L-15 15',
        )
        line(p, 10, '#829522')
        c.setLineDash([100, 120])
        c.lineDashOffset = 101 * Math.pow(pulse, 5)
        tube(p, 10)
        c.setLineDash([])
      }
    })
    star(25, 17, 2 + 5 * flash)
  } else if (i === 0) {
    move(0, -1.5 * pulse, () => {
      for (const [j, r] of [-0.18, 0.12, -0.085].entries())
        pivot(50, 29, r, () => {
          const p = rect(12 + j * 6, 10 - j * 2, 62, 34, 2)
          fill(p, ['#a7bc76', '#85b6c3', '#cee49b'][j])
          line(p, 1, '#efffd0')
          line(rect(15 + j * 6, 13 - j * 2, 56, 28, 1), 1, '#528752')
          fill(oval(54, 23, 9), '#648d46')
        })
      body(rect(4, 23, 90, 66, 14), 23, 65)
      body(rect(78, 42, 19, 23, 5), 42, 23)
      tube(path('M40 51Q44 47 49 51'), 2.6)
      for (const x of [28, 61]) {
        fill(oval(x, 51, 14), '#0c100a')
        tube(oval(x, 51, 14), 3.4)
        const blink = 1 - 0.93 * Math.exp(-Math.pow((t - 0.64) * 23, 2))
        move(x + beat, 51, () => {
          c.scale(1, blink)
          fill(
            oval(0, 0, 6.6, 9.4),
            gradient(-9, 18, ['#689e00', '#aaff00', '#edff00']),
          )
          star(-1, -3, 3 + 2 * pulse)
        })
      }
      tube(path('M38 69Q45 77 52 69'), 3)
      tube(path('M11 75H20L26 81H33M60 81H66L72 75H84'), 1.6)
      star(17, 33, 4 + 2 * beat)
      star(87, 52, 5)
    })
  } else if (i === 3) {
    pivot(50, 50, -0.17 + 0.07 * beat, () => {
      const p = rect(6, 19, 88, 60, 10)
      body(p, 19, 60)
      fill(rect(14, 32, 21, 16, 4), lime())
      line(path('M21 32V48M28 32V48M14 40H21M28 40H35'), 1.5, '#465818')
      tube(path('M12 68H29L40 57H57L68 46H89'), 2.6)
      fill(oval(68, 65, 8), lime())
      fill(oval(78, 65, 8), lime())
      for (let j = 0; j < 3; j++)
        tube(
          path(
            'M' +
              (70 + j * 5) +
              ' ' +
              (32 - j * 2) +
              'q5 ' +
              (4 + j * 2) +
              ' 0 ' +
              (8 + j * 4),
          ),
          2.2,
        )
      c.save()
      c.clip(p)
      const x = -35 + 170 * t
      const g = c.createLinearGradient(x, 30, x + 30, 40)
      g.addColorStop(0, '#ffffff00')
      g.addColorStop(0.5, '#ffffff55')
      g.addColorStop(1, '#ffffff00')
      fill(p, g)
      c.restore()
    })
  } else if (i === 4) {
    body(oval(50, 49, 44))
    const rim = new Path2D()
    rim.arc(50, 49, 40, Math.PI * 1.18, Math.PI * 2.96)
    tube(rim, 7)
    tube(path('M12 14L15 32L33 28'), 7)
    for (let j = 0; j < 4; j++)
      pivot(50, 49, (j * tau) / 4, () => tube(path('M50 18V22'), 3.5))
    tube(path('M50 49L64 60'), 6)
    pivot(50, 49, a, () => tube(path('M50 49V30'), 6))
  } else if (i === 5) {
    body(
      path(
        'M9 45C9 -6 92 -6 92 45 Q92 86 47 85 L17 94 Q12 96 15 86 L19 71Q9 60 9 45Z',
      ),
    )
    pivot(50, 46, 0.2 * beat, () => {
      tube(path('M34 34C34 15 68 15 66 35C65 47 50 44 50 55'), 9)
      fill(oval(50, 70, 5.8), lime())
    })
  } else if (i === 6) {
    body(oval(50, 49, 44))
    c.save()
    c.clip(oval(50, 49, 41))
    tube(path('M5 49H95M10 24Q50 41 90 24M10 74Q50 57 90 74'), 5)
    for (let j = 0; j < 4; j++) {
      const x = 50 + 40 * Math.sin(((j + t) * Math.PI) / 4 - Math.PI / 2)
      tube(
        path(
          'M50 8C' +
            (50 + (x - 50) * 1.33) +
            ' 17 ' +
            (50 + (x - 50) * 1.33) +
            ' 81 50 90',
        ),
        4,
      )
    }
    c.restore()
    tube(oval(50, 49, 41), 6)
  } else if (i === 7) {
    for (const sign of [1, -1])
      move(50, 50, () => {
        c.scale(sign, 1)
        c.translate(-50, -50)
        const p = path(
          'M50 23Q32 11 10 18Q6 19 6 26V78Q6 83 12 81Q32 75 50 86Z',
        )
        line(p, 5, '#b8ec00')
        body(p, 14, 68)
        for (const y of [34, 47, 60])
          tube(path('M16 ' + y + 'q11 -4 24 1'), 3.5)
      })
    const x = 40 * Math.cos(Math.PI * t)
    c.save()
    c.globalAlpha = Math.min(1, 6 * Math.min(t, 1 - t))
    move(50, 0, () => {
      c.scale(x / 40, 1)
      fill(
        path('M0 22Q25 1 40 12V71Q22 63 0 85Z'),
        gradient(12, 73, ['#f6ff6a', '#aace00']),
      )
    })
    c.restore()
  } else if (i === 8) {
    const p = rect(7, 12, 86, 75, 13)
    body(p, 12, 75)
    c.save()
    c.clip(p)
    fill(rect(7, 12, 86, 18, 0), lime())
    c.restore()
    for (let j = 0; j < 3; j++) fill(oval(17 + j * 9, 22, 2.7), '#1b1b20')
    tube(path('M24 44L40 56L24 68'), 7)
    c.save()
    c.globalAlpha = 1 - 0.9 * flash
    tube(path('M51 68H72'), 7)
    c.restore()
  }
}
function encode(args, input) {
  const p = spawnSync(ff, ['-v', 'error', '-y', ...args], {
    input,
    maxBuffer: 1024 * 1024 * 10,
  })
  if (p.status) throw Error(p.stderr.toString())
}
for (const [i, name] of names.entries()) {
  const frames = []
  for (let n = 0; n < 60; n++) {
    draw(i, n / 60)
    const board = boards[n].getContext('2d')
    if (!i) {
      board.fillStyle = '#111317'
      board.fillRect(0, 0, 640, 480)
    }
    board.drawImage(
      canvas,
      (i % 4) * 160 + 15,
      Math.floor(i / 4) * 160 + 15,
      130,
      130,
    )
    frames.push(Buffer.from(c.getImageData(0, 0, 400, 400).data))
  }
  const file = dir + '/webm/' + name + '.webm'
  encode(
    [
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      '400x400',
      '-r',
      '24',
      '-i',
      '-',
      '-vf',
      'scale=100:100:flags=lanczos,format=yuva420p',
      '-c:v',
      'libvpx-vp9',
      '-auto-alt-ref',
      '0',
      '-b:v',
      '0',
      '-crf',
      '19',
      '-an',
      file,
    ],
    Buffer.concat(frames),
  )
  console.log(name, statSync(file).size)
}
writeFileSync(dir + '/preview.png', boards[0].toBuffer('image/png'))
encode(
  [
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s',
    '640x480',
    '-r',
    '24',
    '-i',
    '-',
    '-filter_complex',
    'split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer',
    '-loop',
    '0',
    dir + '/preview.gif',
  ],
  Buffer.concat(
    boards.map((b) =>
      Buffer.from(b.getContext('2d').getImageData(0, 0, 640, 480).data),
    ),
  ),
)

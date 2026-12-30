// Сохраняем альфа-канал исходных Telegram WebM, первый кадр служит статичной версией.
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const out = 'public/spark'
mkdirSync(out, { recursive: true })
for (const file of readdirSync('Spark-3D/webm').filter((f) =>
  f.endsWith('.webm'),
)) {
  const base = out + '/' + file.slice(0, -5)
  const args = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-c:v',
    'libvpx-vp9',
    '-i',
    'Spark-3D/webm/' + file,
  ]
  const ff = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe'
  execFileSync(ff, [...args, '-frames:v', '1', base + '.png'])
  execFileSync(ff, [
    ...args,
    '-c:v',
    'libwebp',
    '-quality',
    '85',
    '-loop',
    '0',
    base + '.webp',
  ])
  const bytes = readFileSync(base + '.webp')
  if (!bytes.includes('ANIM') || !bytes.includes('ALPH')) throw Error(file)
  console.log(file, bytes.length)
}

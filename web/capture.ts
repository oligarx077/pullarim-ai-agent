import { receiptTotal } from './receipt.js'
export async function scan(file: File, lang: string) {
  if (
    file.size > 12 * 1024 * 1024 ||
    !/^image\/(jpeg|png|webp)$/.test(file.type)
  )
    throw Error()
  const photo = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 2200 / Math.max(photo.width, photo.height))
  canvas.width = Math.round(photo.width * ratio)
  canvas.height = Math.round(photo.height * ratio)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height)
  photo.close()
  const { createWorker } = await import('tesseract.js')
  const path = location.origin + '/ocr/'
  const worker = await createWorker(
    lang === 'ru' ? 'rus+uzb' : lang === 'uz' ? 'uzb+rus' : 'eng+rus',
    1,
    {
      workerPath: path + 'worker.min.js',
      corePath: path + 'core.wasm.js',
      langPath: path,
      workerBlobURL: false,
      errorHandler: () => {},
    },
  )
  try {
    const result = await worker.recognize(canvas)
    return receiptTotal(result.data.text)
  } finally {
    await worker.terminate()
  }
}
// Микрофон доступен только при установленном локальном языковом пакете.
export async function dictate(lang: string): Promise<string> {
  const w = window as any
  const Speech = w.SpeechRecognition || w.webkitSpeechRecognition
  const locale = (
    { ru: 'ru-RU', uz: 'uz-UZ', en: 'en-US' } as Record<string, string>
  )[lang]
  if (
    !Speech?.available ||
    (await Speech.available({ langs: [locale], processLocally: true })) !==
      'available'
  )
    throw Error()
  const speech = new Speech()
  if (!('processLocally' in speech)) throw Error()
  speech.processLocally = true
  speech.lang = locale
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      speech.abort()
      reject(Error())
    }, 15000)
    speech.onresult = (e: any) => resolve(e.results[0][0].transcript)
    speech.onerror = () => reject(Error())
    speech.onend = () => {
      clearTimeout(timer)
      reject(Error())
    }
    speech.start()
  })
}

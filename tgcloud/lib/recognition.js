import { amount, localClock } from './finance.js'

// Разрешены только типизированные поля из справочника. Текст модели не выводится.
export const categories = [
  'groceries',
  'fuel',
  'transport',
  'family',
  'health',
  'telecom',
  'subscriptions',
  'dining',
  'other',
  'salary',
  'advance',
  'other_income',
]
export const limit = 2000000,
  reserve = 160000
export const maxSize = 1024 * 1024
export function validate(result) {
  if (
    !result ||
    result.status !== 'ok' ||
    result.currency !== 'UZS' ||
    !['income', 'expense'].includes(result.kind)
  )
    return null
  const index = categories.indexOf(result.category)
  if (index < 0 || index >= 9 !== (result.kind === 'income')) return null
  if (
    typeof result.amount !== 'string' ||
    !/^\d{1,12}(?:[.,]\d{1,2})?$/.test(result.amount)
  )
    return null
  try {
    const n = amount(result.amount)
    return {
      kind: result.kind,
      category: 'c' + index,
      units: result.kind === 'income' ? n : -n,
      note: '',
    }
  } catch {
    return null
  }
}
export function attachment(m) {
  const voice = m.voice
  if (voice) {
    if (
      !Number.isInteger(voice.duration) ||
      voice.duration < 1 ||
      voice.duration > 60
    )
      return null
    return describe(voice, 'audio/ogg')
  }
  if (m.document)
    return ['image/png', 'image/jpeg'].includes(m.document.mime_type)
      ? describe(m.document, m.document.mime_type)
      : null
  const photo = (m.photo || [])
    .filter((p) => p.file_size > 0 && p.file_size <= maxSize)
    .sort((a, b) => b.width * b.height - a.width * a.height)[0]
  return photo ? describe(photo, 'image/jpeg') : null
}
function describe(file, mime) {
  if (!file.file_id || !(file.file_size > 0 && file.file_size <= maxSize))
    return null
  return { file: file.file_id, mime, duration: file.duration || 0 }
}
export const copy = {
  ru: {
    offline:
      'Распознавание сейчас недоступно. Введите сумму и назначение, например «Бензин 150 тыс сум».',
    invalid:
      'Пришлите одно голосовое до 60 секунд или одно фото чека либо скриншот PNG/JPEG до 1 МБ.',
    consent:
      'Передать этот файл в OpenAI через компьютер владельца бота для распознавания одной операции в сумах? Скройте номера карт, коды и личные данные до отправки. Повторно отправьте скрытую копию, если нужно. В журнале запись появится только после подтверждения.',
    yes: 'Распознать',
    cancel: 'Отмена',
    stale: 'Запрос истёк или уже обработан.',
    queued: 'Распознаю операцию…',
    failed:
      'Не удалось однозначно определить одну операцию в сумах. Введите её вручную.',
    budget: 'Доступного лимита OpenAI на месяц недостаточно.',
    review:
      'Проверьте тип, сумму и категорию. Дата записи — день отправки файла.',
  },
  uz: {
    offline:
      'Hozir tanib olish ishlamayapti. Summani matn bilan yuboring, masalan, «Benzin 150 ming so‘m».',
    invalid:
      '60 soniyagacha bitta ovozli xabar yoki 1 MB gacha bitta chek rasmi yoki PNG/JPEG skrinshot yuboring.',
    consent:
      'Bitta so‘mdagi amaliyotni aniqlash uchun fayl bot egasining kompyuteri orqali OpenAI xizmatiga yuborilsinmi? Karta raqami, kodlar va shaxsiy ma’lumotlarni yashiring. Yozuv faqat tasdiqlangandan keyin saqlanadi.',
    yes: 'Aniqlash',
    cancel: 'Bekor qilish',
    stale: 'So‘rov eskirgan yoki bajarilgan.',
    queued: 'Amaliyot aniqlanmoqda…',
    failed: 'Bitta amaliyot aniqlanmadi. Qo‘lda kiriting.',
    budget: 'OpenAI oylik limiti yetarli emas.',
    review:
      'Tur, summa va toifani tekshiring. Sana fayl yuborilgan kun bo‘ladi.',
  },
  en: {
    offline:
      'Recognition is offline. Type an amount and purpose, e.g. Fuel 150000 UZS.',
    invalid:
      'Send one voice note up to 60 seconds or one receipt or bank screenshot in JPEG/PNG up to 1 MB.',
    consent:
      'Send this file via the bot owner’s computer to OpenAI to identify one UZS transaction? Hide card numbers, codes and personal details before sending. Only confirmed entries affect the ledger.',
    yes: 'Recognize',
    cancel: 'Cancel',
    stale: 'Request expired or already processed.',
    queued: 'Reading transaction…',
    failed: 'Could not identify a single UZS transaction. Enter it manually.',
    budget: 'Insufficient monthly OpenAI allowance.',
    review:
      'Check the type, amount and category. The entry date is the day you sent the file.',
  },
}
export function period(now) {
  return localClock(now * 1000, 'Asia/Tashkent').day.slice(0, 7)
}
export async function enqueue(db, owner, job, now) {
  // Запрос атомарно резервирует верхнюю оценку до обращения к провайдеру.
  const p = {
    ':job': job,
    ':owner': owner,
    ':period': period(now),
    ':expires': now + 180,
    ':cost': reserve,
    ':limit': limit,
  }
  const r = await db.run(
    `INSERT INTO recognition(job,owner,period,state,expires,cost)
 SELECT :job,:owner,:period,'queued',:expires,:cost
 WHERE (SELECT COALESCE(SUM(cost),0) FROM recognition WHERE owner=:owner AND period=:period)+:cost<=:limit
 ON CONFLICT(job) DO NOTHING`,
    p,
  )
  return r.rowsAffected === 1
}
export async function mediaFlow({
  db,
  cache,
  owner,
  m,
  callback,
  lang,
  now,
  reply,
  edit,
}) {
  const t = copy[lang] || copy.uz
  const choice = callback && /^ai:(yes|no):(\d+)$/.exec(callback.data || '')
  if (callback && !choice) return false
  if (!callback && !m.voice && !m.photo && !m.document) return false
  const mid = choice ? Number(choice[2]) : m.message_id
  const job = owner + '/' + mid
  const key = 'file/' + job
  if (!choice) {
    const file = attachment(m)
    if (!file || m.media_group_id) {
      await reply(t.invalid)
      return true
    }
    if (!(await cache.get('online/' + owner))) {
      await reply(t.offline)
      return true
    }
    if (
      await cache.add(
        key,
        { ...file, mid, date: m.date, until: now + 300 },
        { ttl: 600 },
      )
    )
      await reply(t.consent, [
        [
          { text: t.yes, style: 'primary', callback_data: 'ai:yes:' + mid },
          { text: t.cancel, callback_data: 'ai:no:' + mid },
        ],
      ])
    return true
  }
  const file = await cache.get(key)
  if (
    !file ||
    file.until < now ||
    !(await cache.add('decision/' + job, true, { ttl: 600 }))
  ) {
    await reply(t.stale)
    return true
  }
  let message = t.cancel
  if (choice[1] === 'yes') {
    if (!(await cache.get('online/' + owner))) message = t.offline
    else if (await enqueue(db, owner, job, now)) message = t.queued
    else message = t.budget
  }
  if (message !== t.queued) await cache.delete(key)
  await edit(message)
  return true
}

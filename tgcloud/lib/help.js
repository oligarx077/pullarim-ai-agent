import { keyboard, button } from './keyboard.js'
// Имена команд одинаковы в Telegram на всех языках. Переводим их назначение.
const commands = [
  [
    'start',
    'Начать работу и выбрать язык',
    'Ishni boshlash va tilni tanlash',
    'Start and choose a language',
  ],
  [
    'app',
    'Открыть Mini App Pullarim',
    'Pullarim ilovasini ochish',
    'Open the Pullarim Mini App',
  ],
  [
    'opening',
    'Задать начальный остаток',
    'Boshlang‘ich qoldiqni kiritish',
    'Set the opening balance',
  ],
  ['income', 'Записать доход', 'Daromadni kiritish', 'Record income'],
  ['expense', 'Записать расход', 'Xarajatni kiritish', 'Record an expense'],
  [
    'balance',
    'Проверить общий баланс',
    'Umumiy balansni ko‘rish',
    'Check the total balance',
  ],
  [
    'accounts',
    'Посмотреть остатки по счетам',
    'Hisoblar qoldig‘ini ko‘rish',
    'View account balances',
  ],
  [
    'history',
    'Показать последние 10 операций',
    'Oxirgi 10 ta yozuvni ko‘rish',
    'Show the last 10 entries',
  ],
  [
    'payments',
    'Посмотреть ближайшие платежи',
    'Yaqin to‘lovlarni ko‘rish',
    'View upcoming payments',
  ],
  [
    'budget',
    'Сравнить расходы с бюджетом месяца',
    'Xarajatlarni oylik budjet bilan solishtirish',
    'Compare spending with the monthly budget',
  ],
  [
    'report',
    'Получить отчёт за текущий месяц',
    'Joriy oy hisobotini olish',
    'Get this month’s report',
  ],
  ['language', 'Изменить язык', 'Tilni o‘zgartirish', 'Change language'],
  ['help', 'Открыть помощь', 'Yordam menyusini ochish', 'Open help'],
]

const content = {
  ru: {
    prompt: 'Помощь · Pullarim\n\nВыберите раздел.',
    how: 'Как работать?',
    list: 'Команды для бота',
    guide: `1. Укажите начальный остаток
Если на основном счёте ещё нет операций, отправьте /opening 100000. Замените 100000 на свой остаток в сумах.

2. Записывайте по одной операции в сообщении
Доход — +500000 зарплата
Расход — -25000 обед
Можно написать и так — Бензин 150 тыс сум.

3. Проверьте сумму и категорию
Нажмите «Подтвердить», чтобы сохранить запись. Если есть ошибка, нажмите «Отменить» и отправьте исправленное сообщение.

4. Проверьте результат
Отправьте /balance для проверки баланса или /report для отчёта за месяц. Чтобы исправить сохранённую запись, откройте Pullarim → История и нажмите на операцию.

5. Голосовые, чеки и банковские скриншоты
Если включено распознавание, отправьте один файл с одной операцией. Сначала скройте номера карт, коды и личные данные. Отдельно подтвердите передачу в OpenAI и затем проверьте запись.

6. Настройте платежи
Откройте Pullarim → Календарь → Новый платёж. В настройках включите напоминания и выберите периодичность отчётов. Отмечайте платёж только после оплаты.`,
  },
  uz: {
    prompt: 'Yordam · Pullarim\n\nBo‘limni tanlang.',
    how: 'Qanday foydalaniladi?',
    list: 'Bot buyruqlari',
    guide: `1. Boshlang‘ich qoldiqni kiriting
Asosiy hisobda hali yozuv bo‘lmasa, /opening 100000 yuboring. 100000 o‘rniga hisobingizdagi summani so‘mda yozing.

2. Har bir amaliyotni alohida xabarda yuboring
Daromad — +500000 maosh
Xarajat — -25000 tushlik
Benzin 150 ming so‘m deb yozsangiz ham bo‘ladi.

3. Summa va toifani tekshiring
Saqlash uchun «Tasdiqlash» tugmasini bosing. Xato bo‘lsa, «Bekor qilish» tugmasini bosing va tuzatilgan xabarni yuboring.

4. Natijani tekshiring
Balans uchun /balance, oylik hisobot uchun /report yuboring. Saqlangan yozuvni tuzatish uchun Pullarim → Tarix bo‘limida kerakli yozuvni tanlang.

5. Ovozli xabar, chek yoki bank skrinshoti
Xizmat yoqilgan bo‘lsa, bitta amaliyot aks etgan bitta faylni yuboring. Avval karta raqamlari, kodlar va shaxsiy ma’lumotlarni yashiring. OpenAI xizmatiga yuborishni tasdiqlang, so‘ng yozuvni tekshiring.

6. To‘lovlarni rejalashtiring
Pullarim → Taqvim → Yangi to‘lov bo‘limini oching. Sozlamalarda eslatmalarni yoqing va hisobotlar davriyligini tanlang. To‘lovni amalga oshirgandan keyingina uni tasdiqlang.`,
  },
  en: {
    prompt: 'Help · Pullarim\n\nChoose a topic.',
    how: 'How to use Pullarim',
    list: 'Bot commands',
    guide: `1. Set your opening balance
If your main account has no entries yet, send /opening 100000. Replace 100000 with your current balance in UZS.

2. Send one entry per message
Income — +500000 salary
Expense — -25000 lunch
You can also type Fuel 150000 UZS.

3. Check the amount and category
Tap Confirm to save. If something looks wrong, tap Cancel and send a corrected message.

4. Check your records
Send /balance for your balance or /report for this month’s report. To correct a saved entry, open Pullarim → History and tap the entry.

5. Voice notes, receipts and bank screenshots
When recognition is online, send one file with one transaction. Hide card numbers, codes and personal details first. Approve the transfer to OpenAI, then review the draft separately.

6. Schedule payments
Open Pullarim → Calendar → New payment. In Settings, turn on reminders and choose how often to receive reports. Mark each payment as paid only after you make it.`,
  },
}

export function helpPage(language, action) {
  const lang = ['ru', 'uz', 'en'].includes(language) ? language : 'uz'
  const t = content[lang]
  const { back } = keyboard(lang)
  const keys = [[back('nav:help')]]
  if (action === 'help:how') return { text: t.how + '\n\n' + t.guide, keys }
  if (action === 'help:list') {
    const column = { ru: 1, uz: 2, en: 3 }[lang]
    return {
      keys,
      text:
        t.list +
        '\n\n' +
        commands.map((row) => '/' + row[0] + ' — ' + row[column]).join('\n'),
    }
  }
  return {
    text: t.prompt,
    keys: [
      [button('📖 ' + t.how, 'help:how', 'primary')],
      [button('⚡ ' + t.list, 'help:list')],
      [back('nav:main')],
    ],
  }
}

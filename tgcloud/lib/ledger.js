// Все запросы ограничены владельцем из личного чата Telegram.
export function ledger(db, owner) {
  const params = { ':owner': owner }
  return {
    async language() {
      const profile = await db.get(
        'SELECT lang FROM profiles WHERE owner=:owner',
        params,
      )
      return profile?.lang
    },
    setLanguage(lang) {
      return db.run(
        'INSERT INTO profiles(owner,lang) VALUES(:owner,:lang) ON CONFLICT(owner) DO UPDATE SET lang=excluded.lang',
        { ...params, ':lang': lang },
      )
    },
    async balance() {
      // SQLite суммирует целые числа. Строка сохраняет точность при передаче в JS.
      const row = await db.get(
        "SELECT CAST(COALESCE(SUM(CASE WHEN kind='transfer' THEN -fee ELSE units END),0) AS TEXT) AS total FROM entries WHERE owner=:owner AND status='posted'",
        params,
      )
      return row.total
    },
    history() {
      return db.all(
        "SELECT * FROM entries WHERE owner=:owner AND status='posted' ORDER BY created DESC, rowid DESC LIMIT 10",
        params,
      )
    },
    async draft(id, date, entry) {
      const result = await db.run(
        `INSERT INTO entries(source,owner,created,kind,units,note,status,category)
        VALUES(:source,:owner,:date,:kind,:units,:note,'pending',:category)
        ON CONFLICT(source) DO NOTHING`,
        {
          ...params,
          ':source': owner + '/' + id,
          ':date': date,
          ':kind': entry.kind,
          ':units': entry.units,
          ':note': entry.note,
          ':category': entry.category || '',
        },
      )
      return result.rowsAffected === 1
    },
    async resolve(id, confirm) {
      // Одна условная запись исключает повторное проведение и два начальных остатка.
      const source = { ...params, ':source': owner + '/' + id }
      const result = await db.run(
        `UPDATE entries SET status=CASE
        WHEN :confirm=0 THEN 'cancelled'
        WHEN kind='opening' AND EXISTS (
          SELECT 1 FROM entries WHERE owner=:owner AND status='posted' AND (account='main' OR target='main')
        ) THEN 'conflict'
        ELSE 'posted' END
        WHERE source=:source AND owner=:owner AND status='pending'`,
        { ...source, ':confirm': confirm ? 1 : 0 },
      )
      const row = await db.get(
        'SELECT * FROM entries WHERE owner=:owner AND source=:source',
        source,
      )
      return { row, changed: result.rowsAffected === 1 }
    },
  }
}

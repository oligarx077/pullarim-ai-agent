import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { locales } from '../tgcloud/lib/keyboard.js'
import { helpPage } from '../tgcloud/lib/help.js'

export const Motion = createContext(true)
// При системном ограничении движения браузер берёт только первый кадр.
export function Spark({ name, size = 26 }: { name: string; size?: number }) {
  const motion = useContext(Motion)
  return (
    <picture
      className="spark"
      aria-hidden="true"
      style={{ width: size, height: size }}
    >
      {motion && (
        <source
          media="(prefers-reduced-motion: no-preference)"
          type="image/webp"
          srcSet={'/spark/' + name + '.webp'}
        />
      )}
      <img src={'/spark/' + name + '.png'} width={size} height={size} alt="" />
    </picture>
  )
}

type PanelProps = {
  lang: 'ru' | 'uz' | 'en'
  busy: boolean
  close: () => void
  choose: (code: string) => void
  language: boolean
  error: React.ReactNode
}
export function SparkPanel({
  lang,
  busy,
  close,
  choose,
  language,
  error,
}: PanelProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [detail, setDetail] = useState('')
  const page = helpPage(lang, detail)
  const back = { ru: 'Назад', uz: 'Orqaga', en: 'Back' }[lang]
  const title = language
    ? locales.find((l) => l[0] === lang)![3]
    : page.text.split('\n')[0]
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="spark-panel"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close()
      }}
    >
      <div>
        <div className="panel-mark">
          <Spark
            name={
              language
                ? 'language'
                : detail === 'help:list'
                  ? 'commands'
                  : detail
                    ? 'guide'
                    : 'help'
            }
            size={54}
          />
        </div>
        <h2>{title}</h2>
        {language ? (
          locales.map(([code, , label]) => (
            <button
              type="button"
              className="choice"
              key={code}
              disabled={busy}
              aria-pressed={lang === code}
              onClick={() => (lang === code ? close() : choose(code))}
            >
              <span aria-hidden="true">{code.toUpperCase()}</span>
              {label}
              {lang === code ? (
                <Spark name="confirm" size={23} />
              ) : (
                <small aria-hidden="true">›</small>
              )}
            </button>
          ))
        ) : detail ? (
          <p className="instructions">
            {page.text.split('\n').slice(2).join('\n')}
          </p>
        ) : (
          page.keys?.slice(0, 2).map(([k], i) => (
            <button
              type="button"
              className="choice"
              key={k.callback_data}
              onClick={() => setDetail(k.callback_data)}
            >
              <Spark name={i ? 'commands' : 'guide'} />
              {k.text.slice(2).trim()}
            </button>
          ))
        )}
        {error}
        <button
          className="panel-back"
          disabled={busy}
          type="button"
          onClick={() => (detail ? setDetail('') : close())}
        >
          <Spark name="back" size={22} />
          {back}
        </button>
      </div>
    </dialog>
  )
}

import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { Consent, Preferences } from './reading.ts'
import { Trail, load, reset, save, settingsKey } from './reading.ts'
import type { Feed } from './types.ts'
import { Landscape } from './ornament.tsx'
import './reader.css'

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})
const icons = {
  heart:
    'M20.4 5.6a5.7 5.7 0 0 0-8.4.5A5.7 5.7 0 0 0 3.6 5.6C.8 8.6 2 12 4.1 14.3L12 21.1l7.9-6.8C22 12 23.2 8.6 20.4 5.6Z',
  share:
    'M12 15V2m0 0L7.7 6.4M12 2l4.3 4.4M7 10H4.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H17',
  moon: 'M20.8 14.1A9.3 9.3 0 0 1 9.9 3.2a9 9 0 1 0 10.9 10.9Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v3m0 16v3M1 12h3m16 0h3M4 4l2.2 2.2m11.6 11.6L20 20M4 20l2.2-2.2M17.8 6.2 20 4',
  down: 'M4 9l8 8 8-8',
  up: 'M4 15l8-8 8 8',
  close: 'M5 5l14 14M19 5 5 19',
}
function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      width="23"
      height="23"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.55"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={icons[name]} />
    </svg>
  )
}

function follow(scroller: HTMLDivElement, index: number, direction: 1 | -1) {
  const page = scroller.children[index] as HTMLElement
  if (!page) return
  const height = scroller.clientHeight
  const offset = page.offsetTop - scroller.scrollTop
  const within = direction === 1 ? offset + page.offsetHeight - height > 6 : offset < -6
  const next = scroller.children[index + direction] as HTMLElement | undefined
  // Clamp to the end of an oversized page before advancing, even if
  // only a little of its last paragraph is below the viewport.
  const inside = Math.min(
    page.offsetTop + page.offsetHeight - height,
    Math.max(page.offsetTop, scroller.scrollTop + direction * height * 0.72),
  )
  const top = within
    ? inside
    : next
      ? next.offsetTop + (direction < 0 ? Math.max(0, next.offsetHeight - height) : 0)
      : page.offsetTop
  scroller.scrollTo({
    top,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  })
}

function Book({
  trail,
  settings,
  consent,
  openSettings,
}: {
  trail: Trail
  settings: Preferences
  consent: (c: Consent) => void
  openSettings: () => void
}) {
  const [, draw] = useReducer((n) => n + 1, 0)
  const scroll = useRef<HTMLDivElement>(null)
  const paused = useRef(false)
  const [index, setIndex] = useState(trail.initial)
  const [hint, setHint] = useState('')
  const [fallback, setFallback] = useState('')
  const [atEnd, setAtEnd] = useState(false)
  const [showChoice, setShowChoice] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const notice = useRef(0)
  const pages = trail.next ? [...trail.pages, trail.next] : trail.pages
  const current = pages[index]
  const liked = !!trail.history[current?.id]?.liked
  const inform = (s: string) => {
    setHint(s)
    window.clearTimeout(notice.current)
    notice.current = window.setTimeout(() => setHint(''), 2200)
  }
  useEffect(() => {
    if (fallback) dialog.current?.showModal()
  }, [fallback])
  useLayoutEffect(() => {
    const el = scroll.current!
    const move = () => {
      if (trail.current) trail.current.attention.lastMovement = performance.now()
    }
    let lastCheck = 0
    const sample = () => {
      const c = trail.current
      if (!c) return
      const now = performance.now()
      const viewport = el.getBoundingClientRect()
      const box = el.children[c.position]?.querySelector('.prose')?.getBoundingClientRect()
      if (!box || !box.height) return
      const visible = !document.hidden && !paused.current && !document.querySelector('dialog[open]')
      c.attention.sample(
        now,
        visible,
        Math.max(0, (viewport.top - box.top) / box.height),
        Math.min(1, (viewport.bottom - box.top) / box.height),
      )
      if (
        visible &&
        now - lastCheck >= 2500 &&
        c.attention.activeMs > 0 &&
        now - c.attention.lastMovement < 61_000
      ) {
        const before = trail.next?.id
        trail.checkpoint()
        lastCheck = now
        if (trail.next?.id !== before) draw()
      }
    }
    const locate = () => {
      move()
      const y = el.scrollTop + el.clientHeight / 2
      const pos = Array.from(el.children).findIndex(
        (page) => (page as HTMLElement).offsetTop + page.clientHeight > y,
      )
      if (pos < 0) return
      const end = pos === trail.pages.length && !trail.next
      if (end) {
        if (trail.current) {
          trail.finish(true)
          setAtEnd(true)
          setShowChoice(true)
        }
      } else if (pos !== trail.current?.position && !document.hidden) {
        trail.enter(pos)
        setIndex(pos)
        setAtEnd(false)
        setShowChoice(pos > 0)
        lastCheck = performance.now()
        draw()
      }
      sample()
    }
    const visibility = () => {
      if (document.hidden) {
        sample()
        trail.checkpoint()
      } else locate()
    }
    const saveNow = () => trail.checkpoint()
    const arrows = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return
      const dir =
        e.key === 'ArrowDown' || e.key === 'PageDown'
          ? 1
          : e.key === 'ArrowUp' || e.key === 'PageUp'
            ? -1
            : 0
      if (dir) {
        e.preventDefault()
        follow(el, trail.current?.position ?? trail.pages.length, dir)
      }
    }
    el.scrollTop = (el.children[trail.initial] as HTMLElement)?.offsetTop ?? 0
    locate()
    const timer = setInterval(sample, 300)
    el.addEventListener('scroll', locate, { passive: true })
    el.addEventListener('pointerdown', move)
    window.addEventListener('pagehide', saveNow)
    document.addEventListener('visibilitychange', visibility)
    document.addEventListener('keydown', arrows)
    return () => {
      clearInterval(timer)
      clearTimeout(notice.current)
      el.removeEventListener('scroll', locate)
      el.removeEventListener('pointerdown', move)
      window.removeEventListener('pagehide', saveNow)
      document.removeEventListener('visibilitychange', visibility)
      document.removeEventListener('keydown', arrows)
    }
  }, [trail])
  function like() {
    trail.act('like')
    draw()
  }
  async function share() {
    if (!current || !trail.current) return
    const url = new URL('/f/' + current.id, location.origin).href
    paused.current = true
    try {
      if (navigator.share) await navigator.share({ url, title: 'Fragments' })
      else {
        await navigator.clipboard.writeText(url)
        inform('Link copied')
      }
      if (trail.current?.pick.id === current.id) {
        trail.act('share')
        draw()
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setFallback(url)
    } finally {
      paused.current = false
    }
  }
  function restart() {
    trail.restart()
    trail.enter(0)
    scroll.current!.scrollTop = 0
    setIndex(0)
    setAtEnd(false)
    setShowChoice(false)
    draw()
  }
  const choice = showChoice && settings.consent === 'unknown'
  return (
    <>
      <div ref={scroll} className="pages" role="region" aria-label="Reading feed" tabIndex={0}>
        {pages.map((p, i) => {
          const f = trail.items.get(p.id)!
          return (
            <article
              className="leaf"
              key={p.id}
              aria-label={dateFormat.format(f.publishedAt)}
              aria-current={!atEnd && i === index ? 'true' : undefined}
            >
              <div className="piece">
                <Landscape />
                <time dateTime={new Date(f.publishedAt).toISOString()}>
                  {dateFormat.format(f.publishedAt)}
                </time>
                <div className="prose" dir="auto">
                  {f.text.split(/\r?\n[ \t]*\r?\n/).map((line, k) => (
                    <p key={k}>{line}</p>
                  ))}
                </div>
                <div className="actions">
                  <button
                    aria-label="Like"
                    aria-pressed={i === index ? liked : !!trail.history[p.id]?.liked}
                    tabIndex={i === index ? 0 : -1}
                    disabled={atEnd || i !== index}
                    onClick={like}
                  >
                    <Icon name="heart" />
                  </button>
                  <span aria-hidden="true" />
                  <button
                    aria-label="Share"
                    tabIndex={i === index ? 0 : -1}
                    disabled={atEnd || i !== index}
                    onClick={share}
                  >
                    <Icon name="share" />
                  </button>
                </div>
              </div>
            </article>
          )
        })}
        {!trail.next && (
          <section className="leaf ending">
            <Landscape />
            <h1>That’s all for now.</h1>
            <button className="text-link" onClick={restart}>
              Read again
            </button>
          </section>
        )}
      </div>
      <footer>
        {choice ? (
          <div className="choice">
            <button onClick={openSettings}>Share reading activity?</button>
            <button onClick={() => consent('yes')}>Allow</button>
            <button onClick={() => consent('no')}>No thanks</button>
          </div>
        ) : (
          <button
            className="turn"
            aria-label={atEnd ? 'Previous fragment' : 'Scroll down'}
            onClick={() => follow(scroll.current!, atEnd ? pages.length : index, atEnd ? -1 : 1)}
          >
            <Icon name={atEnd ? 'up' : 'down'} />
          </button>
        )}
        <span className="status" role="status">
          {hint}
        </span>
      </footer>
      <dialog ref={dialog} onClose={() => setFallback('')} aria-label="Share a fragment">
        <div className="dialog-title">
          Share this fragment
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <input aria-label="Link to copy" readOnly value={fallback} onFocus={(e) => e.target.select()} />
      </dialog>
    </>
  )
}

export default function Reader() {
  const [prefs, setPrefs] = useState<Preferences>(() =>
    load(settingsKey, {
      size: 1,
      dark: matchMedia('(prefers-color-scheme: dark)').matches,
      consent: 'unknown',
    }),
  )
  const [book, setBook] = useState<Trail>()
  const [error, setError] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const settings = useRef<HTMLDialogElement>(null)
  function change(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    save(settingsKey, next)
    book?.consentTo(next.consent)
  }
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', prefs.dark ? '#1e201f' : '#faf8f2')
    book?.consentTo(prefs.consent)
  }, [prefs, book])
  useEffect(() => {
    fetch('/api/feed')
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((feed: Feed) => setBook(new Trail(feed, prefs.consent)))
      .catch(() => setError(true))
  }, [])
  const show = () => {
    setConfirm(false)
    settings.current?.showModal()
  }
  return (
    <main className={'reader size-' + prefs.size + (prefs.dark ? ' night' : '')}>
      <header>
        <div className="brand">
          <img src="/mark.svg" alt="" width="30" height="30" />
          fragments
        </div>
        <div className="tools">
          <button aria-label="Reading preferences" aria-haspopup="dialog" onClick={show}>
            Aa
          </button>
          <button
            aria-label={prefs.dark ? 'Light mode' : 'Dark mode'}
            onClick={() => change({ dark: !prefs.dark })}
          >
            <Icon name={prefs.dark ? 'sun' : 'moon'} />
          </button>
        </div>
      </header>
      {error || !book || book.missing || !book.pages.length ? (
        <section className="landing">
          <Landscape />
          <h1>
            {error
              ? 'Couldn’t load the writing.'
              : !book
                ? 'Opening…'
                : book.missing
                  ? 'This fragment isn’t available.'
                  : 'The first page is still blank.'}
          </h1>
          {error ? (
            <button className="text-link" onClick={() => location.reload()}>
              Try again
            </button>
          ) : book?.missing ? (
            <a className="text-link" href="/">
              Open the reader
            </a>
          ) : null}
        </section>
      ) : (
        <Book
          trail={book}
          settings={prefs}
          consent={(consent) => change({ consent })}
          openSettings={show}
        />
      )}
      <dialog
        className="preferences"
        aria-label="Reading preferences"
        ref={settings}
        onClick={(e) => {
          if (e.target === settings.current) settings.current.close()
        }}
      >
        <div>
          <div className="dialog-title">
            Reading preferences
            <button aria-label="Close" onClick={() => settings.current?.close()}>
              <Icon name="close" />
            </button>
          </div>
          <div className="option">
            <span>Text size</span>
            <div>
              {['Small', 'Medium', 'Large'].map((name, size) => (
                <button
                  key={name}
                  aria-pressed={prefs.size === size}
                  aria-label={name}
                  onClick={() => change({ size })}
                >
                  A
                </button>
              ))}
            </div>
          </div>
          <div className="option">
            <label htmlFor="analytics">Share reading activity</label>
            <input
              id="analytics"
              type="checkbox"
              checked={prefs.consent === 'yes'}
              onChange={(e) => change({ consent: e.target.checked ? 'yes' : 'no' })}
            />
          </div>
          <p>
            Likes and reading history personalize this browser. If you opt in, the author can measure
            views, reading time, likes, shares and which fragments led to recommendations. A random
            browser ID links activity for up to 90 days. No counts are public.
          </p>
          <p>
            Turn this off to stop future reports. Resetting clears your local likes and history and
            starts a new browser ID.
          </p>
          {confirm ? (
            <div className="option">
              <button className="text-link" onClick={reset}>
                Clear likes and history
              </button>
              <button onClick={() => setConfirm(false)}>Cancel</button>
            </div>
          ) : (
            <button className="text-link" onClick={() => setConfirm(true)}>
              Reset reading history…
            </button>
          )}
        </div>
      </dialog>
    </main>
  )
}

import { memo, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { Preferences } from './reading.ts'
import { Trail, readPreferences, reset, save, settingsKey } from './reading.ts'
import { atEdge, edgeTolerance, swipeTurn, WheelTurn } from './gesture.ts'
import type { Feed } from './types.ts'
import './reader.css'

// The reader restores the feed and article offsets after the async feed loads.
if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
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

// Articles keep their own native scroll position. Only an intentional turn
// scrolls the outer feed. Keys and the tap target can also page through text.
function follow(scroller: HTMLDivElement, index: number, direction: 1 | -1) {
  const page = scroller.children[index] as HTMLElement
  if (!page) return
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  if (!atEdge(page, direction)) {
    const bottom = page.scrollHeight - page.clientHeight
    const step = direction * page.clientHeight * 0.72
    page.scrollTo({ top: Math.max(0, Math.min(bottom, page.scrollTop + step)), behavior })
    return
  }
  const next = scroller.children[index + direction] as HTMLElement | undefined
  if (next) scroller.scrollTo({ top: next.offsetTop, behavior })
}

function listenForTurns(el: HTMLDivElement, position: () => number) {
  const current = () => el.children[position()] as HTMLElement
  const settled = (page: HTMLElement) => Math.abs(el.scrollTop - page.offsetTop) <= edgeTolerance
  const burst = new WheelTurn()
  const wheel = (e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return
    const page = current()
    // Normalize line and page units before applying the pixel threshold.
    const scale = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? page.clientHeight : 1
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
    const direction = e.deltaY > 0 ? 1 : -1
    const action = burst.step(e.timeStamp, e.deltaY * scale, atEdge(page, direction), settled(page))
    if (action === 'native') return
    e.preventDefault()
    if (action === 'turn') follow(el, position(), direction)
  }

  const start = (page: HTMLElement, point: Touch) => ({
    page,
    x: point.clientX,
    y: point.clientY,
    scrollTop: page.scrollTop,
    scrollHeight: page.scrollHeight,
    clientHeight: page.clientHeight,
  })
  let touch: ReturnType<typeof start> | undefined
  const touchStart = (e: TouchEvent) => {
    const page = current()
    touch = e.touches.length === 1 && settled(page) ? start(page, e.touches[0]) : undefined
  }
  const cancel = () => {
    touch = undefined
  }
  const touchEnd = (e: TouchEvent) => {
    const from = touch
    cancel()
    if (!from || e.touches.length || from.page !== current() || !settled(from.page)) return
    const point = e.changedTouches[0]
    const direction = swipeTurn(from, from.page, from.x - point.clientX, from.y - point.clientY)
    if (direction) follow(el, position(), direction)
  }
  el.addEventListener('wheel', wheel, { passive: false })
  el.addEventListener('touchstart', touchStart, { passive: true })
  el.addEventListener('touchend', touchEnd, { passive: true })
  el.addEventListener('touchcancel', cancel, { passive: true })
  return () => {
    el.removeEventListener('wheel', wheel)
    el.removeEventListener('touchstart', touchStart)
    el.removeEventListener('touchend', touchEnd)
    el.removeEventListener('touchcancel', cancel)
  }
}

// Keep the original separators as text nodes. Only authored returns create
// paragraphs, so wrapping at a different width never introduces a new gap.
const Prose = memo(function Prose({ text }: { text: string }) {
  return (
    <div className="prose" dir="auto">
      {text.split(/(\r\n|[\r\n])/).map((line, i) => {
        if (i % 2) return line
        if (!line.trim())
          return (
            <span key={i} aria-hidden="true">
              {line}
            </span>
          )
        return <p key={i}>{line}</p>
      })}
    </div>
  )
})

function Book({ trail }: { trail: Trail }) {
  const [, draw] = useReducer((n) => n + 1, 0)
  const scroll = useRef<HTMLDivElement>(null)
  const paused = useRef(false)
  const [index, setIndex] = useState(trail.initial)
  const [hint, setHint] = useState('')
  const [fallback, setFallback] = useState('')
  const [atEnd, setAtEnd] = useState(false)
  const [position, setPosition] = useState<'fits' | 'more' | 'bottom'>('fits')
  const dialog = useRef<HTMLDialogElement>(null)
  const notice = useRef(0)
  const pages = trail.next ? [...trail.pages, trail.next] : trail.pages
  const current = pages[index]
  const active = !atEnd && current ? trail.items.get(current.id) : undefined
  const liked = !!trail.history[current?.id]?.liked
  const cue =
    position === 'more'
      ? 'Keep reading'
      : position === 'bottom'
        ? index + 1 < pages.length
          ? 'Next fragment'
          : 'Finish'
        : ''
  const inform = (s: string) => {
    setHint(s)
    window.clearTimeout(notice.current)
    notice.current = window.setTimeout(() => setHint(''), 2200)
  }
  useEffect(() => {
    if (fallback) dialog.current?.showModal()
  }, [fallback])
  useLayoutEffect(() => {
    const page = scroll.current!.children[index]
    const prose = page?.querySelector('.prose')
    if (!active || !prose) {
      setPosition('fits')
      return
    }
    const measure = () => {
      const max = page.scrollHeight - page.clientHeight
      setPosition(
        max <= edgeTolerance ? 'fits' : max - page.scrollTop > edgeTolerance ? 'more' : 'bottom',
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(page)
    observer.observe(prose)
    page.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer.disconnect()
      page.removeEventListener('scroll', measure)
    }
  }, [index, active])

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
      const page = el.children[c.position]
      const box = page?.querySelector('.prose')?.getBoundingClientRect()
      if (!box || !box.height) return
      // During a page turn, only count the visible part of this article.
      const frame = page.getBoundingClientRect()
      const visible = !document.hidden && !paused.current && !document.querySelector('dialog[open]')
      c.attention.sample(
        now,
        visible,
        Math.max(0, (Math.max(viewport.top, frame.top) - box.top) / box.height),
        Math.min(1, (Math.min(viewport.bottom, frame.bottom) - box.top) / box.height),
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
        }
      } else if (pos !== trail.current?.position && !document.hidden) {
        trail.enter(pos)
        setIndex(pos)
        setAtEnd(false)
        lastCheck = performance.now()
        draw()
      }
      sample()
    }
    // Element scroll events do not bubble. Inner scrolling must count as
    // reading activity without re-entering the fragment or reordering it.
    const scrollText = (event: Event) => {
      if (!trail.current || event.target !== el.children[trail.current.position]) return
      const page = el.children[trail.current.position]
      const range = page.scrollHeight - page.clientHeight
      const { id, revision } = trail.current.fragment
      if (range > 0)
        trail.offsets[id] = { revision, fraction: Math.min(1, Math.max(0, page.scrollTop / range)) }
      move()
      sample()
    }
    const visibility = () => {
      if (document.hidden) {
        sample()
        saveNow()
      } else locate()
    }
    const saveNow = () => {
      trail.remember()
      trail.checkpoint()
    }
    const arrows = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return
      const space = e.key === ' ' && !(e.target as HTMLElement)?.closest('button, input, a')
      const dir =
        e.key === 'ArrowDown' || e.key === 'PageDown' || (space && !e.shiftKey)
          ? 1
          : e.key === 'ArrowUp' || e.key === 'PageUp' || (space && e.shiftKey)
            ? -1
            : 0
      if (dir) {
        e.preventDefault()
        follow(el, trail.current?.position ?? trail.pages.length, dir)
      }
    }
    for (const [i, pick] of trail.pages.entries()) {
      const offset = trail.offsets[pick.id]
      if (!offset) continue
      const page = el.children[i]
      page.scrollTop = offset.fraction * (page.scrollHeight - page.clientHeight)
    }
    el.scrollTop = (el.children[trail.initial] as HTMLElement)?.offsetTop ?? 0
    locate()
    const stopTurns = listenForTurns(el, () => trail.current?.position ?? trail.pages.length)
    const timer = setInterval(sample, 300)
    el.addEventListener('scroll', locate, { passive: true })
    el.addEventListener('scroll', scrollText, { capture: true, passive: true })
    el.addEventListener('pointerdown', move)
    window.addEventListener('pagehide', saveNow)
    document.addEventListener('visibilitychange', visibility)
    document.addEventListener('keydown', arrows)
    return () => {
      stopTurns()
      clearInterval(timer)
      clearTimeout(notice.current)
      el.removeEventListener('scroll', locate)
      el.removeEventListener('scroll', scrollText, true)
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
    for (const page of Array.from(scroll.current!.children)) page.scrollTop = 0
    scroll.current!.scrollTop = 0
    setIndex(0)
    setAtEnd(false)
    draw()
  }
  return (
    <>
      {active && (
        <time dateTime={new Date(active.publishedAt).toISOString()}>
          {dateFormat.format(active.publishedAt)}
        </time>
      )}
      <div
        ref={scroll}
        className="pages"
        role="region"
        aria-label="Reading feed"
        data-more={position === 'more' || undefined}
      >
        {pages.map((p, i) => {
          const f = trail.items.get(p.id)!
          return (
            <article
              className="leaf"
              tabIndex={!atEnd && i === index ? 0 : -1}
              key={p.id}
              aria-label={dateFormat.format(f.publishedAt)}
              aria-current={!atEnd && i === index ? 'true' : undefined}
            >
              <div className="sheet">
                <Prose text={f.text} />
              </div>
            </article>
          )
        })}
        {!trail.next && (
          <section className="leaf ending">
            <h1>That’s all for now.</h1>
            <button className="text-link" onClick={restart}>
              Read again
            </button>
          </section>
        )}
      </div>
      <footer>
        <button
          className="turn"
          aria-label={atEnd ? 'Previous fragment' : cue || 'Scroll down'}
          onClick={() => follow(scroll.current!, atEnd ? pages.length : index, atEnd ? -1 : 1)}
        >
          {cue && !atEnd && <span>{cue}</span>}
          <Icon name={atEnd ? 'up' : 'down'} />
        </button>
        {active && (
          <div className="actions">
            <button aria-label="Like" aria-pressed={liked} onClick={like}>
              <Icon name="heart" />
            </button>
            <button aria-label="Share" onClick={share}>
              <Icon name="share" />
            </button>
          </div>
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
  const [prefs, setPrefs] = useState<Preferences>(readPreferences)
  const [book, setBook] = useState<Trail>()
  const [error, setError] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const settings = useRef<HTMLDialogElement>(null)
  function change(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    save(settingsKey, next)
  }
  useEffect(() => {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', prefs.dark ? '#1e201f' : '#faf8f2')
  }, [prefs.dark])
  useEffect(() => {
    fetch('/api/feed')
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((feed: Feed) => setBook(new Trail(feed)))
      .catch(() => setError(true))
  }, [])
  const show = () => {
    setConfirm(false)
    settings.current?.showModal()
  }
  return (
    <main className={'reader size-' + prefs.size + (prefs.dark ? ' night' : '')}>
      <button
        className="type-settings"
        aria-label="Reading preferences"
        aria-haspopup="dialog"
        onClick={show}
      >
        Aa
      </button>
      {error || !book || book.missing || !book.pages.length ? (
        <section className="landing">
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
        <Book trail={book} />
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
            <span>Appearance</span>
            <div>
              <button
                aria-label="Light mode"
                aria-pressed={!prefs.dark}
                onClick={() => change({ dark: false })}
              >
                <Icon name="sun" />
              </button>
              <button
                aria-label="Dark mode"
                aria-pressed={prefs.dark}
                onClick={() => change({ dark: true })}
              >
                <Icon name="moon" />
              </button>
            </div>
          </div>
          <p>
            Likes and reading history personalize this browser. The author sees private reports on views,
            reading time, likes and shares. A random browser ID connects activity for up to 90 days.
          </p>
          {confirm ? (
            <div className="option">
              <button
                className="text-link"
                onClick={() => {
                  book?.finish(false)
                  reset()
                }}
              >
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

// From liquid-glass by Bilal Abdullah Gürşen, MIT (LICENSE in this folder), at commit 38ed8b9.
// Turned from TypeScript and React into a plain module for TesFlix; its drawing, springs and numbers are as they were.
// TesFlix's changes are marked "TesFlix:".
// GlassTabBar — a floating tab bar: a capsule of glass with the main sections of an
// app on it, an icon over a word each.
//
//   const [tab, setTab] = useState('home')
//   <GlassTabBar
//     aria-label="Sections"
//     value={tab}
//     onValueChange={setTab}
//     items={[
//       { value: 'home', label: 'Home', icon: <HomeIcon /> },
//       { value: 'search', label: 'Search', icon: <SearchIcon /> },
//     ]}
//   >
//     <GlassTabBarPanel value="home">…</GlassTabBarPanel>
//     <GlassTabBarPanel value="search">…</GlassTabBarPanel>
//   </GlassTabBar>
//
// Press a tab and the selection comes to it and lifts into a lens; drag, and the lens follows,
// longer and thinner the faster it goes. The bar swells under the press, and dragged past either
// end it stretches after the pointer and springs back when let go. The motion is moerat's Liquid
// Glass's, in `glass-tab-bar-motion.ts`, and so is the way the lens bends (`tabLens` in the engine's
// shader); the bar's glass, its light, rim and shadow, is this kit's.
//
// Two glasses: the bar is a GlassLayer, a surface that holds still but for that stretch, and the
// lens a view of its own over it. It bends two pictures, each its own way: the page with the bar as
// it was drawn on that very frame, and the tabs in the selected colour. Both are moved on the engine's frame.
//
// The lens has two glasses, `lens`: `frosted`, lit from above to go with a frosted bar, with a fine
// line and a soft shadow round it, and `liquid`, the kit's own clear glass with its bright rim.
// A bar of `hybrid` or `frosted` lifts the first, a `liquid` one the second, unless you say.
//
// Behaviour comes from UI SDK's Tabs: one tab stop, the arrow keys, Home and End, and each tab
// tied to its panel. Needs @ui-sdk/core and @ui-sdk/react. Without WebGL2 or with reduced motion
// the pill simply moves to the chosen tab. Colours: `--tab-bar-accent` is the chosen tab's.
// COPY VERBATIM. MIT.
import { drawAround, drawDom } from './dom-snapshot.js'
import { getGlassEngine, rgbCss, surfaceColorOf } from './engine.js'
import { stretchGlass } from './glass-layer.js'
import { paintOptions } from './glass-lens.js'
import { faceOf } from './glass-surface.js'
import { TAB_BAR, createTabBarMotion } from './glass-tab-bar-motion.js'
/** The kit's own glass, as Button Group wears it. A press lights the bar as it lights a button, only less (FLASH, of the engine's GLOW); the soft white light under it (LIGHT) is the lens's: lit from the bar, half the row would go white. */
export const OPTICS = { pointerLight: false }
/** This much of a button's light under a press: the bar is long, and at the whole of it the row turns grey on a dark page. */
export const FLASH = 0.25
/** The lens is shaded as Tabs' lens is when it is open (GlassLens): this share of the shader's first lens. */
const SHADE = (80 * 1.35) / 120
/** The pill reaches this far past its tab at each side, and the row this far in from the bar's ends (px). */
const PILL_OVER = 4
const ROW_IN = 8
/** The bar's canvas keeps room for this much stretch. */
const STRETCH = 0.18
/** The page is pictured this far round the lens's canvas (px): what a pulled bar comes over. */
const ROOM = 40
/** The lens's canvas past the bar: at its sides, above it, and below it for its shadow (px). */
const PAD = { x: 32, top: 20, bottom: 44 }
/** From here on the lens covers what is under it, and the tabs read as unchosen around it. */
const COVERS = 0.25
/** Runs the lens and the bar's stretch on the host (the tab list). `select(i)`: the choice changed. */
export function mountTabBar(host, pillEl, canvasEl, { live = false, lens: lensGlass = 'frosted', over = PILL_OVER } = {}) {
  const pillRef = { current: pillEl }
  const canvasRef = { current: canvasEl }
  const liveRef = { current: live }
  const selectRef = { current: null }
  const run = () => {
    const pill = pillRef.current
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    const engine = getGlassEngine()
    if (!host || !pill || !canvas || !ctx || !engine) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    // TesFlix: the dock's tabs are links and a button, and the current one is .on.
    const tabs = () => [...host.querySelectorAll(':scope > a, :scope > button')].filter((el) => el.offsetWidth)
    const chosen = () => tabs().findIndex((el) => el.classList.contains('on'))
    const measure = () => ({
      w: host.offsetWidth,
      h: host.offsetHeight,
      slots: tabs().map((el) => ({ x: el.offsetLeft + el.offsetWidth / 2, w: el.offsetWidth + 2 * over, off: el.matches(':disabled, [aria-disabled="true"]') })),
    })
    let size = measure()
    const motion = createTabBarMotion(size, Math.max(0, chosen()))
    let now = null
    let stopDriving = null
    let lost = false
    // What the lens shows: the page behind the bar and the tabs, each pictured once a press.
    const page = { canvas: document.createElement('canvas'), stale: true }
    const labels = { canvas: document.createElement('canvas'), stale: true }
    let surface = [1, 1, 1]
    let pillColor = ''
    const dprNow = () => Math.min(window.devicePixelRatio || 1, 2)
    const fit = (c, w, h) => {
      const dpr = dprNow()
      c.width = Math.max(1, Math.round(w * dpr))
      c.height = Math.max(1, Math.round(h * dpr))
      const x = c.getContext('2d')
      x.setTransform(dpr, 0, 0, dpr, 0, 0)
      return x
    }
    /** Where the bar rests in the window, its pull left out. */
    const restAt = () => {
      const r = host.getBoundingClientRect()
      return { left: r.left + r.width / 2 - (now?.bar.x ?? 0) - size.w / 2, top: r.top + r.height / 2 - (now?.bar.y ?? 0) - size.h / 2 }
    }
    const takePage = () => {
      page.stale = false
      const s = engine.resolveColor(surfaceColorOf(host.parentElement))
      surface = [s[0], s[1], s[2]]
      const x = PAD.x + ROOM
      const y = PAD.bottom + ROOM
      const at = restAt()
      const pc = fit(page.canvas, size.w + 2 * x, size.h + 2 * y)
      pc.fillStyle = rgbCss(surface)
      pc.fillRect(0, 0, size.w + 2 * x, size.h + 2 * y)
      drawDom(pc, document.body, {
        origin: { left: at.left - x, top: at.top - y },
        region: { left: at.left - x, top: at.top - y, right: at.left + size.w + x, bottom: at.top + size.h + y },
        skip: (el) => el === host || el.hasAttribute('data-glass-skip'),
        onStale: () => {
          page.stale = true
          again()
        },
      })
    }
    // TesFlix: the dock keeps the browser's own blur, so that a page scrolling under it costs nothing. The lens is given a
    // picture of that blur, made once a press.
    const barPic = document.createElement('canvas')
    const takeBar = () => {
      const { w, h } = size
      const c = fit(barPic, w, h)
      c.beginPath()
      c.roundRect(0, 0, w, h, parseFloat(getComputedStyle(host).borderTopLeftRadius) || h / 2)
      c.clip()
      c.filter = 'blur(20px) saturate(1.8)'
      c.drawImage(page.canvas, -PAD.x - ROOM, -PAD.bottom - ROOM, w + 2 * (PAD.x + ROOM), h + 2 * (PAD.bottom + ROOM))
      c.filter = 'none'
      c.fillStyle = getComputedStyle(host).backgroundColor
      c.fillRect(0, 0, w, h)
    }
    const takeLabels = () => {
      labels.stale = false
      const st = getComputedStyle(pill)
      const accent = st.color
      pillColor = st.backgroundColor
      const lc = fit(labels.canvas, size.w, size.h)
      const none = document.createElement('canvas').getContext('2d')
      // The tabs are read as they are laid out, not as the bar is stretched on this frame.
      const { translate, scale } = host.style
      host.style.translate = host.style.scale = ''
      paintOptions(
        lc,
        none,
        host,
        accent,
        () => accent,
        () => {
          labels.stale = true
          again()
        },
      )
      host.style.translate = translate
      host.style.scale = scale
    }
    const again = () => {
      view.repaint = true
      engine.wake()
    }
    const clearPill = () => {
      for (const name of ['left', 'right', 'top', 'bottom', 'width', 'height', 'opacity']) pill.style.removeProperty(name)
    }
    const stop = () => {
      stopDriving?.()
      stopDriving = null
      now = null
      clearPill()
      host.style.translate = host.style.scale = ''
      delete host.dataset.glassMoving
      canvas.style.opacity = '0'
      stretchGlass(host, 1, 1, STRETCH)
      view.dirty = true
      engine.wake()
    }
    /** One frame of the motion, before any glass is measured or drawn. */
    const step = (dt) => {
      const f = motion.step(dt)
      if (!f.moving) {
        stop()
        return false
      }
      now = f
      const { bar, lens, up } = f
      host.style.translate = `${bar.x.toFixed(3)}px ${bar.y.toFixed(3)}px`
      host.style.scale = `${bar.sx.toFixed(5)} ${bar.sy.toFixed(5)}`
      stretchGlass(host, bar.sx, bar.sy, STRETCH)
      const h = pillHeight(f)
      pill.style.left = `${(lens.x - lens.w / 2).toFixed(2)}px`
      pill.style.right = 'auto'
      pill.style.top = `${((size.h - h) / 2).toFixed(2)}px`
      pill.style.bottom = 'auto'
      pill.style.width = `${lens.w.toFixed(2)}px`
      pill.style.height = `${h.toFixed(2)}px`
      pill.style.opacity = (1 - up).toFixed(3)
      canvas.style.opacity = Math.min(1, up / COVERS).toFixed(3)
      if (up >= COVERS) host.dataset.glassMoving = ''
      else delete host.dataset.glassMoving
      return true
    }
    const pillHeight = (f) => (size.h - 2 * PILL_OVER + f.lens.grow) * f.lens.sy
    const run = () => {
      stopDriving ??= engine.drive(step)
      engine.wake()
    }
    const view = {
      canvas,
      ctx,
      dirty: false,
      visible: false,
      step: (_, still) => {
        if (still && now) {
          motion.release(false)
          motion.rest(Math.max(0, chosen()))
          stop()
        }
        return !!now
      },
      lens: () => {
        const f = now
        if (!f || f.up < 0.002) return null
        const { bar, lens, up } = f
        const h = pillHeight(f)
        // Shaded as GlassLens is when open: designed for a lens 120 units tall over an option of 80.
        const unit = (size.h - 2 * PILL_OVER) / 80
        const width = size.w + 2 * PAD.x
        const height = size.h + PAD.top + PAD.bottom
        const at = restAt()
        return {
          left: -PAD.x,
          top: -PAD.top,
          width,
          height,
          unit,
          cx: PAD.x + lens.x,
          cy: PAD.top + size.h / 2,
          hx: lens.w / 2,
          hy: h / 2,
          radius: 999,
          bodyX: 0,
          face: lensGlass === 'frosted' ? faceOf(lensGlass, lens.w, h, host.dataset.glassTone === 'dark') : undefined,
          bevel: 62 * SHADE,
          shadow: 0.12,
          shadowSoftness: 34 * SHADE,
          shadowOffset: 22 * SHADE,
          cursorLight: true,
          pointerLight: true,
          strength: Math.max(up, 1e-4),
          color: surface,
          surface,
          edgeClear: 0,
          refraction: {
            paint: (back, front) => {
              if (page.stale || liveRef.current) {
                takePage()
                takeBar()
              }
              if (labels.stale) takeLabels()
              back.translate(PAD.x, PAD.top)
              const { w, h: tall } = size
              // The page and the bar's glass are not stretched with the host: undone here, as on the bar's own canvas.
              back.save()
              back.translate(w / 2, tall / 2)
              back.scale(1 / bar.sx, 1 / bar.sy)
              back.translate(-w / 2, -tall / 2)
              back.drawImage(page.canvas, -bar.x - PAD.x - ROOM, -bar.y - PAD.bottom - ROOM, w + 2 * (PAD.x + ROOM), tall + 2 * (PAD.bottom + ROOM))
              back.restore()
              const own = host.querySelector(':scope > canvas')
              if (own && own !== canvas && own.width > 1) back.drawImage(own, parseFloat(own.style.left), parseFloat(own.style.top), parseFloat(own.style.width), parseFloat(own.style.height))
              else back.drawImage(barPic, 0, 0, w, tall)
              if (up < 1) {
                back.globalAlpha = 1 - up
                back.fillStyle = pillColor
                back.beginPath()
                back.roundRect(lens.x - lens.w / 2, (tall - h) / 2, lens.w, h, Math.min(lens.w, h) / 2)
                back.fill()
                back.globalAlpha = 1
              }
              // The labels are bent by themselves: the lens magnifies them, and not the bar.
              front.translate(PAD.x, PAD.top)
              front.drawImage(labels.canvas, 0, 0, w, tall)
            },
            refract: 0,
            magnify: 0,
            dispersion: 0,
            tab: { lift: Math.max(up, 1e-4), size: f.size, zoom: 1 + TAB_BAR.magnify * f.size, dark: host.dataset.glassTone === 'dark' },
            blurCenter: 0,
            blurEdge: 0,
            frost: 0,
          },
          // What the lens's rim mirrors: the page around the bar.
          reflection: {
            height: size.h,
            paint: (around, reach) => {
              drawAround(around, document.body, { left: at.left - PAD.x, top: at.top - PAD.top, width, height }, reach, {
                skip: (el) => el === canvas || el.hasAttribute('data-glass-skip'),
                onStale: again,
              })
            },
          },
          screenX: at.left + bar.x + size.w / 2 + (lens.x - size.w / 2) * bar.sx,
          screenY: at.top + bar.y + size.h / 2,
        }
      },
      lost: () => {
        lost = true
        motion.release(false)
        stop()
      },
    }
    selectRef.current = (i) => {
      if (i < 0 || motion.held || i === motion.selected) return
      if (lost || reduced.matches || !view.visible) {
        motion.rest(i)
        if (now) stop()
        return
      }
      if (!now) {
        // Still until now: the bar may have changed size since it last moved.
        size = measure()
        motion.layout(size)
        motion.rest(motion.selected)
      }
      labels.stale = true
      motion.select(i)
      run()
    }
    // Press, drag, release. The pointer is not captured: the bar listens on the window for the one that holds it.
    let finger = -1
    let back = 0
    let from = null
    let rest = { left: 0, top: 0 }
    /** When a press of ours last chose: the click the browser makes of it is not a second choice. */
    let letGoAt = -Infinity
    const local = (e) => ({ x: e.clientX - rest.left, y: e.clientY - rest.top })
    const onMove = (e) => {
      if (e.pointerId !== finger) return
      motion.move(local(e))
      run()
    }
    const letGo = () => {
      finger = -1
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', onUp)
    }
    const onUp = (e) => {
      if (e.pointerId !== finger) return
      letGo()
      const chose = e.type === 'pointerup'
      const i = motion.release(chose)
      run()
      if (!chose) return
      letGoAt = performance.now()
      const tab = tabs()[i]
      if (from !== null && !tabs().some((el) => el.textContent === from)) return // TesFlix: held, the tab was unpinned: that was the press
      if (!tab) return
      // TesFlix: the current tab is pressed too (it opens its shelf). A tab that opens a shelf changes nothing by itself, so the
      // selection goes back at once; a page is given a moment to come.
      tab.click()
      clearTimeout(back)
      back = setTimeout(() => selectRef.current?.(chosen()), tab.matches('[data-kind], button') ? 0 : 1500)
    }
    const onDown = (e) => {
      // The tab is focused as the finger lifts, before the browser knows it was a finger: the ring is for the keyboard.
      host.dataset.glassPointed = ''
      if (e.button !== 0 || finger !== -1 || lost || reduced.matches || !view.visible) return
      if (!now) {
        size = measure()
        motion.layout(size)
        motion.rest(Math.max(0, chosen()))
      }
      rest = restAt()
      page.stale = labels.stale = true
      if (!motion.press(local(e))) return
      finger = e.pointerId
      from = e.target.closest?.('a, button')?.textContent ?? null
      addEventListener('pointermove', onMove)
      addEventListener('pointerup', onUp)
      addEventListener('pointercancel', onUp)
      run()
    }
    const onClick = (e) => {
      if (!e.isTrusted || e.detail === 0 || performance.now() - letGoAt > 500) return
      e.preventDefault()
      e.stopPropagation()
    }
    const onKeyDown = () => {
      delete host.dataset.glassPointed
    }
    const onDragStart = (e) => {
      if (finger !== -1) e.preventDefault()
    }
    const onScroll = () => {
      if (!now) return
      page.stale = true
      again()
    }
    host.addEventListener('pointerdown', onDown)
    // On the window: Tab is pressed before the bar has the focus.
    addEventListener('keydown', onKeyDown, { capture: true })
    host.addEventListener('click', onClick, { capture: true })
    host.addEventListener('dragstart', onDragStart)
    addEventListener('scroll', onScroll, { passive: true, capture: true })
    const io = new IntersectionObserver(([entry]) => {
      view.visible = entry.isIntersecting
    })
    io.observe(host)
    const ro = new ResizeObserver(() => {
      if (host.offsetWidth === size.w && host.offsetHeight === size.h) return
      size = measure()
      motion.layout(size)
      page.stale = labels.stale = true
      if (!now) motion.rest(motion.selected)
    })
    ro.observe(host)
    engine.add(view)
    engine.prepare()
    stretchGlass(host, 1, 1, STRETCH)
    return () => {
      letGo()
      stop()
      engine.remove(view)
      io.disconnect()
      ro.disconnect()
      host.removeEventListener('pointerdown', onDown)
      removeEventListener('keydown', onKeyDown, { capture: true })
      host.removeEventListener('click', onClick, { capture: true })
      host.removeEventListener('dragstart', onDragStart)
      removeEventListener('scroll', onScroll, { capture: true })
      selectRef.current = null
    }
  }
  const undo = run()
  return { on: !!undo, select: () => selectRef.current?.([...host.querySelectorAll(':scope > a, :scope > button')].filter((el) => el.offsetWidth).findIndex((el) => el.classList.contains('on'))), dispose: () => undo?.() }
}

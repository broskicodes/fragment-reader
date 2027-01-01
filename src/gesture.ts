export const edgeTolerance = 2
type Page = Pick<HTMLElement, 'scrollHeight' | 'clientHeight' | 'scrollTop'>

export function atEdge(page: Page, direction: 1 | -1) {
  const remaining =
    direction === 1 ? page.scrollHeight - page.clientHeight - page.scrollTop : page.scrollTop
  return remaining <= edgeTolerance
}

// Wheel events have no portable end marker. A pause separates bursts, including
// the decaying events sent after the fingers leave a trackpad.
export class WheelTurn {
  private last = -Infinity
  private state: 'ready' | 'reading' | 'turned' = 'ready'
  private distance = 0

  step(time: number, pixels: number, edge: boolean, settled: boolean) {
    if (time - this.last >= 180) {
      this.state = 'ready'
      this.distance = 0
    }
    this.last = time
    if (!settled) this.state = 'turned'
    // Stop momentum from scrolling the next piece or turning again.
    if (this.state === 'turned') return 'hold'
    if (!edge) {
      this.state = 'reading'
      return 'native'
    }
    // A burst that moved text can never also move to another piece.
    if (this.state === 'reading') return 'hold'
    if (this.distance * pixels < 0) this.distance = 0
    this.distance += pixels
    if (Math.abs(this.distance) < 120) return 'hold'
    this.state = 'turned'
    return 'turn'
  }
}

// Positive travel means the finger moved up. Both ends of a single-finger
// swipe must be at the same boundary, even when the text only just overflows.
export function swipeTurn(start: Page, end: Page, dx: number, dy: number) {
  const threshold = Math.min(110, Math.max(72, start.clientHeight * 0.2))
  if (Math.abs(dy) < threshold || Math.abs(dy) < Math.abs(dx) * 1.35) return 0
  const direction = dy > 0 ? 1 : -1
  return atEdge(start, direction) && atEdge(end, direction) ? direction : 0
}

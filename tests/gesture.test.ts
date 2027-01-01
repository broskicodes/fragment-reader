import assert from 'node:assert/strict'
import { test } from 'node:test'
import { swipeTurn, WheelTurn } from '../src/gesture.ts'

test('scrolling through text stops at the last lines even with a strong momentum tail', () => {
  const wheel = new WheelTurn()
  assert.equal(wheel.step(0, 350, false, true), 'native')
  for (let time = 20; time <= 600; time += 20) {
    assert.equal(wheel.step(time, 320 - time / 2, true, true), 'hold')
  }
  assert.equal(wheel.step(850, 45, true, true), 'hold')
  assert.equal(wheel.step(880, 90, true, true), 'turn')
})

test('one wheel gesture turns just once and leaves the next piece at its saved offset', () => {
  const wheel = new WheelTurn()
  assert.equal(wheel.step(0, 200, true, true), 'turn')
  assert.equal(wheel.step(50, 180, true, true), 'hold')
  assert.equal(wheel.step(300, 140, false, false), 'hold') // still animating
  assert.equal(wheel.step(400, 100, false, true), 'hold')
  assert.equal(wheel.step(650, 50, false, true), 'native')
  assert.equal(wheel.step(670, -90, false, true), 'native')
})

test('separate nudges and direction changes do not add up to a turn', () => {
  const wheel = new WheelTurn()
  assert.equal(wheel.step(0, 85, true, true), 'hold')
  assert.equal(wheel.step(300, 75, true, true), 'hold')
  assert.equal(wheel.step(325, -70, true, true), 'hold')
  assert.equal(wheel.step(350, -60, true, true), 'turn')
})

test('only a deliberate outward swipe starting and ending at the same edge turns', () => {
  const top = { scrollTop: 0, scrollHeight: 900, clientHeight: 500 }
  const inside = { ...top, scrollTop: 375 }
  const bottom = { ...top, scrollTop: 400 }
  const fits = { ...top, scrollHeight: 500 }
  assert.equal(swipeTurn(inside, bottom, 0, 330), 0)
  assert.equal(swipeTurn(bottom, inside, 0, 330), 0)
  assert.equal(swipeTurn(bottom, bottom, 0, 45), 0)
  assert.equal(swipeTurn(bottom, bottom, 140, 130), 0)
  assert.equal(swipeTurn(bottom, bottom, 12, 140), 1)
  assert.equal(swipeTurn(top, top, 0, -135), -1)
  assert.equal(swipeTurn(fits, fits, 0, 145), 1)
  assert.equal(swipeTurn(fits, fits, 0, -145), -1)
})

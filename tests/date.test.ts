import assert from 'node:assert/strict'
import test from 'node:test'
import { dateLabel } from '../src/date.ts'

test('writing day is independent of the browser time zone and publication time', () => {
  const publishedAt = Date.UTC(2027, 0, 1, 0, 30)
  assert.equal(dateLabel({ writtenOn: '2024-02-29', publishedAt }), 'February 29, 2024')
  const legacy = new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(publishedAt)
  assert.equal(dateLabel({ writtenOn: null, publishedAt }), legacy)
})

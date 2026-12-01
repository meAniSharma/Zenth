import test from 'node:test'
import assert from 'node:assert/strict'
import { cn } from './utils.ts'

test('cn merges class names and resolves Tailwind conflicts', () => {
  assert.equal(cn('px-2', 'py-1'), 'px-2 py-1')
  assert.equal(cn('px-2', 'px-4'), 'px-4')
  assert.equal(cn('text-sm', false && 'hidden', undefined, 'font-bold'), 'text-sm font-bold')
})

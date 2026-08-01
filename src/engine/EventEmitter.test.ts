import { describe, expect, it, vi } from 'vitest'
import { EventEmitter } from './EventEmitter'

interface TestEvents {
  greet: { name: string }
  count: number
}

describe('EventEmitter', () => {
  it('calls listeners registered for the emitted event', () => {
    const emitter = new EventEmitter<TestEvents>()
    const handler = vi.fn()
    emitter.on('greet', handler)
    emitter.emit('greet', { name: 'Aether' })
    expect(handler).toHaveBeenCalledWith({ name: 'Aether' })
  })

  it('does not call listeners for other events', () => {
    const emitter = new EventEmitter<TestEvents>()
    const greetHandler = vi.fn()
    const countHandler = vi.fn()
    emitter.on('greet', greetHandler)
    emitter.on('count', countHandler)
    emitter.emit('count', 5)
    expect(greetHandler).not.toHaveBeenCalled()
    expect(countHandler).toHaveBeenCalledWith(5)
  })

  it('supports multiple listeners for the same event', () => {
    const emitter = new EventEmitter<TestEvents>()
    const first = vi.fn()
    const second = vi.fn()
    emitter.on('count', first)
    emitter.on('count', second)
    emitter.emit('count', 1)
    expect(first).toHaveBeenCalledOnce()
    expect(second).toHaveBeenCalledOnce()
  })

  it('unsubscribes via the returned function', () => {
    const emitter = new EventEmitter<TestEvents>()
    const handler = vi.fn()
    const unsubscribe = emitter.on('count', handler)
    unsubscribe()
    emitter.emit('count', 1)
    expect(handler).not.toHaveBeenCalled()
  })

  it('unsubscribes via off', () => {
    const emitter = new EventEmitter<TestEvents>()
    const handler = vi.fn()
    emitter.on('count', handler)
    emitter.off('count', handler)
    emitter.emit('count', 1)
    expect(handler).not.toHaveBeenCalled()
  })

  it('removes all listeners on clear', () => {
    const emitter = new EventEmitter<TestEvents>()
    const handler = vi.fn()
    emitter.on('count', handler)
    emitter.clear()
    emitter.emit('count', 1)
    expect(handler).not.toHaveBeenCalled()
  })
})

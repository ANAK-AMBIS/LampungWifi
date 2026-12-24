import { describe, it, expect } from 'vitest'
import { haversineMeters, formatDistance, withCoordinates } from '../geo.js'

describe('haversineMeters', () => {
  it('returns ~0 for same point', () => {
    expect(haversineMeters(-5.3839, 105.2604, -5.3839, 105.2604)).toBeCloseTo(0, 5)
  })

  it('distance Kedaton to Labuhan Ratu ~2.8km', () => {
    // Kopi Janji Jiwa Kedaton -> Digital Hub Labuhan Ratu
    const d = haversineMeters(-5.3839, 105.2604, -5.3632, 105.2448)
    expect(d).toBeGreaterThan(2500)
    expect(d).toBeLessThan(3200)
  })

  it('150m radius check', () => {
    // ~0.00135 deg lat ~150m
    const d = haversineMeters(-5.3839, 105.2604, -5.38255, 105.2604)
    expect(d).toBeGreaterThan(130)
    expect(d).toBeLessThan(170)
  })

  it('symmetric', () => {
    const a = haversineMeters(-5.3839, 105.2604, -5.3632, 105.2448)
    const b = haversineMeters(-5.3632, 105.2448, -5.3839, 105.2604)
    expect(a).toBeCloseTo(b, 5)
  })
})

describe('formatDistance', () => {
  it('formats meters', () => {
    expect(formatDistance(42)).toBe('42 m')
    expect(formatDistance(999)).toBe('999 m')
  })
  it('formats km', () => {
    expect(formatDistance(1500)).toBe('1.5 km')
    expect(formatDistance(2800)).toBe('2.8 km')
  })
  it('handles null', () => {
    expect(formatDistance(null)).toBe('-')
  })
})

describe('withCoordinates', () => {
  it('memakai koordinat angka maupun teks, dan melewati yang kosong', () => {
    const places = [
      { id: 1, latitude: -5.4, longitude: 105.2 },
      { id: 2, latitude: '-5.38', longitude: '105.25' },
      { id: 3, latitude: null, longitude: null },
      { id: 4, latitude: '', longitude: '' },
      { id: 5 },
      { id: 6, latitude: 'x', longitude: 105 },
    ]
    expect(withCoordinates(places).map(({ place, position }) => [place.id, position])).toEqual([
      [1, [-5.4, 105.2]],
      [2, [-5.38, 105.25]],
    ])
  })
})

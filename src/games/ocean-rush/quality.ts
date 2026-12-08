export type OceanQuality = 'full' | 'balanced' | 'low'

const qualities: readonly OceanQuality[] = ['full', 'balanced', 'low']

// Quality responds only to the display clock. The simulation never reads it.
export function createOceanQuality() {
  let index = 0
  let previous: number | undefined
  let slow = 0
  let fast = 0

  function resetClock() {
    previous = undefined
    slow = 0
    fast = 0
  }

  return {
    get level() { return qualities[index] },
    resetClock,
    observe(timestamp: number) {
      const elapsed = previous === undefined ? 0 : timestamp - previous
      previous = timestamp
      if (elapsed <= 0 || elapsed > 500) {
        slow = 0
        fast = 0
        return false
      }

      if (elapsed >= 24) {
        slow += elapsed
        fast = 0
      } else {
        slow = Math.max(0, slow - elapsed)
        fast = elapsed <= 19 ? fast + elapsed : 0
      }

      const next = index + (
        (slow >= 700 || elapsed > 100) && index < qualities.length - 1 ? 1
          : fast >= 4000 && slow === 0 && index > 0 ? -1 : 0
      )
      if (next === index) return false
      index = next
      slow = 0
      fast = 0
      return true
    },
  }
}

export const cellWidth = 1000
export const cellX = (col: number) => (col + 0.5) * cellWidth

export interface LanePath {
  // Grid edges. A lane runs from entrance on the right to camp on the left.
  readonly camp: number
  readonly entrance: number
  readonly blockedColumns?: readonly number[]
}

export interface DefenseMap {
  readonly id: string
  readonly columns: number
  readonly lanes: readonly LanePath[]
}

export function defineMap(map: DefenseMap): DefenseMap {
  if (!Number.isSafeInteger(map.columns) || map.columns < 1 || map.lanes.length === 0) {
    throw new Error(`Invalid board dimensions for ${map.id}`)
  }
  for (const [index, lane] of map.lanes.entries()) {
    const { camp, entrance, blockedColumns } = lane
    if (!Number.isInteger(camp) || !Number.isInteger(entrance) || camp < 0 ||
        entrance > map.columns || camp >= entrance ||
        blockedColumns?.some((col) => !Number.isInteger(col) || col < camp || col >= entrance)) {
      throw new Error(`Invalid lane ${index} for ${map.id}`)
    }
  }
  return map
}

export function canDeployOn(map: DefenseMap, lane: number, col: number): boolean {
  const path = map.lanes[lane]
  return Number.isInteger(lane) && Number.isInteger(col) && path !== undefined &&
    col >= path.camp && col < path.entrance && !path.blockedColumns?.includes(col)
}

function legacyMap(lanes: number) {
  const columns = 5
  return defineMap({
    id: `legacy-${lanes}x${columns}`,
    columns,
    lanes: Array.from({ length: lanes }, () => ({ camp: 0, entrance: columns })),
  })
}

export const maps = {
  legacyOneLane: legacyMap(1),
  legacyTwoLanes: legacyMap(2),
  legacyThreeLanes: legacyMap(3),
  mossCamp: defineMap({
    id: 'moss-camp',
    columns: 8,
    lanes: Array.from({ length: 3 }, () => ({ camp: 0, entrance: 8 })),
  }),
  mistBridge: defineMap({
    id: 'mist-bridge',
    columns: 9,
    lanes: [
      { camp: 0, entrance: 9 },
      { camp: 0, entrance: 9, blockedColumns: [3, 4] },
      { camp: 0, entrance: 9, blockedColumns: [4, 5] },
      { camp: 0, entrance: 9 },
    ],
  }),
  windCrown: defineMap({
    id: 'wind-crown',
    columns: 10,
    lanes: Array.from({ length: 5 }, () => ({ camp: 0, entrance: 10 })),
  }),
}

import type { CSSProperties } from 'react'
import { enemyTypes, sentryRange, units } from './balance'
import type { EnemyKind } from './balance'
import { enemyArt, unitArt } from './art'
import { isSlowed } from './engine'
import type { BattleCue, Enemy, Unit } from './engine'
import { canDeployOn, cellWidth, cellX } from './maps'
import type { DefenseMap } from './maps'

export interface BoardCue {
  id: number
  tick: number
  event: BattleCue
}

interface DefenseBoardProps {
  map: DefenseMap
  defenders: readonly Unit[]
  enemies: readonly Enemy[]
  cues?: readonly BoardCue[]
  tick?: number
  paused?: boolean
  windLane?: number
  windPreview?: number
  bossWarning?: number
  warnings: ReadonlyMap<number, EnemyKind>
  locked: boolean
  canPlace: boolean
  removing: boolean
  onCellClick: (lane: number, col: number) => void
}

function cueLayer({ event }: BoardCue, worldWidth: number) {
  const left = position(event.x, worldWidth)
  switch (event.kind) {
    case 'shot':
      return <>
        <span className="firefly-trail" style={{ left, width: `${(event.targetX - event.x) / worldWidth * 100}%` }} />
        <span className="firefly-impact" style={{ left: position(event.targetX, worldWidth) }} />
      </>
    case 'bite':
      return <span className="firefly-impact" data-bite style={{ left }} />
    case 'light':
      return <span className="firefly-payout" style={{ left }}>+{event.amount}</span>
    case 'fallen-enemy':
    case 'fallen-unit':
      return <span className="firefly-fall" style={{ left }}>
        <img src={event.kind === 'fallen-enemy' ? enemyArt[event.enemy] : unitArt[event.unit]} alt="" />
      </span>
  }
}

function position(x: number, worldWidth: number) {
  return `${Math.min(96, Math.max(4, x / worldWidth * 100))}%`
}

export function DefenseBoard({
  map, defenders, enemies, cues = [], tick = 0, paused = false, windLane, windPreview, bossWarning,
  warnings, locked, canPlace, removing, onCellClick,
}: DefenseBoardProps) {
  const { columns, lanes } = map
  const worldWidth = columns * cellWidth
  const gridStyle = { '--firefly-lanes': lanes.length, '--firefly-columns': columns } as CSSProperties

  return <div className="firefly-board" data-map={map.id} data-rows={lanes.length} data-paused={paused} style={gridStyle}
    role="group" aria-label="战场">
    {lanes.map((path, lane) => {
      const warning = warnings.get(lane)
      const laneDefenders = defenders.filter((unit) => unit.lane === lane)
      const laneEnemies = enemies.filter((enemy) => enemy.lane === lane)
      const wind = lane === windPreview ? 'forecast' : lane === windLane ? 'active' : undefined
      return <div className="firefly-lane" key={lane} role="group" aria-label={`第 ${lane + 1} 路`}
        data-wind={wind} data-boss-warning={lane === bossWarning}>
        <span className="firefly-lane-number" aria-hidden>{lane + 1}</span>
        <div className="firefly-cells">
          {Array.from({ length: columns }, (_, col) => {
            const unit = laneDefenders.find((item) => item.col === col)
            const deployable = canDeployOn(map, lane, col)
            const label = unit ? `${units[unit.kind].name}，耐久 ${unit.hp}` : deployable ? '空地' : '不可布阵'
            const charging = unit?.kind === 'sentry' && unit.actionAt > tick && unit.actionAt - tick <= 4 &&
              laneEnemies.some(({ x }) => x >= cellX(col) && x - cellX(col) <= sentryRange)
            return <button key={col} type="button" data-occupied={Boolean(unit)} data-deployable={deployable}
              aria-label={`第 ${lane + 1} 路第 ${col + 1} 格：${label}`}
              disabled={locked || !deployable || (removing ? !unit : Boolean(unit) || !canPlace)}
              onClick={() => onCellClick(lane, col)}>
              {unit ? <>
                <img className="firefly-unit" data-unit={unit.kind} data-charging={charging}
                  src={unitArt[unit.kind]} alt="" draggable={false} />
                <span className="firefly-durability" aria-hidden>{unit.hp}</span>
              </> : deployable ? '·' : '×'}
            </button>
          })}
          {laneEnemies.map((enemy) => {
            const stopped = laneDefenders.some((unit) => cellX(unit.col) === enemy.x)
            const windingUp = stopped
              ? enemy.biteAt - tick <= 5
              : laneDefenders.some((unit) => enemy.x > cellX(unit.col) && enemy.x - cellX(unit.col) < 180)
            return <span key={enemy.id} className="firefly-enemy" data-enemy={enemy.kind} aria-hidden
              data-motion={windingUp ? 'windup' : stopped ? 'attack' : 'walk'}
              data-slowed={isSlowed(enemy, laneDefenders)}
              data-boss-charge={Boolean(enemy.boss?.shiftAt)}
              title={enemyTypes[enemy.kind].name} style={{ left: position(enemy.x, worldWidth) }}>
              <img src={enemyArt[enemy.kind]} alt="" />
              <span className="firefly-enemy-hp"><span style={{ width: `${enemy.hp / enemyTypes[enemy.kind].hp * 100}%` }} /></span>
            </span>
          })}
          {cues.filter(({ event }) => event.lane === lane).map((cue) =>
            <span className="firefly-cue" data-cue={cue.event.kind} key={cue.id} aria-hidden>
              {cueLayer(cue, worldWidth)}
            </span>)}
          {(warning || bossWarning === lane) && <span className="firefly-warning"
            style={{ right: `calc(${(columns - path.entrance) / columns * 100}% + .06rem)` }}>
            {bossWarning === lane ? '首领将转向此路' : warning && `来袭 · ${enemyTypes[warning].name}`}
          </span>}
        </div>
      </div>
    })}
  </div>
}

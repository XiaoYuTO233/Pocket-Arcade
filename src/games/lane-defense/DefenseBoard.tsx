import type { CSSProperties } from 'react'
import { enemyTypes, units } from './balance'
import type { EnemyKind } from './balance'
import type { Enemy, Unit } from './engine'
import { canDeployOn, cellWidth } from './maps'
import type { DefenseMap } from './maps'

interface DefenseBoardProps {
  map: DefenseMap
  defenders: readonly Unit[]
  enemies: readonly Enemy[]
  warnings: ReadonlyMap<number, EnemyKind>
  locked: boolean
  canPlace: boolean
  removing: boolean
  onCellClick: (lane: number, col: number) => void
}

const enemyIcons: Record<EnemyKind, string> = { grub: '●', dash: '»', tank: '◆' }

export function DefenseBoard({
  map, defenders, enemies, warnings, locked, canPlace, removing, onCellClick,
}: DefenseBoardProps) {
  const { columns, lanes } = map
  const gridStyle = { '--firefly-lanes': lanes.length, '--firefly-columns': columns } as CSSProperties

  return <div className="firefly-board" data-map={map.id} style={gridStyle} role="group" aria-label="战场">
    {lanes.map((path, lane) => {
      const warning = warnings.get(lane)
      return <div className="firefly-lane" key={lane} role="group" aria-label={`第 ${lane + 1} 路`}>
        <span className="firefly-lane-number" aria-hidden>{lane + 1}</span>
        <div className="firefly-cells">
          {Array.from({ length: columns }, (_, col) => {
            const unit = defenders.find((item) => item.lane === lane && item.col === col)
            const deployable = canDeployOn(map, lane, col)
            const label = unit ? `${units[unit.kind].name}，耐久 ${unit.hp}` : deployable ? '空地' : '不可布阵'
            return <button key={col} type="button" data-occupied={Boolean(unit)} data-deployable={deployable}
              aria-label={`第 ${lane + 1} 路第 ${col + 1} 格：${label}`}
              disabled={locked || !deployable || (removing ? !unit : Boolean(unit) || !canPlace)}
              onClick={() => onCellClick(lane, col)}>
              {unit ? units[unit.kind].icon : deployable ? '·' : '×'}
              {unit && <span className="firefly-durability" aria-hidden>{unit.hp}</span>}
            </button>
          })}
          {enemies.filter((enemy) => enemy.lane === lane).map((enemy) =>
            <span key={enemy.id} className="firefly-enemy" data-enemy={enemy.kind} aria-hidden
              title={enemyTypes[enemy.kind].name}
              style={{ left: `${Math.min(96, Math.max(4, enemy.x / (columns * cellWidth) * 100))}%` }}>
              {enemyIcons[enemy.kind]} {enemy.hp}
            </span>)}
          {warning && <span className="firefly-warning"
            style={{ right: `calc(${(columns - path.entrance) / columns * 100}% + .06rem)` }}>
            来袭 · {enemyTypes[warning].name}
          </span>}
        </div>
      </div>
    })}
  </div>
}

import { useState } from 'react'
import { unitArt } from './art'
import { units } from './balance'
import type { UnitKind } from './balance'
import { defaultLoadout, maxLoadoutSize } from './campaign'
import type { Level } from './levels'

interface LoadoutPickerProps {
  level: Level
  onBack: () => void
  onConfirm: (loadout: readonly UnitKind[]) => void
}

export function LoadoutPicker({ level, onBack, onConfirm }: LoadoutPickerProps) {
  const [selected, setSelected] = useState(() => defaultLoadout(level))
  return <div className="firefly-loadout">
    <div className="firefly-hud">
      <button type="button" onClick={onBack}>选关</button>
      <h1 id="firefly-title">{level.name} · 配队</h1>
      <span className="firefly-loadout-count">已选 {selected.length} / {maxLoadoutSize}</span>
      <button type="button" disabled={!selected.length} onClick={() => onConfirm(selected)}>确认阵容</button>
    </div>
    <div className="firefly-roster" role="group" aria-label="可上阵友军">
      {level.available.map((kind) => {
        const unit = units[kind]
        const chosen = selected.includes(kind)
        return <button type="button" key={kind} aria-pressed={chosen}
          disabled={!chosen && selected.length === maxLoadoutSize}
          onClick={() => setSelected((current) => chosen ? current.filter((item) => item !== kind) : [...current, kind])}>
          <img src={unitArt[kind]} alt="" draggable={false} />
          <strong>{unit.name}</strong><span>{unit.cost} 光能</span><small>{unit.detail}</small>
        </button>
      })}
    </div>
  </div>
}

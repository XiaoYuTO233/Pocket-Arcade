import { useEffect, useRef, useState } from 'react'
import type { GameProps } from './types'
import { enemyTypes, units } from './lane-defense/balance'
import type { UnitKind } from './lane-defense/balance'
import { columns, newRound, place, step, tickMs, ticksPerSecond } from './lane-defense/engine'
import { levels } from './lane-defense/levels'
import type { Level } from './lane-defense/levels'
import './lane-defense/lane-defense.css'

export function LaneDefense({ game, storage, playSound }: GameProps) {
  const [level, setLevel] = useState<Level | null>(null)
  const [completed, setCompleted] = useState(() => storage.getCompletedLevels())
  const Icon = game.icon
  return <section className="game-layout firefly-game" data-color={game.color} aria-labelledby="firefly-title">
    <div className="game-heading"><div className="game-heading-icon"><Icon size={24} aria-hidden /></div>
      <div><div className="card-category">分路塔防</div><h1 id="firefly-title">{game.title}</h1></div></div>
    {level ? <DefenseRound key={level.id} level={level} playSound={playSound} onBack={() => setLevel(null)}
      onWin={() => setCompleted(storage.completeLevel(level.id))} /> :
      <div className="firefly-levels" role="group" aria-label="选择关卡">
        {levels.map((option, index) => {
          const locked = index > 0 && !completed.includes(levels[index - 1].id)
          return <button type="button" key={option.id} disabled={locked} onClick={() => setLevel(option)}>
            <strong>{index + 1} · {option.name}</strong><span>{locked ? '未解锁' : completed.includes(option.id) ? '已通关' : '开始'}</span>
          </button>
        })}
      </div>}
  </section>
}

function DefenseRound({ level, playSound, onBack, onWin }: {
  level: Level; playSound: GameProps['playSound']; onBack: () => void; onWin: () => void
}) {
  const [initial] = useState(() => newRound(level))
  const current = useRef(initial)
  const [round, setRound] = useState(initial)
  const [paused, setPaused] = useState(false)
  const [selected, setSelected] = useState<UnitKind>('sentry')
  const onWinRef = useRef(onWin)
  useEffect(() => { onWinRef.current = onWin }, [onWin])
  function update(next: typeof round) { current.current = next; setRound(next) }

  useEffect(() => {
    if (paused || round.phase !== 'playing') return
    let last = performance.now()
    let accumulated = 0
    let frame = 0
    function loop(now: number) {
      const elapsed = Math.max(0, now - last)
      if (elapsed > 500 || document.hidden) { setPaused(true); return }
      last = now
      accumulated += elapsed
      let next = current.current
      while (accumulated >= tickMs) { next = step(next, level); accumulated -= tickMs }
      if (next !== current.current) {
        current.current = next; setRound(next)
        if (next.phase === 'won') onWinRef.current()
      }
      if (next.phase === 'playing') frame = requestAnimationFrame(loop)
    }
    const freeze = () => { if (document.hidden) setPaused(true) }
    frame = requestAnimationFrame(loop)
    document.addEventListener('visibilitychange', freeze)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', freeze) }
  }, [level, paused, round.phase])

  const finished = round.phase === 'won' || round.phase === 'lost'
  function plant(lane: number, col: number) {
    if (paused) return
    const next = place(current.current, level, lane, col, selected)
    if (next !== current.current) { update(next); playSound('click') }
  }

  return <>
    <div className="firefly-toolbar"><button type="button" onClick={onBack}>选关</button>
      {round.phase === 'playing' && <button type="button" onClick={() => setPaused(!paused)}>{paused ? '继续' : '暂停'}</button>}</div>
    <h2 className="firefly-round-title">第 {level.id} 关 · {level.name}</h2>
    <div className="game-stats"><div><span>光能</span><strong>{round.energy}</strong></div>
      <div><span>营地耐久</span><strong>{round.lives}</strong></div>
      <div><span>来敌</span><strong>{round.cursor}/{level.spawns.length}</strong></div></div>
    <p>{level.hint}</p>
    <div className="firefly-toolbar" role="group" aria-label="防守单位">
      {level.available.map((kind) => <button type="button" key={kind} aria-pressed={selected === kind}
        onClick={() => setSelected(kind)}>{units[kind].icon} {units[kind].name} · {units[kind].cost}</button>)}
    </div>
    <p className="firefly-detail">{units[selected].detail}</p>
    {Array.from({length: level.lanes}, (_, lane) => {
      const warning = !finished && level.spawns.slice(round.cursor)
        .find((spawn) => spawn.lane === lane && spawn.tick - round.tick <= ticksPerSecond * 3)
      return <div key={lane} className="firefly-row">
        <div className="firefly-row-label"><span>第 {lane + 1} 路</span><span className="firefly-warning">{warning ? `来袭：${enemyTypes[warning.kind].name}` : ''}</span></div>
        <div className="firefly-lane" role="group" aria-label={`第 ${lane + 1} 路`}>
          {Array.from({length: columns}, (_, col) => {
            const unit = round.units.find((item) => item.lane === lane && item.col === col)
            return <button key={col} type="button" aria-label={`第 ${lane + 1} 路第 ${col + 1} 格：${unit ? units[unit.kind].name : '空地'}`}
              disabled={paused || Boolean(unit) || round.energy < units[selected].cost || finished}
              onClick={() => plant(lane, col)}>{unit ? units[unit.kind].icon : '·'}
              {unit && <span className="firefly-durability">{unit.hp}</span>}</button>
          })}
          {round.enemies.filter((enemy) => enemy.lane === lane).map((enemy) =>
            <span key={enemy.id} className="firefly-enemy" data-enemy={enemy.kind} aria-hidden="true"
              style={{left: `${Math.min(97, Math.max(3, enemy.x / 50))}%`}}>{enemy.hp}</span>)}
        </div>
      </div>
    })}
    <p role="status">{paused ? '已暂停' : round.phase === 'won'
      ? round.lives === 3 ? '通关！营地完好。' : '通关！成功守住营地。'
      : round.phase === 'lost' ? '营地失守。' : '坚持到最后一只敌人被击退。'}</p>
    {finished && <div className="firefly-toolbar"><button type="button" onClick={() => {
      setSelected('sentry'); setPaused(false); update(newRound(level))
    }}>再来一局</button></div>}
  </>
}

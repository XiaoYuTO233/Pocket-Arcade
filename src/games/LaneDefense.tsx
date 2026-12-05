import { useEffect, useRef, useState } from 'react'
import type { GameProps } from './types'
import { columns, newRound, place, sentryCost, step, tickMs, tutorial } from './lane-defense/engine'
import './lane-defense/lane-defense.css'

export function LaneDefense({ game, playSound }: GameProps) {
  const current = useRef(newRound())
  const [round, setRound] = useState(current.current)
  const [paused, setPaused] = useState(false)
  const [selected, setSelected] = useState(true)
  const Icon = game.icon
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
      while (accumulated >= tickMs) { next = step(next, tutorial); accumulated -= tickMs }
      if (next !== current.current) { current.current = next; setRound(next) }
      if (next.phase === 'playing') frame = requestAnimationFrame(loop)
    }
    const freeze = () => { if (document.hidden) setPaused(true) }
    frame = requestAnimationFrame(loop)
    document.addEventListener('visibilitychange', freeze)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('visibilitychange', freeze) }
  }, [paused, round.phase])

  function plant(lane: number, col: number) {
    if (!selected || paused) return
    const next = place(current.current, tutorial, lane, col)
    if (next !== current.current) { update(next); playSound('click') }
  }

  return <section className="game-layout firefly-game" data-color={game.color} aria-labelledby="firefly-title">
    <div className="game-heading"><div className="game-heading-icon"><Icon size={24} aria-hidden /></div>
      <div><div className="card-category">分路塔防 · 灰盒</div><h1 id="firefly-title">{game.title}</h1></div></div>
    <div className="game-stats"><div><span>光能</span><strong>{round.energy}</strong></div>
      <div><span>营地耐久</span><strong>{round.lives}</strong></div>
      <div><span>来敌</span><strong>{round.cursor}/{tutorial.spawns.length}</strong></div></div>
    <p>第 1 关「点灯」：点一个格子放下萤火哨，敌人从右方来袭。</p>
    <div className="firefly-toolbar">
      <button type="button" aria-pressed={selected} onClick={() => setSelected(!selected)}>萤火哨 · {sentryCost} 光能</button>
      {round.phase === 'playing' && <button type="button" onClick={() => setPaused(!paused)}>{paused ? '继续' : '暂停'}</button>}
    </div>
    {Array.from({length: tutorial.lanes}, (_, lane) => <div key={lane} className="firefly-lane" aria-label={`第 ${lane + 1} 路`}>
      {Array.from({length: columns}, (_, col) => {
        const occupied = round.sentries.some((unit) => unit.lane === lane && unit.col === col)
        return <button key={col} type="button" aria-label={`第 ${lane + 1} 路第 ${col + 1} 格${occupied ? '：萤火哨' : '：空地'}`}
          disabled={paused || !selected || occupied || round.energy < sentryCost || round.phase === 'won' || round.phase === 'lost'}
          onClick={() => plant(lane, col)}>{occupied ? '✦' : '·'}</button>
      })}
      {round.enemies.filter((enemy) => enemy.lane === lane).map((enemy) =>
        <span key={enemy.id} className="firefly-enemy" aria-hidden="true" style={{left: `${enemy.x / 50}%`}}>{enemy.hp}</span>)}
    </div>)}
    <p role="status">{paused ? '已暂停' : round.phase === 'won' ? '守住营地了！'
      : round.phase === 'lost' ? '营地失守。' : '坚持到最后一只敌人被击退。'}</p>
    {(round.phase === 'won' || round.phase === 'lost') && <div className="firefly-toolbar"><button type="button" onClick={() => update(newRound())}>再来一局</button></div>}
  </section>
}

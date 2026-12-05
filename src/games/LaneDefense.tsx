import { App as AndroidApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useRef, useState } from 'react'
import type { GameProps } from './types'
import { enemyTypes, units } from './lane-defense/balance'
import type { UnitKind } from './lane-defense/balance'
import { columns, newRound, place, step, tickMs, ticksPerSecond } from './lane-defense/engine'
import { levels } from './lane-defense/levels'
import { endlessLevel, nextEndlessRound, removeEndlessUnit } from './lane-defense/endless'
import { getActiveMode, readRound, saveRound } from './lane-defense/storage'
import type { Mode } from './lane-defense/storage'
import './lane-defense/lane-defense.css'

export function LaneDefense({ game, storage, playSound, registerActiveRoundReset }: GameProps) {
  const [mode, setMode] = useState(() => getActiveMode(storage))
  const [completed, setCompleted] = useState(() => storage.getCompletedLevels())
  const Icon = game.icon
  function choose(next: Mode | null) {
    storage.setSetting('active-mode', next)
    setMode(next)
  }
  return <section className="game-layout firefly-game" data-color={game.color} aria-labelledby="firefly-title">
    <div className="game-heading"><div className="game-heading-icon"><Icon size={24} aria-hidden /></div>
      <div><div className="card-category">分路塔防</div><h1 id="firefly-title">{game.title}</h1></div></div>
    {mode !== null ? <DefenseRound key={mode} mode={mode} storage={storage} playSound={playSound}
      registerActiveRoundReset={registerActiveRoundReset} onBack={() => choose(null)}
      onWin={() => { if (mode !== 'endless') setCompleted(storage.completeLevel(mode)) }} /> :
      <div className="firefly-levels" role="group" aria-label="选择关卡">
        {levels.map((option, index) => {
          const locked = index > 0 && !completed.includes(levels[index - 1].id)
          const resume = !locked && readRound(storage, option.id)?.round.phase === 'playing'
          return <button type="button" key={option.id} disabled={locked} onClick={() => choose(option.id)}>
            <strong>{index + 1} · {option.name}</strong><span>{locked ? '未解锁' : resume ? '继续'
              : completed.includes(option.id) ? storage.getSetting('perfect:' + option.id, false) ? '无漏怪通关' : '已通关' : '开始'}</span>
          </button>
        })}
        <button type="button" disabled={!levels.every(({id}) => completed.includes(id))} onClick={() => choose('endless')}>
          <strong>无尽守夜</strong><span>{levels.every(({id}) => completed.includes(id))
            ? `最高通过 ${storage.getHighScore()} 波` : '通关六关解锁'}</span>
        </button>
      </div>}
  </section>
}

function DefenseRound({ mode, storage, playSound, registerActiveRoundReset, onBack, onWin }: {
  mode: Mode; storage: GameProps['storage']; playSound: GameProps['playSound'];
  registerActiveRoundReset: GameProps['registerActiveRoundReset']; onBack: () => void; onWin: () => void
}) {
  const [saved] = useState(() => readRound(storage, mode))
  const [seed, setSeed] = useState(() => saved?.seed ?? (Math.random() * 0x100000000) >>> 0)
  const [wave, setWave] = useState(saved?.wave ?? 1)
  const [level, setLevel] = useState(() => mode === 'endless' ? endlessLevel(seed, wave)
    : levels.find(({id}) => id === mode) ?? levels[0])
  const [initial] = useState(() => saved?.round ?? newRound(level))
  const current = useRef(initial)
  const session = useRef({ seed, wave })
  const canSave = useRef(Boolean(saved))
  const stopped = useRef(false)
  const [round, setRound] = useState(initial)
  const [paused, setPaused] = useState(initial.phase === 'playing')
  const [removing, setRemoving] = useState(false)
  const [selected, setSelected] = useState<UnitKind>('sentry')
  const onWinRef = useRef(onWin)
  useEffect(() => { onWinRef.current = onWin }, [onWin])
  function update(next: typeof round) {
    current.current = next; setRound(next)
    canSave.current = true
    saveRound(storage, mode, { ...session.current, round: next })
  }

  useEffect(() => {
    stopped.current = false
    function persist() {
      if (canSave.current && !stopped.current) saveRound(storage, mode, { ...session.current, round: current.current })
    }
    function freeze() {
      if (current.current.phase === 'playing') setPaused(true)
      persist()
    }
    function handleVisibility() { if (document.hidden) freeze() }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', freeze)
    const nativeListener = Capacitor.isNativePlatform() ? AndroidApp.addListener('appStateChange', ({isActive}) => {
      if (!isActive) freeze()
    }) : null
    const unregister = registerActiveRoundReset?.(() => { stopped.current = true })
    return () => {
      persist()
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pagehide', freeze)
      if (nativeListener) void nativeListener.then((listener) => listener.remove())
      unregister?.()
    }
  }, [mode, registerActiveRoundReset, storage])

  useEffect(() => {
    if (paused || round.phase !== 'playing') return
    let last = performance.now()
    let accumulated = 0
    let frame = 0
    function loop(now: number) {
      if (stopped.current) return
      const elapsed = Math.max(0, now - last)
      if (elapsed > 500 || document.hidden) {
        setPaused(true)
        saveRound(storage, mode, { ...session.current, round: current.current })
        return
      }
      last = now
      accumulated += elapsed
      const before = current.current
      let next = before
      while (accumulated >= tickMs) { next = step(next, level); accumulated -= tickMs }
      if (next !== before) {
        current.current = next; setRound(next)
        if (next.phase === 'won') {
          if (mode === 'endless') storage.saveHighScore(session.current.wave)
          else {
            if (next.lives === 3) storage.setSetting('perfect:' + mode, true)
            onWinRef.current()
          }
        }
        if (next.phase !== 'playing' || Math.floor(before.tick / 10) !== Math.floor(next.tick / 10)) {
          saveRound(storage, mode, { ...session.current, round: next })
        }
      }
      if (next.phase === 'playing') frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [level, mode, paused, round.phase, storage])

  function replay() {
    setRemoving(false); setSelected('sentry'); setPaused(false)
    if (mode === 'endless') {
      const nextSeed = (Math.random() * 0x100000000) >>> 0
      const nextLevel = endlessLevel(nextSeed, 1)
      session.current = { seed: nextSeed, wave: 1 }
      setSeed(nextSeed); setWave(1); setLevel(nextLevel); update(newRound(nextLevel))
    } else update(newRound(level))
  }
  function continueWave() {
    const nextLevel = endlessLevel(seed, wave + 1)
    const next = nextEndlessRound(current.current, nextLevel)
    if (next === current.current) return
    session.current = { seed, wave: wave + 1 }
    setRemoving(false); setWave(wave + 1); setLevel(nextLevel); update(next)
  }

  const preparing = mode === 'endless' && round.phase === 'ready'
  const finished = round.phase === 'won' || round.phase === 'lost'
  function plant(lane: number, col: number) {
    if (paused) return
    const next = preparing && removing ? removeEndlessUnit(current.current, lane, col)
      : place(current.current, level, lane, col, selected, mode !== 'endless')
    if (next !== current.current) { update(next); playSound('click') }
  }

  return <>
    <div className="firefly-toolbar"><button type="button" onClick={onBack}>选关</button>
      {round.phase === 'playing' && <button type="button" onClick={() => { if (!paused) saveRound(storage, mode, { ...session.current, round: current.current }); setPaused(!paused) }}>{paused ? '继续' : '暂停'}</button>}</div>
    <h2 className="firefly-round-title">{mode === 'endless' ? `第 ${wave} 波 · ` : `第 ${level.id} 关 · `}{level.name}</h2>
    <div className="game-stats"><div><span>光能</span><strong>{round.energy}</strong></div>
      <div><span>营地耐久</span><strong>{round.lives}</strong></div>
      <div><span>来敌</span><strong>{round.cursor}/{level.spawns.length}</strong></div></div>
    <p>{level.hint}</p>
    <div className="firefly-toolbar" role="group" aria-label="防守单位">
      {level.available.map((kind) => <button type="button" key={kind} aria-pressed={selected === kind && !removing}
        onClick={() => { setRemoving(false); setSelected(kind) }}>{units[kind].icon} {units[kind].name} · {units[kind].cost}</button>)}
      {preparing && <button type="button" aria-pressed={removing} onClick={() => setRemoving(!removing)}>撤下单位</button>}
    </div>
    <p className="firefly-detail">{preparing && removing ? '点已占用格撤下单位，不返还光能。' : units[selected].detail}</p>
    {Array.from({length: level.lanes}, (_, lane) => {
      const warning = !finished && level.spawns.slice(round.cursor)
        .find((spawn) => spawn.lane === lane && spawn.tick - round.tick <= ticksPerSecond * 3)
      return <div key={lane} className="firefly-row">
        <div className="firefly-row-label"><span>第 {lane + 1} 路</span><span className="firefly-warning">{warning ? `来袭：${enemyTypes[warning.kind].name}` : ''}</span></div>
        <div className="firefly-lane" role="group" aria-label={`第 ${lane + 1} 路`}>
          {Array.from({length: columns}, (_, col) => {
            const unit = round.units.find((item) => item.lane === lane && item.col === col)
            return <button key={col} type="button" aria-label={`第 ${lane + 1} 路第 ${col + 1} 格：${unit ? units[unit.kind].name : '空地'}`}
              disabled={paused || finished || (preparing && removing ? !unit : Boolean(unit) || round.energy < units[selected].cost)}
              onClick={() => plant(lane, col)}>{unit ? units[unit.kind].icon : '·'}
              {unit && <span className="firefly-durability">{unit.hp}</span>}</button>
          })}
          {round.enemies.filter((enemy) => enemy.lane === lane).map((enemy) =>
            <span key={enemy.id} className="firefly-enemy" data-enemy={enemy.kind} aria-hidden="true"
              title={enemyTypes[enemy.kind].name}
              style={{left: `${Math.min(96, Math.max(4, enemy.x / 50))}%`}}>
              <span>{enemy.kind === 'dash' ? '»' : enemy.kind === 'tank' ? '◆' : '●'}</span> {enemy.hp}</span>)}
        </div>
      </div>
    })}
    <p role="status">{paused ? '已暂停' : round.phase === 'won'
      ? mode === 'endless' ? '已守住这波。' : round.lives === 3 ? '通关！营地完好。' : '通关！成功守住营地。'
      : round.phase === 'lost' ? '营地失守。' : '坚持到最后一只敌人被击退。'}</p>
    <div className="firefly-toolbar">
      {mode === 'endless' && round.phase === 'won' && <button type="button" onClick={continueWave}>准备下一波</button>}
      {mode === 'endless' && round.phase === 'ready' && <button type="button" onClick={() => { setRemoving(false); update({ ...current.current, phase: 'playing' }) }}>开始本波</button>}
      {finished && <button type="button" onClick={replay}>再来一局</button>}
    </div>
  </>
}

import { App as AndroidApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { GameProps } from './types'
import { DefenseBoard } from './lane-defense/DefenseBoard'
import type { BoardCue } from './lane-defense/DefenseBoard'
import { unitArt } from './lane-defense/art'
import { units } from './lane-defense/balance'
import type { EnemyKind, UnitKind } from './lane-defense/balance'
import { campaignLevels, canOpenCampaignLevel, chapters, defaultLoadout, findCampaignLevel, usesLoadout } from './lane-defense/campaign'
import { CampaignMenu } from './lane-defense/CampaignMenu'
import { chooseLoadout, newRound, place, step, tickMs, ticksPerSecond, windLaneForWave } from './lane-defense/engine'
import { tutorial } from './lane-defense/levels'
import { LoadoutPicker } from './lane-defense/LoadoutPicker'
import { endlessLevel, nextEndlessRound, removeEndlessUnit } from './lane-defense/endless'
import { getActiveMode, readRound, saveRound } from './lane-defense/storage'
import type { Mode } from './lane-defense/storage'
import './lane-defense/lane-defense.css'

const landscapeQuery = '(orientation: landscape)'
const cueDurationTicks = 12

function subscribeToLandscape(listener: () => void) {
  const media = window.matchMedia(landscapeQuery)
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}

function isLandscape() {
  return window.matchMedia(landscapeQuery).matches
}

function sectionForMode(mode: Mode) {
  const chapter = chapters.findIndex(({ levels }) => levels.some(({ id }) => id === mode))
  return chapter >= 0 ? chapter : chapters.length
}

export function LaneDefense({ game, storage, playSound, registerActiveRoundReset }: GameProps) {
  const landscape = useSyncExternalStore(subscribeToLandscape, isLandscape)
  const [mode, setMode] = useState(() => getActiveMode(storage))
  const [completed, setCompleted] = useState(() => storage.getCompletedLevels())
  const [section, setSection] = useState(() => mode === null ? 0 : sectionForMode(mode))
  const storyIndex = campaignLevels.findIndex(({ id }) => id === mode)
  const candidate = storyIndex >= 0 ? campaignLevels[storyIndex + 1] : undefined
  const nextStoryLevel = candidate && canOpenCampaignLevel(candidate.id, completed) ? candidate : undefined
  const Icon = game.icon
  function choose(next: Mode | null) {
    storage.setSetting('active-mode', next)
    if (next !== null) setSection(sectionForMode(next))
    setMode(next)
  }
  const heading = <div className="firefly-heading"><Icon size={22} aria-hidden />
    <h1 id="firefly-title">{game.title}</h1></div>
  return <section className="game-layout firefly-game" data-color={game.color} aria-labelledby="firefly-title">
    {!landscape ? <div className="firefly-rotate">
      {heading}
      <p role="status">请将设备横放后游玩</p>
    </div> : mode !== null ? <DefenseRound key={mode} mode={mode} storage={storage} playSound={playSound}
      registerActiveRoundReset={registerActiveRoundReset} onBack={() => choose(null)}
      onNext={nextStoryLevel ? () => choose(nextStoryLevel.id) : undefined}
      onWin={() => { if (mode !== 'endless') setCompleted(storage.completeLevel(mode)) }} /> : <div className="firefly-menu">
      {heading}
      <CampaignMenu section={section} completed={completed} storage={storage} onSection={setSection} onChoose={choose} />
    </div>}
  </section>
}

function DefenseRound({ mode, storage, playSound, registerActiveRoundReset, onBack, onNext, onWin }: {
  mode: Mode; storage: GameProps['storage']; playSound: GameProps['playSound'];
  registerActiveRoundReset: GameProps['registerActiveRoundReset']
  onBack: () => void
  onNext?: () => void
  onWin: () => void
}) {
  const [saved] = useState(() => readRound(storage, mode))
  const [seed, setSeed] = useState(() => saved?.seed ?? (Math.random() * 0x100000000) >>> 0)
  const [wave, setWave] = useState(saved?.wave ?? 1)
  const [level, setLevel] = useState(() => mode === 'endless' ? endlessLevel(seed, wave)
    : findCampaignLevel(mode) ?? tutorial)
  const [initial] = useState(() => {
    if (!saved) return newRound(level)
    const round = saved.round
    return usesLoadout(level) && !round.loadout && (round.units.length > 0 || round.phase !== 'ready')
      ? { ...round, loadout: defaultLoadout(level) } : round
  })
  const current = useRef(initial)
  const session = useRef({ seed, wave })
  const canSave = useRef(Boolean(saved))
  const stopped = useRef(false)
  const [round, setRound] = useState(initial)
  const [paused, setPaused] = useState(initial.phase === 'playing')
  const [removing, setRemoving] = useState(false)
  const [selected, setSelected] = useState<UnitKind>(initial.loadout?.[0] ?? 'sentry')
  const cues = useRef<BoardCue[]>([])
  const nextCueId = useRef(0)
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
      while (accumulated >= tickMs) {
        const cueTick = next.tick + 1
        next = step(next, level, (event) => {
          cues.current.push({ id: nextCueId.current++, tick: cueTick, event })
        })
        accumulated -= tickMs
      }
      if (next !== before) {
        cues.current = cues.current.filter(({ tick }) => next.tick - tick < cueDurationTicks)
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
    cues.current = []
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
    cues.current = []
    session.current = { seed, wave: wave + 1 }
    setRemoving(false); setWave(wave + 1); setLevel(nextLevel); update(next)
  }

  const story = campaignLevels.includes(level)
  const preparingEndless = mode === 'endless' && round.phase === 'ready'
  const preparing = (mode === 'endless' || story) && round.phase === 'ready'
  const finished = round.phase === 'won' || round.phase === 'lost'
  function plant(lane: number, col: number) {
    if (paused) return
    const next = preparingEndless && removing ? removeEndlessUnit(current.current, lane, col)
      : place(current.current, level, lane, col, selected, !preparing)
    if (next !== current.current) { update(next); playSound('click') }
  }

  function togglePause() {
    if (!paused) saveRound(storage, mode, { ...session.current, round: current.current })
    setPaused(!paused)
  }

  function startWave() {
    setRemoving(false)
    update({ ...current.current, phase: 'playing' })
  }

  if (usesLoadout(level) && !round.loadout) {
    return <LoadoutPicker level={level} onBack={onBack} onConfirm={(loadout) => {
      const next = chooseLoadout(current.current, level, loadout)
      if (next !== current.current) {
        setSelected(loadout[0])
        update(next)
      }
    }} />
  }

  const warnings = new Map<number, EnemyKind>()
  if (!finished) {
    for (const spawn of level.spawns.slice(round.cursor)) {
      if (spawn.tick - round.tick > ticksPerSecond * 3) break
      if (!warnings.has(spawn.lane)) warnings.set(spawn.lane, spawn.kind)
    }
  }
  const currentWave = level.spawns[round.cursor - 1]?.wave ?? 1
  const totalWaves = level.spawns.at(-1)?.wave ?? 1
  const nextSpawn = level.spawns[round.cursor]
  const windLane = !finished && round.cursor > 0 ? windLaneForWave(level, currentWave) : undefined
  const windPreview = !finished && nextSpawn && (round.cursor === 0 || nextSpawn.wave !== currentWave) &&
    nextSpawn.tick - round.tick <= ticksPerSecond * 5 ? windLaneForWave(level, nextSpawn.wave) : undefined
  const shiftingBoss = round.enemies.find(({ boss }) => Boolean(boss?.shiftAt))?.boss
  const bossWarning = shiftingBoss ? level.bossShifts?.[shiftingBoss.stage] : undefined
  const title = mode === 'endless' || story ? level.name : `第 ${level.id} 关 · ${level.name}`
  const outcome = round.phase === 'lost' ? '营地失守' : mode === 'endless' ? '已守住这波'
    : round.lives === 3 ? '通关 · 营地完好' : '成功守住营地'
  const guidance = preparingEndless && removing ? '点已占用格撤下单位，不返还光能。'
    : shiftingBoss && bossWarning !== undefined ? `首领蓄力 · ${Math.ceil((shiftingBoss.shiftAt - round.tick) / ticksPerSecond)} 秒后转向第 ${bossWarning + 1} 路`
      : round.phase === 'ready' ? level.hint
        : windPreview !== undefined ? `下一波顺风 · 第 ${windPreview + 1} 路`
          : windLane !== undefined ? `顺风 · 第 ${windLane + 1} 路敌人提速` : units[selected].detail

  return <div className="firefly-round">
    <div className="firefly-hud">
      <button type="button" onClick={onBack}>选关</button>
      <h1 id="firefly-title">{title}</h1>
      <dl className="firefly-stats">
        <div><dt>光能</dt><dd>{round.energy}</dd></div>
        <div><dt>营地</dt><dd>{round.lives}</dd></div>
        <div><dt>波次</dt><dd>{mode === 'endless' ? wave : `${currentWave}/${totalWaves}`}</dd></div>
      </dl>
      {preparing && <button type="button" onClick={startWave}>{story ? '开始守夜' : '开始本波'}</button>}
      {round.phase === 'playing' && <button type="button" onClick={togglePause}>{paused ? '继续' : '暂停'}</button>}
    </div>
    <div className="firefly-battle">
      <div className="firefly-board-area">
        <DefenseBoard map={level.map} defenders={round.units} enemies={round.enemies}
          cues={cues.current} tick={round.tick} paused={paused}
          windLane={windLane} windPreview={windPreview} bossWarning={bossWarning}
          warnings={warnings} locked={paused || finished} canPlace={round.energy >= units[selected].cost}
          removing={preparingEndless && removing} onCellClick={plant} />
        {(paused || finished) && <div className="firefly-overlay">
          <div className="firefly-result">
            <strong role="status">{paused ? '已暂停' : outcome}</strong>
            <div className="firefly-result-actions">
              {paused && <button type="button" onClick={togglePause}>继续游戏</button>}
              {mode === 'endless' && round.phase === 'won' && <button type="button" onClick={continueWave}>准备下一波</button>}
              {onNext && round.phase === 'won' && <button type="button" onClick={onNext}>下一关</button>}
              {finished && <button type="button" onClick={replay}>再来一局</button>}
            </div>
          </div>
        </div>}
      </div>
      <div className="firefly-deck" role="group" aria-label="防守单位">
        {(round.loadout ?? level.available).map((kind) => {
          const unit = units[kind]
          return <button type="button" key={kind} aria-pressed={selected === kind && !removing}
            disabled={paused || finished}
            aria-label={`${unit.name}，${unit.cost} 光能`} title={unit.detail}
            onClick={() => { setRemoving(false); setSelected(kind) }}>
            <img className="firefly-card-art" src={unitArt[kind]} alt="" draggable={false} />
            <span className="firefly-card-copy"><strong>{unit.name}</strong><small>{unit.cost}</small></span>
          </button>
        })}
        {preparingEndless && <button type="button" aria-pressed={removing} onClick={() => setRemoving(!removing)}>撤下单位</button>}
      </div>
    </div>
    <p className="firefly-guidance">{guidance}</p>
  </div>
}

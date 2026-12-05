import { App as AndroidApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { GameProps } from './types'
import { DefenseBoard } from './lane-defense/DefenseBoard'
import type { BoardCue } from './lane-defense/DefenseBoard'
import { flareArt, unitArt } from './lane-defense/art'
import { units } from './lane-defense/balance'
import type { UnitKind } from './lane-defense/balance'
import { campaignLevels, canOpenCampaignLevel, chapters, currentCampaignRules, defaultLoadout,
  findCampaignLevel, usesLoadout } from './lane-defense/campaign'
import { CampaignMenu } from './lane-defense/CampaignMenu'
import { chooseLoadout, newRound, place, step, tickMs, ticksPerSecond, windLaneForWave } from './lane-defense/engine'
import { tutorial } from './lane-defense/levels'
import { LoadoutPicker } from './lane-defense/LoadoutPicker'
import { currentEndlessRules, endlessLevel, nextEndlessRound, removeEndlessUnit } from './lane-defense/endless'
import { activeFlareLane, canUseFlare, castFlare, flareCost, upcomingEnemies } from './lane-defense/items'
import { canDeployOn } from './lane-defense/maps'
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
  const [level, setLevel] = useState(() => mode === 'endless' ? endlessLevel(seed, wave, saved?.endlessRules)
    : findCampaignLevel(mode, saved?.rules) ?? tutorial)
  const [initial] = useState(() => {
    if (!saved) return newRound(level)
    const round = saved.round
    return usesLoadout(level) && !round.loadout && (round.units.length > 0 || round.phase !== 'ready')
      ? { ...round, loadout: defaultLoadout(level) } : round
  })
  const current = useRef(initial)
  const session = useRef({ seed, wave, rules: saved?.rules ?? currentCampaignRules,
    endlessRules: saved?.endlessRules ?? currentEndlessRules })
  const canSave = useRef(Boolean(saved))
  const stopped = useRef(false)
  const [round, setRound] = useState(initial)
  const [paused, setPaused] = useState(initial.phase === 'playing')
  const [removing, setRemoving] = useState(false)
  const [targetingFlare, setTargetingFlare] = useState(false)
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
      setTargetingFlare(false)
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
        setTargetingFlare(false)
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
    setRemoving(false); setTargetingFlare(false); setSelected('sentry'); setPaused(false)
    if (mode === 'endless') {
      const nextSeed = (Math.random() * 0x100000000) >>> 0
      const nextLevel = endlessLevel(nextSeed, 1)
      session.current = { seed: nextSeed, wave: 1, rules: currentCampaignRules, endlessRules: currentEndlessRules }
      setSeed(nextSeed); setWave(1); setLevel(nextLevel); update(newRound(nextLevel))
    } else {
      const nextLevel = findCampaignLevel(mode) ?? tutorial
      session.current.rules = currentCampaignRules
      setLevel(nextLevel); update(newRound(nextLevel))
    }
  }
  const followingLevel = mode === 'endless' && round.phase === 'won'
    ? endlessLevel(seed, wave + 1, session.current.endlessRules) : undefined
  const moving = followingLevel && followingLevel.map !== level.map
  function continueWave() {
    if (!followingLevel) return
    const next = nextEndlessRound(current.current, followingLevel)
    if (next === current.current) return
    cues.current = []
    session.current = { ...session.current, wave: wave + 1 }
    setRemoving(false); setTargetingFlare(false); setWave(wave + 1); setLevel(followingLevel); update(next)
  }

  const story = campaignLevels.some(({ id }) => id === level.id)
  const preparingEndless = mode === 'endless' && round.phase === 'ready'
  const preparing = (mode === 'endless' || story) && round.phase === 'ready'
  const finished = round.phase === 'won' || round.phase === 'lost'
  function plant(lane: number, col: number) {
    if (paused) return
    const next = targetingFlare ? castFlare(current.current, level, lane)
      : preparingEndless && removing ? removeEndlessUnit(current.current, lane, col)
        : place(current.current, level, lane, col, selected, !preparing)
    if (targetingFlare) setTargetingFlare(false)
    if (next !== current.current) { update(next); playSound('click') }
  }

  function togglePause() {
    if (!paused) saveRound(storage, mode, { ...session.current, round: current.current })
    setTargetingFlare(false)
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

  const warnings = upcomingEnemies(round, level)
  const litLane = finished ? undefined : activeFlareLane(round)
  const flareWait = Math.max(0, Math.ceil(((round.flare?.readyAt ?? 0) - round.tick) / ticksPerSecond))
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
    : targetingFlare && !finished ? '点选任意一格照亮该路，提前查看敌人来袭。'
      : shiftingBoss && bossWarning !== undefined ? `首领蓄力 · ${Math.ceil((shiftingBoss.shiftAt - round.tick) / ticksPerSecond)} 秒后转向第 ${bossWarning + 1} 路`
        : litLane !== undefined ? `第 ${litLane + 1} 路已照亮 · ${Math.ceil(((round.flare?.until ?? 0) - round.tick) / ticksPerSecond)} 秒`
      : round.phase === 'ready' ? level.hint
        : windPreview !== undefined ? `顺风预警 · 第 ${windPreview + 1} 路`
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
      {level.flare && round.phase === 'playing' && <button className="firefly-flare" type="button"
        aria-label={flareWait ? `照明弹，冷却 ${flareWait} 秒` : `照明弹，${flareCost} 光能`}
        aria-pressed={targetingFlare} disabled={paused || !canUseFlare(round, level)}
        title="照亮一路 14 秒，该路来袭预警提前 2 秒"
        onClick={() => setTargetingFlare(!targetingFlare)}>
        <img src={flareArt} alt="" draggable={false} />
        <span>{targetingFlare ? '取消' : '照明'} <small>{flareWait ? `${flareWait}s` : flareCost}</small></span>
      </button>}
      {round.phase === 'playing' && <button type="button" onClick={togglePause}>{paused ? '继续' : '暂停'}</button>}
    </div>
    <div className="firefly-battle">
      <div className="firefly-board-area">
        <DefenseBoard map={level.map} defenders={round.units} enemies={round.enemies}
          cues={cues.current} tick={round.tick} paused={paused} spawnCount={level.spawns.length}
          windLane={windLane} windPreview={windPreview} bossWarning={bossWarning}
          litLane={litLane} targetingFlare={targetingFlare && !finished}
          warnings={warnings} locked={paused || finished} canPlace={round.energy >= units[selected].cost}
          removing={preparingEndless && removing} onCellClick={plant} />
        {(paused || finished) && <div className="firefly-overlay">
          <div className="firefly-result">
            <strong role="status">{paused ? '已暂停' : outcome}</strong>
            {moving && <small>{followingLevel.name}{round.units.some(({ lane, col }) =>
              !canDeployOn(followingLevel.map, lane, col)) ? ' · 禁放格友军将返还光能' : ''}</small>}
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
          return <button type="button" key={kind} aria-pressed={selected === kind && !removing && !targetingFlare}
            disabled={paused || finished}
            aria-label={`${unit.name}，${unit.cost} 光能`} title={unit.detail}
            onClick={() => { setRemoving(false); setTargetingFlare(false); setSelected(kind) }}>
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

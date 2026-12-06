import type { GameStorage } from '../../services/storage'
import { canOpenCampaignLevel, chapters } from './campaign'
import { levels, mossCamp } from './levels'
import { readRound } from './storage'
import type { Mode } from './storage'

interface CampaignMenuProps {
  section: number
  completed: readonly number[]
  storage: GameStorage
  onSection: (section: number) => void
  onChoose: (mode: Mode) => void
}

export function CampaignMenu({ section, completed, storage, onSection, onChoose }: CampaignMenuProps) {
  const chapter = chapters[section]
  const choices = chapter?.levels ?? levels
  const endlessUnlocked = levels.every(({ id }) => completed.includes(id))
  const titles = [...chapters.map(({ title }) => title), '教学与无尽']

  return <>
    <nav className="firefly-chapters" aria-label="战役章节">
      {titles.map((title, index) => <button type="button" key={title}
        aria-pressed={section === index} onClick={() => onSection(index)}>{title}</button>)}
    </nav>
    <div className="firefly-levels" role="group" aria-label="选择关卡">
      {choices.map((level, index) => {
        const saved = readRound(storage, level.id)
        const locked = chapter
          ? !canOpenCampaignLevel(level.id, completed, level.id === mossCamp.id && saved !== null)
          : index > 0 && !completed.includes(choices[index - 1].id)
        const finished = completed.includes(level.id)
        const status = locked ? '未解锁' : saved?.round.phase === 'playing' ? '继续守夜'
          : finished ? storage.getSetting('perfect:' + level.id, false) ? '无漏怪通关' : '已通关'
            : chapter ? `${level.map.lanes.length} 路 × ${level.map.columns} 列` : '开始'
        return <button type="button" key={level.id} data-scenic={chapter ? level.map.id : undefined}
          disabled={locked} onClick={() => onChoose(level.id)}>
          <strong>{index + 1} · {level.name}</strong><span>{status}</span>
        </button>
      })}
      {!chapter && <button type="button" disabled={!endlessUnlocked} onClick={() => onChoose('endless')}>
        <strong>无尽守夜</strong><span>{endlessUnlocked
          ? `最高通过 ${storage.getHighScore()} 波` : '通关六道教学关解锁'}</span>
      </button>}
    </div>
  </>
}

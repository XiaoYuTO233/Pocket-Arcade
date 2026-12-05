import sentry from '../../assets/firefly-watch/sentry.webp'
import shield from '../../assets/firefly-watch/shield.webp'
import frost from '../../assets/firefly-watch/frost.webp'
import lantern from '../../assets/firefly-watch/lantern.webp'
import grub from '../../assets/firefly-watch/grub.webp'
import dash from '../../assets/firefly-watch/dash.webp'
import tank from '../../assets/firefly-watch/tank.webp'
import boss from '../../assets/firefly-watch/elder-borer.webp'
import type { EnemyKind, UnitKind } from './balance'

export const unitArt: Record<UnitKind, string> = { sentry, shield, frost, lantern }
export const enemyArt: Record<EnemyKind, string> = { grub, dash, tank, boss }

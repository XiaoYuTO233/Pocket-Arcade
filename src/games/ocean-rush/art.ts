import type { OceanCamera } from './projection'

export type OceanObjectKind =
  | 'reef' | 'buoy' | 'driftwood' | 'rocks' | 'current'
  | 'coin' | 'boost' | 'shield' | 'magnet' | 'heart'

interface OceanPaint {
  base: string
  shade: string
  light: string
}

const pickupPaints = {
  coin: { base: '#ffc653', shade: '#b86628', light: '#fff0aa' },
  boost: { base: '#91ebfb', shade: '#087c9a', light: '#eafffc' },
  shield: { base: '#a7f994', shade: '#166e72', light: '#f4ffd6' },
  magnet: { base: '#cdbbff', shade: '#48538a', light: '#fff0ff' },
  heart: { base: '#ff9c93', shade: '#a63f68', light: '#ffebdf' },
} satisfies Record<string, OceanPaint>

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, angle = 0) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}

function polygon(ctx: CanvasRenderingContext2D, color: string, points: number[]) {
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

function stroke(ctx: CanvasRenderingContext2D, color: string, width: number, points: number[]) {
  ctx.beginPath()
  ctx.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
}

export function paintCoast(ctx: CanvasRenderingContext2D, camera: OceanCamera) {
  const { width, horizon } = camera
  const sunRadius = Math.min(width * .027, horizon * .2)
  ellipse(ctx, width * .745, horizon * .31, sunRadius * 1.19, sunRadius * 1.19, 'rgba(255,250,225,.20)')
  ellipse(ctx, width * .745, horizon * .31, sunRadius, sunRadius, '#fff5c8')
  ctx.save()
  ctx.translate(0, horizon)
  ctx.scale(width / 1000, horizon / 100)
  for (const [x, y, scale] of [[118, -55, 1], [504, -72, .64], [876, -49, 1.15]]) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    ellipse(ctx, 0, 0, 46, 4, 'rgba(249, 255, 244, .57)')
    ellipse(ctx, -12, -4, 24, 7, 'rgba(249, 255, 244, .55)')
    ellipse(ctx, 14, -2, 25, 5, 'rgba(249, 255, 244, .68)')
    ctx.restore()
  }

  polygon(ctx, '#95cad0', [-45, 0, -15, -18, 38, -23, 94, -46, 127, -42, 171, -25, 207, -28, 253, -9, 293, 0])
  polygon(ctx, '#88c0c8', [649, 0, 697, -10, 729, -22, 755, -20, 783, -41, 807, -46, 833, -29, 881, -30, 922, -12, 975, 0])
  polygon(ctx, '#5b9fa8', [-36, 5, 16, -12, 48, -14, 70, -29, 99, -13, 126, -12, 150, -4, 187, 1, 220, 4])
  polygon(ctx, '#6daab1', [784, 2, 831, -7, 860, -15, 897, -14, 929, -30, 956, -25, 1000, -7, 1030, 3])
  for (const [x, y] of [[332, -54], [350, -48], [370, -55]]) {
    ctx.beginPath()
    ctx.moveTo(x - 5, y)
    ctx.quadraticCurveTo(x - 2, y - 1.5, x, y + 1.1)
    ctx.quadraticCurveTo(x + 2, y - 2, x + 5, y - .4)
    ctx.strokeStyle = '#528e99'
    ctx.lineWidth = 1.2
    ctx.stroke()
  }
  stroke(ctx, 'rgba(224, 252, 239, .8)', 1.2, [0, 6, 83, 7, 156, 5, 235, 6])
  stroke(ctx, 'rgba(224, 252, 239, .66)', 1.2, [790, 6, 847, 7, 918, 5, 995, 6])
  ctx.restore()
}

export function paintSurfer(ctx: CanvasRenderingContext2D, size: number, lean: number, time: number, jump: number) {
  ctx.save()
  ctx.scale(size / 100, size / 100)
  const lift = jump * 18
  ellipse(ctx, 1, 1, 26, 8, 'rgba(11, 54, 85, .28)')
  ctx.translate(0, -lift)
  ctx.rotate(lean * .25)
  const bob = Math.sin(time * 5) * 1.6

  // Board deck, rail stripe, grip pad and upturned nose.
  ctx.beginPath()
  ctx.moveTo(-22, 11)
  ctx.bezierCurveTo(-38, 6, -20, -4, -1, -10)
  ctx.bezierCurveTo(13, -15, 32, -14, 32, -10)
  ctx.bezierCurveTo(34, -4, 4, 7, -12, 12)
  ctx.quadraticCurveTo(-18, 13, -22, 11)
  ctx.fillStyle = '#103b51'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = '#112f46'
  ctx.stroke()
  ctx.translate(0, -2)
  ctx.fillStyle = '#d6f977'
  ctx.fill()
  stroke(ctx, '#fcfff1', 2, [-25, 8, -5, 3, 14, -4, 26, -9])
  polygon(ctx, '#619f61', [-14, 5, -2, 0, 3, 1, -10, 7])
  stroke(ctx, '#fa8051', 2.2, [13, -8, 20, -10, 24, -11])

  ctx.translate(0, bob)
  // Back-facing rider in a crouch. Limbs pivot independently around the torso.
  stroke(ctx, '#203b5b', 11, [2, -28, 12, -20, 5, -9])
  stroke(ctx, '#c66c55', 5, [9, -18, 4, -7])
  stroke(ctx, '#f0a578', 5, [4, -7, 11, -6])
  stroke(ctx, '#354762', 12, [-7, -29, -15, -20, -12, -7])
  stroke(ctx, '#e38d68', 6, [-15, -18, -13, -4, -7, -3])
  stroke(ctx, '#fff1d5', 3, [-11, -5, -7, -5])
  stroke(ctx, '#ce6e55', 5, [8, -46, 18, -45 + lean * 4, 28, -51 + lean * 6])
  ellipse(ctx, 28, -51 + lean * 6, 3.5, 2.4, '#e3926a', -.42)
  stroke(ctx, '#f2a576', 5, [-13, -42, -23, -38 - lean * 4, -32, -42 - lean * 6])
  ellipse(ctx, -33, -42 - lean * 6, 3.5, 2.4, '#f2a576', -.35)
  polygon(ctx, '#8f3d43', [-13, -50, 2, -53, 13, -45, 9, -27, -12, -24, -18, -39])
  polygon(ctx, '#fc7954', [-14, -48, 2, -52, 12, -45, 6, -30, -12, -28, -17, -39])
  polygon(ctx, '#ffb26b', [-14, -48, -3, -48, -8, -38, -15, -36, -18, -39])
  stroke(ctx, '#fff0c8', 2.5, [-10, -34, -5, -38, 0, -35, 5, -39])
  ellipse(ctx, -1, -54, 5, 6, '#d98662', .14)
  ellipse(ctx, 1, -63, 10, 10, '#273750', -.08)
  ellipse(ctx, 4, -61, 7.5, 7, '#e0986b', .06)
  polygon(ctx, '#233047', [-9, -62, -6, -71, 3, -74, 12, -69, 14, -63, 7, -67, 4, -62, -2, -65, -4, -57])
  stroke(ctx, '#607381', 1.4, [-6, -66, -2, -70, 3, -70, 8, -67])
  ellipse(ctx, 3, -61, 2.8, 3.8, '#e29a74', -.24)
  ctx.restore()
}

function paintRock(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.save()
  ctx.scale(width / 10, height / 8)
  ellipse(ctx, 0, 0, 5.7, 1.9, 'rgba(205, 252, 232, .58)')
  polygon(ctx, '#164f67', [-5, -.3, -4.4, -3, -2.6, -6.8, -.3, -7.7, 1.6, -6, 4.2, -4, 5, -.6, 2, .5, -2, .8])
  polygon(ctx, '#386e75', [-4.4, -3, -2.6, -6.8, -.3, -7.7, .9, -5.4, -1.5, -2.6, -2, .8, -5, -.3])
  polygon(ctx, '#69968e', [-4.1, -3.1, -2.6, -6.8, -.3, -7.7, .6, -6.1, -1.2, -5.2])
  polygon(ctx, '#32615e', [-4, -1.8, -2.3, -2.7, -.7, -1.7, 1.5, -2, 2.9, -1.1, 4.8, -.7, 2, .5, -2, .8, -5, -.3])
  ctx.restore()
}

export function paintObject(
  ctx: CanvasRenderingContext2D, kind: OceanObjectKind, scale: number, time: number,
  width?: number, currentDirection = 1,
) {
  ctx.save()
  ctx.scale(scale, scale)
  switch (kind) {
    case 'reef':
      paintRock(ctx, 4.8, 3.3)
      ctx.translate(2.3, .25)
      paintRock(ctx, 1.6, 1.0)
      break
    case 'rocks':
      if (width !== undefined) {
        paintRock(ctx, width, width * .95)
        break
      }
      for (const [x, y, size] of [[-.35, -.52, 1.32], [-1.2, -.11, .98], [.88, .15, 1.14]]) {
        ctx.save()
        ctx.translate(x, y)
        paintRock(ctx, size * 1.28, size)
        ctx.restore()
      }
      break
    case 'buoy':
      ellipse(ctx, 0, .06, .59, .21, 'rgba(220, 255, 236, .83)')
      ctx.translate(0, Math.sin(time * 3) * .06)
      polygon(ctx, '#9b4047', [-.48, -.12, -.29, -.72, .23, -.72, .5, -.12, .31, .13, -.28, .13])
      polygon(ctx, '#ff8d62', [-.35, -.31, -.23, -.71, .23, -.71, .39, -.32])
      ellipse(ctx, 0, -.71, .25, .12, '#ffbd87')
      stroke(ctx, '#fff1d3', .13, [-.39, -.33, .4, -.33])
      stroke(ctx, '#fff5c5', .1, [0, -.75, 0, -1.17, .25, -1.12])
      break
    case 'driftwood':
      ctx.rotate(-.12)
      ellipse(ctx, 0, 0, 1.42, .25, 'rgba(219, 253, 234, .73)')
      stroke(ctx, '#6b483a', .54, [-1.14, -.2, 1.06, -.2])
      stroke(ctx, '#c98f57', .32, [-1.03, -.34, .93, -.34])
      stroke(ctx, '#f5c980', .08, [-.71, -.4, -.2, -.32, .42, -.43])
      ellipse(ctx, 1.07, -.21, .18, .245, '#e5b676')
      ellipse(ctx, 1.08, -.21, .09, .138, '#b87951')
      break
    case 'current':
      ctx.scale(currentDirection, 1)
      ellipse(ctx, 0, 0, 2.7, .62, 'rgba(192, 246, 216, .56)')
      for (const offset of [-1.65, -.18, 1.29]) {
        stroke(ctx, '#f0ffe2', .105, [offset, -.06, offset + .69, -.06, offset + .46, -.26])
        stroke(ctx, '#f0ffe2', .105, [offset + .69, -.06, offset + .45, .16])
      }
      break
    default:
      paintPickup(ctx, pickupPaints[kind], kind, time)
  }
  ctx.restore()

}

export function paintWarning(ctx: CanvasRenderingContext2D, kind: OceanObjectKind, currentDirection = 1) {
  // Warning symbols are fixed in CSS pixels and sit above the waterline.
  ctx.save()
  ctx.translate(0, -15)
  polygon(ctx, '#05465c', [-8, -1, -6, -8, 6, -8, 8, -1, 0, 6])
  if (kind === 'buoy') {
    stroke(ctx, '#fff1a2', 1.7, [0, -5, 0, -1.6])
    ellipse(ctx, 0, .4, 1, .9, '#fff1a2')
  } else if (kind === 'driftwood') {
    stroke(ctx, '#fff1a2', 1.6, [-3.7, -1, 0, -4.7, 3.7, -1])
  } else if (kind === 'current') {
    ctx.scale(currentDirection, 1)
    stroke(ctx, '#c7ffca', 1.5, [-4, -2.8, 3, -2.8, 1, -4.8])
    stroke(ctx, '#c7ffca', 1.5, [3, -2.8, 1, -.8])
  } else {
    stroke(ctx, '#fff1a2', 1.5, [-4, 0, -1, -5, 1, -2.7, 3, -4, 5, 0, -4, 0])
  }
  ctx.restore()
}

function paintPickup(
  ctx: CanvasRenderingContext2D,
  paint: OceanPaint,
  kind: keyof typeof pickupPaints,
  time: number,
) {
  ellipse(ctx, 0, .08, .47, .175, 'rgba(21, 89, 106, .30)')
  ctx.translate(0, -.72 + Math.sin(time * 3) * .14)
  const spin = kind === 'coin' ? .5 + Math.abs(Math.cos(time * 3)) * .5 : 1
  ctx.scale(spin, 1)
  ellipse(ctx, .07, .03, .5, .53, paint.shade)
  ellipse(ctx, 0, 0, .46, .48, paint.light)
  ellipse(ctx, 0, 0, .355, .37, paint.base)
  const ink = paint.shade
  switch (kind) {
    case 'coin':
      polygon(ctx, ink, [0, -.24, .17, 0, 0, .24, -.17, 0])
      polygon(ctx, paint.light, [0, -.15, .085, 0, 0, .15, -.085, 0])
      break
    case 'boost':
      polygon(ctx, ink, [.05, -.25, -.19, .02, -.015, .02, -.06, .25, .2, -.02, .04, -.02])
      break
    case 'shield':
      polygon(ctx, ink, [-.22, -.16, 0, -.25, .22, -.16, .17, .091, 0, .23, -.17, .091])
      stroke(ctx, paint.light, .065, [-.11, .015, -.03, .09, .13, -.075])
      break
    case 'magnet':
      ctx.beginPath()
      ctx.arc(0, .01, .14, 0, Math.PI)
      ctx.lineTo(-.14, -.19)
      ctx.moveTo(.14, -.18)
      ctx.lineTo(.14, .01)
      ctx.lineWidth = .11
      ctx.strokeStyle = ink
      ctx.stroke()
      break
    case 'heart':
      ellipse(ctx, -.09, -.06, .125, .125, ink)
      ellipse(ctx, .09, -.06, .125, .125, ink)
      polygon(ctx, ink, [-.21, -.045, .21, -.045, 0, .22])
      break
  }
}

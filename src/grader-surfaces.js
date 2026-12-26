import * as T from 'three'

function texture(width, height, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  let seed = 140
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  paint(ctx, random, width, height)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function graderSurfaces() {
  const paint = texture(512, 512, (ctx, random, width, height) => {
    ctx.fillStyle = '#fcf8ed'
    ctx.fillRect(0, 0, width, height)
    for (let i = 0; i < 6100; i++) {
      const x = random() * width, y = random() * height
      ctx.fillStyle = random() < .77 ? '#473628' : '#fff'
      ctx.globalAlpha = .025 + random() ** 3 * .15
      ctx.fillRect(x, y, .5 + random() ** 3 * 3, .5 + random() ** 2 * 2)
    }
    for (let i = 0; i < 60; i++) {
      const x = random() * width, y = height * (1 - random() ** 3)
      ctx.globalAlpha = .19 + random() * .28
      ctx.fillStyle = '#665541'
      ctx.fillRect(x, y, .8 + random() * 4, .65 + random() * 1.65)
    }
  })
  const steel = texture(1024, 512, (ctx, random, width, height) => {
    const oxidation = ctx.createLinearGradient(0, 0, 0, height)
    for (const [offset, color] of [
      [0, '#725e49'], [.18, '#786957'], [.48, '#988976'], [.70, '#9b9990'],
      [.84, '#b9b9b1'], [.96, '#c6c5bb'], [1, '#a7a69d']
    ]) oxidation.addColorStop(offset, color)
    ctx.fillStyle = oxidation
    ctx.fillRect(0, 0, width, height)
    for (let i = 0; i < 106; i++) {
      ctx.globalAlpha = .04 + random() * .11
      ctx.fillStyle = random() < .52 ? '#493828' : '#a59982'
      ctx.beginPath()
      ctx.ellipse(width * random(), height * random() ** 1.4, 7 + random() * 26,
        1 + random() * 37, .1 * random(), 0, 2 * Math.PI)
      ctx.fill()
    }
    for (let i = 0; i < 19000; i++) {
      const x = width * random(), y = height * random()
      ctx.fillStyle = random() < .55 ? '#30271f' : '#e5e3d8'
      ctx.globalAlpha = .025 + .16 * random() ** 3
      ctx.fillRect(x, y, .6 + random() ** 4 * 3, 1 + random() ** 4 * 26)
    }
    for (let i = 0; i < 800; i++) {
      const x = width * random(), bias = random(), y = height * (1 - bias * bias * .5)
      ctx.strokeStyle = random() < .42 ? '#625747' : '#e5e1d7'
      ctx.globalAlpha = .06 + random() ** 3 * .28
      ctx.lineWidth = .4 + random() * .7
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + 2 + random() ** 3 * 110, y - 2 * random())
      ctx.stroke()
    }
  })
  const rubber = texture(512, 256, (ctx, random, width, height) => {
    ctx.fillStyle = '#484541'
    ctx.fillRect(0, 0, width, height)
    for (let i = 0; i < 9500; i++) {
      ctx.fillStyle = random() < .62 ? '#9a8870' : '#181715'
      ctx.globalAlpha = .05 + random() ** 4 * .42
      ctx.fillRect(random() * width, random() * height, .5 + random() * 2, .5 + random() * 2)
    }
  })
  const dust = texture(512, 256, (ctx, random, width, height) => {
    for (let i = 0; i < 2600; i++) {
      const y = height - random() ** 2.2 * height
      ctx.globalAlpha = (.18 + .78 * random()) * (y / height) ** .8
      ctx.fillStyle = ['#463321', '#725238', '#977452'][i % 3]
      ctx.fillRect(random() * width, y, 1 + random() ** 4 * 16, 1 + random() ** 3 * 8)
    }
  })
  const lens = texture(128, 64, (ctx, random, width, height) => {
    const reflector = ctx.createLinearGradient(0, 0, 0, height)
    reflector.addColorStop(0, '#9e9a80')
    reflector.addColorStop(.4, '#dfdbbf')
    reflector.addColorStop(.65, '#aaa995')
    reflector.addColorStop(1, '#d7ceb1')
    ctx.fillStyle = reflector
    ctx.fillRect(0, 0, width, height)
    for (let x = 1; x < width; x += 7) {
      ctx.fillStyle = '#575748'
      ctx.fillRect(x, 0, 2, height)
      ctx.fillStyle = '#e6e3d0'
      ctx.fillRect(x + 2, 0, 1, height)
    }
  })
  const weave = texture(128, 128, (ctx, random, width, height) => {
    ctx.fillStyle = '#393b39'
    ctx.fillRect(0, 0, width, height)
    for (let y = 0; y < height; y += 3) for (let x = 0; x < width; x += 3) {
      ctx.fillStyle = random() < .62 ? '#525450' : '#242622'
      ctx.fillRect(x + (y % 2), y, 2, 1)
    }
  })
  const dashboard = texture(256, 192, (ctx, _, width, height) => {
    ctx.fillStyle = '#142731'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#253c48'
    ctx.fillRect(8, 8, 240, 26)
    ctx.fillRect(8, 145, 240, 38)
    ctx.font = 'bold 15px monospace'
    ctx.fillStyle = '#b3d2db'
    ctx.fillText('140', 17, 26)
    for (const x of [70, 177]) {
      ctx.beginPath()
      ctx.arc(x, 97, 40, .79 * Math.PI, 2.21 * Math.PI)
      ctx.lineWidth = 6
      ctx.strokeStyle = '#436b7b'
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(x, 97, 40, .79 * Math.PI, 1.36 * Math.PI)
      ctx.strokeStyle = x < 100 ? '#daa43e' : '#6aae82'
      ctx.stroke()
    }
    ctx.font = 'bold 20px monospace'
    ctx.fillText('RPM', 159, 104)
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i === 1 ? '#a48640' : '#82aab1'
      ctx.fillRect(21 + i * 47, 159, 22, 7)
    }
  })
  const screen = new T.MeshBasicMaterial({map: dashboard})
  let previousVelocity
  function updateScreen(speed) {
    const velocity = Math.round(speed * 3.6)
    if (velocity === previousVelocity) return
    previousVelocity = velocity
    const ctx = dashboard.image.getContext('2d')
    ctx.fillStyle = '#253c48'
    ctx.fillRect(208, 8, 39, 26)
    ctx.fillStyle = '#b3d2db'
    ctx.font = 'bold 15px monospace'
    ctx.fillText(velocity === 0 ? 'N' : velocity > 0 ? 'F' : 'R', 219, 26)
    ctx.fillStyle = '#142731'
    ctx.fillRect(42, 84, 55, 39)
    ctx.fillStyle = '#e2e8dd'
    ctx.font = 'bold 30px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(Math.abs(velocity), 70, 111)
    ctx.textAlign = 'start'
    dashboard.needsUpdate = true
  }
  updateScreen(0)
  // Soft sky and earth reflections restricted to the grader's metal and glass.
  const reflection = texture(256, 128, (ctx, _, width, height) => {
    const sky = ctx.createLinearGradient(0, 0, 0, height)
    for (const [offset, color] of [
      [0, '#9eafbf'], [.29, '#b7c8d2'], [.48, '#d6d7ce'], [.53, '#626c58'], [1, '#514438']
    ]) sky.addColorStop(offset, color)
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, height)
  })
  reflection.mapping = T.EquirectangularReflectionMapping
  const enamel = (color, roughness) => new T.MeshStandardMaterial({color, map: paint, roughness, metalness: .13})
  return {
    gold: enamel(0xeaa021, .44),
    amber: enamel(0xbc7e18, .56),
    steel: new T.MeshStandardMaterial({map: steel, envMap: reflection, envMapIntensity: .5,
      roughness: .49, metalness: .43, side: T.DoubleSide}),
    bevel: new T.MeshStandardMaterial({color: 0xb9b5a7, map: steel, envMap: reflection, envMapIntensity: .68,
      roughness: .34, metalness: .62}),
    rubber: new T.MeshStandardMaterial({map: rubber, color: 0xc3bdb3, roughness: .91}),
    tread: new T.MeshStandardMaterial({map: rubber, color: 0xddcdb3, roughness: .95}),
    dust: new T.MeshStandardMaterial({map: dust, roughness: 1, transparent: true, opacity: 0,
      depthWrite: false, side: T.DoubleSide}),
    lens: new T.MeshStandardMaterial({map: lens, emissive: 0x91815c, emissiveIntensity: .16,
      roughness: .24, metalness: .25}),
    cloth: new T.MeshStandardMaterial({map: weave, roughness: .98}),
    reflection, screen, updateScreen
  }
}

export function sidewallMarking() {
  const map = texture(512, 512, (ctx) => {
    ctx.translate(256, 256)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 20px sans-serif'
    function lettering(text, angle, radius, advance) {
      for (let i = 0; i < text.length; i++) {
        const a = angle + (i - (text.length - 1) / 2) * advance
        ctx.save()
        ctx.rotate(a)
        ctx.fillStyle = '#25231f'
        ctx.fillText(text[i], 1, -radius + 1)
        ctx.fillStyle = '#696258'
        ctx.fillText(text[i], 0, -radius - 1)
        ctx.fillStyle = '#504b43'
        ctx.fillText(text[i], 0, -radius)
        ctx.restore()
      }
    }
    lettering('EARTHMOVER', -.36, 197, .085)
    lettering('RADIAL', 2.43, 197, .079)
  })
  return new T.MeshStandardMaterial({map, alphaTest: .4, roughness: .92, polygonOffset: true, polygonOffsetFactor: -1})
}

import * as T from 'three'
import {line, ram} from './detail.js'
import {graderSurfaces} from './grader-surfaces.js'
import {graderWheels} from './grader-wheel.js'
import {vehicles,wheelSteer} from './vehicles.js'

const {blade: tool, wheels} = vehicles[4]
const sides = [-1, 1]
const rear = (wheels.rear[0] + wheels.rear[1]) / 2
const iron = 0x383c3d, black = 0x171b1c
const steel = 0x919592
const chrome = 0xc9cdcb, hose = 0x1b1e21, red = 0xbe2c19
const lamp = new T.MeshBasicMaterial({color: 0xfff3d9})
const signal = new T.MeshBasicMaterial({color: 0xff8a15})

function marking(label) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#181a1b'
  ctx.fillRect(0, 0, 256, 128)
  ctx.fillStyle = '#f9f6ec'
  ctx.textAlign = 'center'
  ctx.font = '900 99px Arial'
  ctx.fillText(label, 128, 99, 222)
  if (label === 'CAT') {
    ctx.fillStyle = '#ffbf22'
    ctx.beginPath()
    ctx.moveTo(85, 109)
    ctx.lineTo(133, 69)
    ctx.lineTo(181, 109)
    ctx.fill()
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshStandardMaterial({map, roughness: .56})
}

function grilleMat() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#1c1e1d'
  ctx.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 28; i++) for (let j = 0; j < 18; j++) {
    const x = j * 14 + 2, y = i * 9 + 2
    ctx.fillStyle = '#8d9088'
    ctx.fillRect(x, y, 11, 6)
    ctx.fillStyle = '#101211'
    ctx.fillRect(x, y + 1, 11, 4)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(1.6, 1.4)
  return new T.MeshStandardMaterial({map, color: 0xb0b2aa, roughness: .42, metalness: .38})
}

export function buildGrader(root, kit) {
  const {group, part, box, cyl, beam, batch, cabin, beacon} = kit
  const data = root.userData
  const materials = graderSurfaces()
  const {gold, amber, lens, cloth, screen} = materials
  data.updateScreen = materials.updateScreen
  const glass = new T.MeshPhysicalMaterial({
    color: 0x779598, envMap: materials.reflection, envMapIntensity: .72,
    metalness: .16, roughness: .15, opacity: .31, clearcoat: .65,
    transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true
  })
  const bolt = (p, x, y, z, r = .028, axis = 'x') => cyl(p, steel, x, y, z, r, r * .8, axis, 6)
  function profile(parent, material, x, width, outline, bevel = .018) {
    const shape = new T.Shape(outline.map(([z, y]) => new T.Vector2(-z, y)))
    const geometry = new T.ExtrudeGeometry(shape, {
      depth: width - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel,
      bevelThickness: bevel, bevelSegments: 2, steps: 1
    })
    geometry.translate(0, 0, bevel - width / 2)
    geometry.rotateY(Math.PI / 2)
    return part(parent, geometry, material, x, 0, 0)
  }
  function workLight(parent, x, y, z, direction) {
    box(parent, black, x, y, z, .296, .159, .143, .024)
    box(parent, iron, x, y, z + direction * .068, .258, .125, .033, .018)
    for (const dx of [-.059, .059]) {
      box(parent, lens, x + dx, y, z + direction * .088, .102, .086, .022, .009)
    }
    box(parent, iron, x, y - .085, z, .117, .045, .081, .01)
  }
  function marker(parent, x, y, z, color, axis = 'z') {
    cyl(parent, color, x, y, z, .028, .046, axis, 10)
  }
  const hoseMat = new T.MeshStandardMaterial({color: hose, roughness: .7})
  const forward = new T.Vector3(0, 0, 1)
  function movingLink(from, start, to, end, width, height) {
    const link = box(root, gold, 0, 0, 0, width, height, 1, .018)
    link.userData.dynamic = true
    const a = new T.Vector3(...start), b = new T.Vector3(...end)
    const base = new T.Vector3(), tip = new T.Vector3()
    data.hydraulics.push(() => {
      root.worldToLocal(from.localToWorld(base.copy(a)))
      root.worldToLocal(to.localToWorld(tip.copy(b)))
      link.position.copy(base).lerp(tip, .5)
      link.scale.z = base.distanceTo(tip)
      link.quaternion.setFromUnitVectors(forward, tip.sub(base).normalize())
    })
  }
  function flexibleHose(from, start, to, end, radius, loop) {
    const sections = 16, facets = 6
    const a = new T.Vector3(...start), b = new T.Vector3(...end)
    const curve = new T.CubicBezierCurve3()
    const droop = new T.Vector3(...loop)
    const geometry = new T.TubeGeometry(new T.LineCurve3(a, b), sections, radius, facets)
    const mesh = part(root, geometry, hoseMat, 0, 0, 0)
    mesh.userData.dynamic = true
    const {position, normal} = geometry.attributes
    position.setUsage(T.DynamicDrawUsage)
    normal.setUsage(T.DynamicDrawUsage)
    const point = new T.Vector3(), tangent = new T.Vector3(), axis = new T.Vector3(1, 0, 0)
    const u = new T.Vector3(), v = new T.Vector3(), radial = new T.Vector3()
    data.hydraulics.push(() => {
      root.worldToLocal(from.localToWorld(curve.v0.copy(a)))
      root.worldToLocal(to.localToWorld(curve.v3.copy(b)))
      curve.v1.copy(curve.v0).lerp(curve.v3, .28).add(droop)
      curve.v2.copy(curve.v3).lerp(curve.v0, .28).add(droop)
      for (let i = 0; i <= sections; i++) {
        const t = i / sections
        curve.getPoint(t, point)
        curve.getTangent(t, tangent)
        u.crossVectors(tangent, axis).normalize()
        v.crossVectors(tangent, u)
        for (let j = 0; j <= facets; j++) {
          const angle = j * 2 * Math.PI / facets, index = i * (facets + 1) + j
          radial.copy(u).multiplyScalar(-Math.cos(angle)).addScaledVector(v, Math.sin(angle))
          position.setXYZ(index, point.x + radius * radial.x, point.y + radius * radial.y, point.z + radius * radial.z)
          normal.setXYZ(index, radial.x, radial.y, radial.z)
        }
      }
      position.needsUpdate = normal.needsUpdate = true
      geometry.computeBoundingSphere()
    })
  }

  // The narrow gooseneck leaves the circle and moldboard visible between axles.
  profile(root, gold, 0, .51, [
    [-4.76, 1.18], [-4.25, 1.32], [-3.6, 1.52], [-3.11, 1.68], [-1.22, 1.69],
    [-.81, 1.53], [-.36, 1.04], [.32, .9], [.46, 1.3], [-.49, 1.9],
    [-1.2, 2.12], [-3.12, 2.09], [-3.66, 1.92], [-4.67, 1.58]
  ], .035)
  profile(root, black, 0, .54, [
    [-3.13, 1.92], [-1.25, 1.95], [-.61, 1.72], [-.48, 1.86], [-1.18, 2.12], [-3.07, 2.1]
  ])
  box(root, gold, 0, 1.024, -4.62, .72, 1.24, .44, .05)
  box(root, amber, 0, .83, -4.82, .54, .64, .09, .026)
  box(root, iron, 0, .62, -4.96, .46, .28, .2, .02)
  for (const x of [-.13, .13]) box(root, iron, x, .7, -5.0, .055, .62, .16, .01)
  cyl(root, steel, 0, .7, -5.0, .038, .58, 'y', 10)
  cyl(root, iron, 0, 1.02, -5.0, .055, .04)
  cyl(root, iron, 0, .4, -5.0, .055, .04)
  cyl(root, steel, 0, .49, -5.08, .055, .1, 'z', 12)
  cyl(root, iron, 0, .49, -5.14, .07, .04, 'z', 10)
  for (const x of [-.22, .22]) {
    box(root, iron, x, 1.12, -4.72, .05, .18, .12, .008)
    cyl(root, steel, x, 1.02, -4.78, .02, .08, 'z', 8)
  }
  // Service tread on the sloping frame and under-frame mounts for the hose run.
  for (const [front, back, top, end] of [[-4.48, -3.74, 1.68, 1.935], [-3.62, -3.13, 1.962, 2.114],
    [-3.04, -2.45, 2.126, 2.134]]) {
    const length = Math.hypot(back - front, end - top)
    const pad = group(root, 0, (top + end) / 2, (front + back) / 2)
    pad.rotation.x = -Math.atan2(end - top, back - front)
    box(pad, black, 0, 0, 0, .404, .036, length, .008)
    for (let i = 1; i < 7; i++) {
      box(pad, iron, 0, .023, length * (i / 7 - .5), .352, .015, .034, .003)
    }
    batch(pad)
  }
  box(root, iron, .22, 1.92, -2.55, .07, .035, 2.35, .006)
  box(root, iron, -.22, 1.92, -2.55, .07, .035, 2.35, .006)
  for (const side of sides) for (const [z, y] of [[-4.16, 1.40], [-3.66, 1.56], [-3.08, 1.7], [-2.46, 1.71]]) {
    box(root, iron, side * .252, y, z, .06, .107, .087, .01)
    bolt(root, side * .291, y + .021, z, .012)
  }
  box(root, iron, 0, 2.18, -1.92, .56, .2, .72, .02)
  box(root, black, 0, 2.3, -1.92, .54, .08, .68, .012)
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) * .058
    box(root, iron, x, 2.34, -1.92, .05, .1, .3, .008)
    cyl(root, chrome, x, 2.42, -1.92, .012, .035)
    cyl(root, black, x, 2.22, -1.72, .01, .1, 'z')
    cyl(root, hose, x, 2.22, -1.62, .009, .08, 'z')
  }
  for (const x of [-.28, .28]) {
    cyl(root, chrome, x, 2.28, -2.22, .016, .05, 'z')
    cyl(root, hose, x, 2.28, -2.32, .012, .08, 'z')
  }
  // Articulation hinge between gooseneck and rear frame.
  cyl(root, iron, 0, 1.08, .28, .21, .36, 'y', 20)
  cyl(root, steel, 0, 1.08, .28, .14, .4, 'y', 16)
  box(root, gold, 0, 1.18, .28, .78, .26, .48, .03)
  for (const z of [.12, .44]) bolt(root, 0, 1.32, z, .036, 'y')
  box(root, iron, 0, .92, .28, .7, .12, .36, .02)
  for (const side of sides) {
    cyl(root, gold, side * .5, 1.14, .08, .06, .58, 'z', 12)
    cyl(root, steel, side * .5, 1.14, .5, .038, .4, 'z', 10)
    cyl(root, iron, side * .5, 1.14, -.24, .078, .1, 'z', 10)
    cyl(root, iron, side * .5, 1.14, .74, .078, .1, 'z', 10)
    bolt(root, side * .5, 1.24, -.24, .03, 'y')
    bolt(root, side * .5, 1.24, .74, .03, 'y')
    box(root, iron, side * .5, 1.14, -.24, .14, .12, .12, .016)
    box(root, iron, side * .5, 1.14, .74, .14, .12, .12, .016)
  }
  box(root, iron, 0, .7, 1.08, .88, .4, .9, .04)
  box(root, amber, 0, .7, 1.08, .8, .34, .82, .03)
  cyl(root, iron, 0, .5, 1.55, .15, .24, 'z', 12)
  cyl(root, steel, 0, .5, 2.05, .05, .8, 'z', 8)
  cyl(root, iron, 0, .5, 2.45, .075, .07, 'z', 10)

  // The beam rocks with terrain. Each steering knuckle has its own camber.
  const frontAxle = group(root, 0, wheels.radius, wheels.front)
  data.frontAxle = frontAxle
  cyl(frontAxle, iron, 0, 0, 0, .135, 1.94, 'x')
  box(frontAxle, gold, 0, .05, 0, 1.68, .246, .285, .035)
  box(frontAxle, iron, 0, .16, 0, 1.7, .04, .34, .008)
  box(frontAxle, iron, 0, -.08, 0, 1.7, .04, .3, .008)
  cyl(frontAxle, steel, 0, .22, 0, .16, .43, 'z')
  box(frontAxle, iron, 0, -.08, .16, 1.52, .08, .12, .012)
  cyl(frontAxle, iron, 0, -.04, .2, .026, 1.42, 'x', 8)
  for (const side of sides) {
    cyl(frontAxle, iron, side * .72, .02, 0, .11, .22, 'x', 12)
    box(frontAxle, gold, side * .72, .12, 0, .2, .32, .24, .02)
    cyl(frontAxle, steel, side * .72, .28, 0, .038, .38, 'y', 10)
    box(frontAxle, gold, side * .9, .18, 0, .12, .16, .28, .02)
    box(frontAxle, iron, side * .58, .02, .16, .24, .07, .1, .01)
    cyl(frontAxle, iron, side * .78, 0, 0, .13, .1, 'x', 12)
    ram(root, root, [side * .24, 1.5, wheels.front + .38], frontAxle, [side * .82, .16, .06], .042)
    line(root, [[side * .14, 1.62, wheels.front + .55], [side * .18, 1.28, wheels.front + .32],
      [side * .22, .92, wheels.front + .18], [side * .28, .58, wheels.front + .08]], .012, hose)
  }
  box(root, iron, 0, .97, 2.12, 1.68, .51, 3.78, .063)

  const engineBody = [
    [1.01, 1.33], [3.95, 1.3], [4.06, 1.63], [3.98, 2.0],
    [3.74, 2.2], [2.78, 2.39], [1.16, 2.43], [1.01, 2.31]
  ]
  profile(root, gold, 0, 1.53, engineBody, .036)
  profile(root, black, 0, 1.55, [
    [1.02, 2.07], [2.13, 2.04], [2.49, 2.34], [2.34, 2.39], [1.15, 2.43], [1.02, 2.28]
  ], .019)
  box(root, black, 0, 1.72, 4.015, 1.33, .61, .145, .035)
  const grille = part(root, new T.PlaneGeometry(1.26, .58), grilleMat(), 0, 1.7, 4.092)
  grille.rotation.x = -.12
  for (let i = 0; i < 16; i++) {
    box(root, iron, 0, 1.4 + i * .038, 4.088, 1.3, .014, .042).rotation.x = .18
  }
  box(root, amber, 0, 1.17, 4.15, 1.68, .28, .28, .04)
  box(root, gold, 0, .88, 4.22, 1.72, .38, .22, .035)
  box(root, iron, 0, .72, 4.32, 1.52, .16, .1, .02)
  box(root, iron, 0, 1.55, 3.92, 1.18, .08, .12, .016)
  cyl(root, black, 0, 1.55, 3.82, .42, .06, 'z', 20)
  cyl(root, iron, 0, 1.55, 3.8, .1, .05, 'z', 12)
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI / 3.5
    box(root, iron, Math.sin(a) * .2, 1.55 + Math.cos(a) * .2, 3.81, .07, .28, .018).rotation.z = a
  }
  for (let i = 0; i < 6; i++) {
    box(root, iron, (i - 2.5) * .09, 1.55, 3.775, .012, .14, .02)
  }
  // Insulated stack, heat shield rings and a rain bend.
  cyl(root, iron, .54, 2.56, 1.37, .122, .45)
  cyl(root, black, .54, 2.62, 1.37, .148, .28)
  for (const y of [2.42, 2.58, 2.74]) cyl(root, steel, .54, y, 1.37, .162, .028)
  line(root, [[.54, 2.66, 1.37], [.54, 2.94, 1.37], [.55, 3.09, 1.45], [.55, 3.13, 1.5]], .073, black)
  cyl(root, iron, .55, 3.13, 1.58, .09, .05, 'z')
  cyl(root, black, .55, 3.13, 1.64, .11, .04, 'z')
  cyl(root, black, -.46, 2.48, 1.48, .161, .112)
  cyl(root, iron, -.46, 2.55, 1.48, .13, .047)
  cyl(root, steel, -.46, 2.62, 1.48, .18, .04)
  cyl(root, black, -.46, 2.68, 1.48, .09, .06)
  box(root, iron, .02, 2.46, 1.42, .22, .05, .18, .01)
  // Filler necks follow the sloping deck. The rubber collar overlaps the hood cutout.
  for (const [x, z, y, color] of [[.42, 3.55, 2.233, chrome], [-.38, 3.52, 2.239, red]]) {
    cyl(root, black, x, y, z, .074, .034, 'y', 20).rotation.x = .18
    cyl(root, iron, x, y + .021, z, .051, .042, 'y', 16)
    cyl(root, color, x, y + .046, z, .059, .029, 'y', 14)
  }
  box(root, black, .72, 1.42, 3.92, .18, .22, .32, .02)
  box(root, amber, .72, 1.42, 3.92, .16, .18, .28, .016)
  box(root, iron, .72, 1.52, 3.78, .04, .04, .06, .006)
  // Fuel tank on the left, hydraulic tank with sight glass on the right — both sit on the rear deck.
  box(root, gold, -.896, 1.9, 3.22, .27, .34, .87, .04)
  box(root, amber, -.898, 1.743, 3.22, .293, .066, .883, .017)
  cyl(root, chrome, -.912, 2.088, 2.885, .045, .053, 'y', 12)
  box(root, black, -.913, 1.787, 3.628, .13, .065, .088, .012)
  box(root, gold, .896, 1.92, 3.12, .28, .38, .79, .04)
  box(root, amber, .896, 1.756, 3.12, .293, .066, .805, .017)
  box(root, black, 1.041, 1.918, 3.344, .019, .222, .056, .01)
  box(root, 0x617971, 1.053, 1.921, 3.344, .009, .173, .022, .004)
  box(root, 0x886429, 1.059, 1.887, 3.344, .006, .093, .015)
  cyl(root, chrome, .915, 2.131, 2.82, .043, .048, 'y', 14)
  for (const side of sides) for (const z of [2.99, 3.43]) {
    box(root, iron, side * .899, 1.748, z, .34, .041, .058, .009)
    bolt(root, side * 1.053, 1.773, z, .012, 'y')
  }
  box(root, black, -.88, .95, 3.88, .3, .26, .38, .022)
  box(root, iron, -.88, .95, 3.88, .26, .2, .32, .016)
  for (const z of [3.76, 4.0]) cyl(root, red, -.88, 1.1, z, .018, .03)
  const modelBadge = marking('140'), brandBadge = marking('CAT')
  const ventMesh = grilleMat()
  for (const side of sides) {
    const badge = part(root, new T.PlaneGeometry(.51, .245), modelBadge, side * .282, 1.943, -2.35)
    badge.rotation.y = side * Math.PI / 2
    const brand = part(root, new T.PlaneGeometry(.68, .278), brandBadge, side * .795, 2.228, 1.66)
    brand.rotation.y = side * Math.PI / 2
    box(root, iron, side * .767, 1.789, 2.125, .025, .48, 1.49, .022)
    box(root, gold, side * .786, 1.789, 2.125, .027, .448, 1.458, .02)
    for (const y of [1.617, 1.965]) {
      box(root, amber, side * .806, y, 2.79, .034, .065, .119, .006)
      cyl(root, steel, side * .825, y, 2.786, .015, .116, 'z', 8)
    }
    box(root, black, side * .802, 1.916, 1.589, .021, .068, .155, .012)
    box(root, iron, side * .82, 1.916, 1.589, .023, .030, .114, .008)
    box(root, iron, side * .772, 1.901, 3.416, .026, .462, .894, .022)
    const vent = part(root, new T.PlaneGeometry(.835, .403), ventMesh, side * .789, 1.902, 3.416)
    vent.rotation.y = side * Math.PI / 2
    for (let j = 0; j < 12; j++) {
      box(root, amber, side * .799, 1.904, 3.017 + j * .0725, .033, .405, .022, .005)
        .rotation.y = side * -.28
    }
    for (const z of [2.999, 3.824]) for (const y of [1.701, 2.101]) {
      bolt(root, side * .814, y, z, .012)
    }
    const bogie = group(root, side * wheels.x, wheels.radius, rear)
    bogie.rotation.z = side * .04
    data.tandems.push(bogie)
    box(bogie, amber, side * (.632 - wheels.x), .75 - wheels.radius, 0, .42, .5, 2.18, .073)
    cyl(bogie, iron, side * (.838 - wheels.x), .75 - wheels.radius, 0, .198, .089, 'x')
    bolt(bogie, side * (.894 - wheels.x), .75 - wheels.radius, 0, .083)
    box(bogie, iron, side * (.7 - wheels.x), .52 - wheels.radius, 0, .16, .18, 1.72, .02)
    cyl(bogie, iron, side * (.48 - wheels.x), .18, 0, .13, .22, 'x', 12)
    box(bogie, black, side * (.48 - wheels.x), .18, 0, .08, .16, .16, .012)
    for (const z of [-.55, 0, .55]) {
      box(bogie, iron, side * (.84 - wheels.x), .03, z, .03, .24, .32, .008)
      for (const dy of [-.08, .08]) for (const dz of [-.1, .1]) {
        bolt(bogie, side * (.86 - wheels.x), .03 + dy, z + dz, .016)
      }
    }
    for (const z of wheels.rear.map(z => z - rear)) {
      cyl(bogie, iron, 0, 0, z, .16, .12, 'x', 12)
    }
    box(root, gold, side * .968, 1.702, rear + .046, .587, .076, 3.105, .027)
    box(root, iron, side * 1.256, 1.665, rear + .046, .043, .076, 3.066, .013)
    for (const z of [1.39, 2.1, 3.52]) {
      box(root, amber, side * .85, 1.616, z, .35, .117, .109, .02)
      bolt(root, side * .921, 1.746, z, .014, 'y')
    }
    box(root, black, side * .974, 1.458, 3.724, .566, .413, .078, .019).rotation.x = -.12
    box(root, amber, side * .714, 1.413, 4.201, .279, .194, .141, .025)
    box(root, black, side * .714, 1.413, 4.269, .262, .173, .062, .021)
    box(root, red, side * .716, 1.454, 4.305, .205, .066, .026, .01)
    box(root, signal, side * .716, 1.38, 4.305, .205, .049, .026, .009)
    workLight(root, side * .64, 1.632, 4.135, 1)
    box(root, iron, side * 1.08, .92, 3.55, .22, .16, .38, .02)
    box(root, gold, side * 1.08, .92, 3.55, .18, .12, .32, .016)
    cyl(root, chrome, side * 1.08, 1.02, 3.42, .028, .04)

    const x = side * 1.012
    for (let i = 0; i < 4; i++) {
      box(root, iron, x, .52 + i * .22, .13, .355, .054, .445, .018)
      box(root, steel, x, .548 + i * .22, -.072, .343, .02, .034, .005)
    }
    for (const z of [-.103, .36]) {
      beam(root, black, [x, .52, z], [x, 1.37, z], .033)
      line(root, [[x, 1.32, z], [x + side * .05, 1.5, z], [x, 1.72, z], [side * .89, 1.91, z]], .026)
    }
    beam(root, black, [x, .52, -.1], [x, .52, .36], .028)
    beam(root, iron, [side * .3, 1.62, -4.37], [side * .66, 1.58, -4.35], .045)
    workLight(root, side * .65, 1.59, -4.42, -1)
    box(root, signal, side * .814, 1.596, -4.47, .049, .095, .071, .008)
    marker(root, side * .368, 1.38, -4.72, lamp, 'x')
    for (const z of [-4.53, -3.55, -.74, 4.05]) bolt(root, side * .333, 1.26, z, .04)
    line(root, [[side * .18, 2.12, -3.2], [side * .22, 2.08, -2.4],
      [side * .26, 2.14, -1.7], [side * .22, 2.18, -1.1]], .016, hose)
  }

  const cab = cabin(root, 1.29, .33, 1.72, 1.63, gold, true)
  function glaze(geometry, x, y, z) {
    const pane = part(cab, geometry, glass, x, y, z)
    pane.userData.dynamic = true
    pane.castShadow = false
    return pane
  }
  function sideWindow(outline, x) {
    const shape = new T.Shape(outline.map(([z, y]) => new T.Vector2(-z, y)))
    glaze(new T.ShapeGeometry(shape).rotateY(Math.PI / 2), x, 0, 0)
    for (let i = 0; i < outline.length; i++) {
      const [z0, y0] = outline[i], [z1, y1] = outline[(i + 1) % outline.length]
      beam(cab, black, [x, y0, z0], [x, y1, z1], .016)
    }
  }
  const cabSection = [[-.82, .15], [-.92, 1.71], [.86, 1.71], [.77, .15]]
  for (const side of sides) {
    const x = side * .856
    const front = [[-.77, .38], [-.855, 1.634], [.15, 1.634], [.15, .38]]
    const back = [[.24, .38], [.24, 1.634], [.794, 1.634], [.714, .38]]
    sideWindow(front, x)
    sideWindow(back, x)
    for (let j = 0; j < cabSection.length; j++) {
      const [z0, y0] = cabSection[j], [z1, y1] = cabSection[(j + 1) % cabSection.length]
      box(cab, black, x, (y0 + y1) / 2, (z0 + z1) / 2, .123,
        Math.hypot(y0 - y1, z0 - z1) + .061, .113, .018).rotation.x = Math.atan2(z1 - z0, y1 - y0)
    }
    box(cab, black, x, 1.0, .199, .085, 1.35, .092, .01)
    box(cab, iron, x, .335, -.011, .102, .129, 1.625, .015)
    box(cab, black, side * .897, .651, -.62, .044, .218, .103, .016)
    line(cab, [[side * .906, .568, -.624], [side * .942, .594, -.632],
      [side * .942, .717, -.632], [side * .909, .742, -.625]], .014)
    for (const y of [.498, 1.348]) box(cab, iron, side * .902, y, .185, .052, .105, .096, .011)
    box(cab, iron, side * .865, 1.573, -.826, .113, .106, .089, .014)
    line(cab, [[side * .892, 1.57, -.846], [side * 1.177, 1.55, -.99],
      [side * 1.191, 1.455, -.991], [side * 1.191, 1.267, -.991]], .022)
    box(cab, black, side * 1.179, 1.281, -.991, .186, .324, .081, .034).rotation.y = side * -.15
    box(cab, chrome, side * 1.176, 1.284, -.948, .143, .277, .016, .017).rotation.y = side * -.15
    workLight(cab, side * .657, 1.735, -.986, -1)
    workLight(cab, side * .657, 1.725, .91, 1)
    box(cab, black, side * .92, 1.72, -.12, .12, .06, .22, .01)
    box(cab, lamp, side * .92, 1.72, -.12, .08, .035, .16, .006)
    beam(cab, black, [side * .88, .42, -.82], [side * .88, 1.55, -.88], .018)
    box(cab, iron, side * .89, .92, -.02, .05, .08, .12, .008)
    cyl(cab, steel, side * .92, .92, -.02, .016, .06)
  }
  glaze(new T.PlaneGeometry(1.619, 1.34), 0, .996, -.875).rotation.x = -.062
  glaze(new T.PlaneGeometry(1.619, 1.34), 0, .996, .817).rotation.x = .057
  box(cab, black, 0, .336, -.824, 1.627, .129, .097, .016)
  box(cab, black, 0, .336, .772, 1.627, .129, .097, .016)
  for (const x of [-.472, .269]) {
    cyl(cab, iron, x, .405, -.85, .031, .035, 'z', 12)
    beam(cab, iron, [x, .405, -.86], [x + .233, 1.002, -.9], .012)
    beam(cab, black, [x + .12, .714, -.903], [x + .307, 1.233, -.933], .015)
    beam(cab, black, [x + .021, .409, -.86], [x + .21, .928, -.897], .008)
  }
  box(cab, black, 0, 1.742, -.027, 1.97, .159, 1.957, .043)
  box(cab, gold, 0, 1.829, -.027, 1.98, .107, 1.976, .048)
  box(cab, iron, 0, 1.894, .079, 1.38, .039, 1.215, .021)
  box(cab, black, .42, 1.93, .12, .62, .08, .72, .016)
  box(cab, iron, .42, 1.98, .12, .54, .04, .64, .01)
  for (let i = 0; i < 5; i++) box(cab, steel, .22 + i * .1, 1.985, .12, .012, .012, .5)
  cyl(cab, black, .92, 2.02, .55, .012, .42)
  cyl(cab, iron, .92, 2.24, .55, .018, .04)
  cyl(cab, black, .78, 2.0, -.35, .01, .28)
  cyl(cab, iron, .78, 2.15, -.35, .014, .03)
  box(cab, black, -.22, 2.0, -.15, .12, .04, .12, .008)
  cyl(cab, 0xe8e4d8, -.22, 2.04, -.15, .045, .03)
  cyl(cab, black, -.57, 1.903, .485, .112, .046)
  cyl(cab, signal, -.57, 2.001, .485, .087, .156)
  cyl(cab, amber, -.57, 2.083, .485, .093, .027)
  beacon(cab, -.57, 1.997, .485)
  data.beacon.scale.set(.74, .65, .74)
  for (const x of [-.46, 0, .46]) workLight(cab, x, 1.78, -.98, -1)
  box(cab, black, 0, 1.68, -.92, 1.42, .05, .08, .01)
  // The right side console sits below the side glass at the driver's elbow.
  box(cab, iron, .578, .458, -.083, .272, .253, .6, .039)
  box(cab, black, .578, .588, -.083, .262, .067, .578, .024)
  for (const [i, color] of [0xbf3220, 0xb9a382, 0x615e56, 0x555548].entries()) {
    box(cab, color, .602, .631, -.303 + i * .058, .047, .027, .031, .007)
  }
  const terminal = group(cab, .525, .992, -.482)
  terminal.rotation.set(-.18, -.21, 0)
  beam(cab, iron, [.63, .3, -.647], [.55, .943, -.51], .033)
  box(terminal, black, 0, 0, 0, .302, .233, .081, .025)
  part(terminal, new T.PlaneGeometry(.245, .17), screen, -.008, .015, .044)
  for (const x of [-.086, -.03, .026, .082]) cyl(terminal, steel, x, -.09, .044, .009, .011, 'z', 8)
  batch(terminal)
  box(cab, cloth, 0, .496, .149, .472, .071, .526, .055)
  box(cab, cloth, 0, .79, .29, .471, .556, .083, .04).rotation.x = .10
  box(cab, cloth, 0, 1.221, .31, .315, .184, .082, .034).rotation.x = .10
  for (const side of sides) {
    box(cab, black, side * .243, .51, .152, .085, .083, .539, .036)
    box(cab, black, side * .245, .798, .341, .103, .56, .181, .042).rotation.x = .10
    const pedal = group(cab, side * .219, .297, -.59)
    pedal.rotation.x = -.47
    box(pedal, iron, 0, 0, 0, .092, .04, .147, .01)
    for (const z of [-.045, -.016, .013, .043]) box(pedal, black, 0, .023, z, .074, .008, .013, .002)
    batch(pedal)
  }
  box(cab, red, -.82, .55, .55, .08, .22, .08, .012)
  box(cab, iron, -.82, .55, .55, .06, .18, .06, .008)
  cyl(cab, chrome, -.82, .68, .55, .018, .03)
  batch(cab)

  const wheelModels = graderWheels(wheels, materials, kit)
  for (const [index, side] of sides.entries()) for (const z of [wheels.front, ...wheels.rear]) {
    const front = z === wheels.front
    const parent = front ? frontAxle : data.tandems[index]
    const hub = group(parent, front ? side * wheels.x : 0, 0, front ? 0 : z - rear)
    const spin = wheelModels[index].clone()
    hub.add(spin)
    const {radius: r} = wheels
    data.wheels.push({hub, r, x: side * wheels.x, z})
    data.treads.push((travel, p) => {
      if (front) hub.rotation.y = wheelSteer(wheels,side,p.steer??0)
      spin.rotation.x = -((front ? p.rolled ?? 0 : travel) + side * wheels.x * p.a) / r
    })
    if (front) {
      ram(root, frontAxle, [side * .32, .04, .16], hub, [0, .02, .14], .034)
      box(hub, iron, side * -.06, .02, .12, .14, .1, .18, .016)
      box(hub, iron, 0, -.03, .16, .08, .06, .2, .01)
      cyl(hub, steel, 0, .08, 0, .05, .08, 'x', 10)
      const arc = Array.from({length: 25}, (_, i) => -.69 + i * .06)
      const fender = (inner, outer) => [
        ...arc.map(a => [Math.sin(a) * inner, Math.cos(a) * inner]),
        ...arc.toReversed().map(a => [Math.sin(a) * outer, Math.cos(a) * outer])
      ]
      profile(hub, gold, 0, .547, fender(r + .071, r + .112), .011)
      profile(hub, black, side * .261, .043, fender(r + .051, r + .123), .008)
      for (const z of [-.283, .283]) {
        beam(hub, iron, [-side * .127, .06, z * .42], [-side * .261, r + .014, z], .024)
        bolt(hub, -side * .275, r + .04, z, .023)
      }
      box(hub, black, 0, .479, .591, .483, .274, .037, .016).rotation.x = -.35
      batch(hub)
    }
  }
  const frontHubs = data.wheels.filter(w => w.z === wheels.front)
  data.frontHubs = frontHubs.map(w => w.hub)
  for (const hub of data.frontHubs) hub.rotation.order = 'YXZ'
  if (frontHubs.length === 2) {
    ram(root, frontHubs[0].hub, [0, -.03, .18], frontHubs[1].hub, [0, -.03, .18], .022)
  }
  batch(frontAxle)
  for (const bogie of data.tandems) batch(bogie)

  // Circle turns and lifts under the drawbar; the moldboard tips and shifts on it.
  const circle = group(root, 0, tool.lift, tool.z)
  const drawbar = group(root, 0, tool.lift, tool.z)
  const board = group(circle, 0, 0, 0)
  circle.rotation.y = tool.angle
  const width = tool.halfWidth * 2
  const curve = t => .28 * Math.sin(Math.PI * t) + .028 * t
  const mold = []
  for (let i = 0; i <= 12; i++) {
    const t = i / 12
    mold.push([curve(t) + .045, .09 + .51 * t])
  }
  mold.push([curve(1) + .2, .63], [curve(1) + .22, .57])
  for (let i = 12; i >= 0; i--) {
    const t = i / 12
    mold.push([curve(t) + .092 + .042 * Math.sin(Math.PI * t), .09 + .51 * t])
  }
  mold.push([curve(0) + .1, .03], [curve(0) - .02, .03])
  profile(board, amber, 0, width - .05, mold, .01)
  const geometry = new T.PlaneGeometry(width, .51, 12, 18)
  const {position, uv} = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const t = uv.getY(i)
    position.setY(i, .09 + .51 * t)
    position.setZ(i, curve(t))
  }
  geometry.computeVertexNormals()
  part(board, geometry, materials.steel, 0, 0, 0)
  for (let i = 0; i < 13; i++) {
    const x = (i - 6) * .282
    box(board, materials.bevel, x, .041, .005, .277, .082, .084, .008).rotation.x = -.15
    for (const y of [.029, .061]) {
      cyl(board, iron, x, y, -.038, .016, .009, 'z', 12)
      bolt(board, x, y, -.045, .011, 'z')
    }
  }
  box(board, gold, 0, .637, .086, width, .068, .132, .014)
  box(board, amber, 0, .344, .423, 3.23, .142, .192, .023)
  for (const y of [.26, .5]) {
    box(board, steel, 0, y, .44, width * .58, .055, .08, .008)
    box(board, iron, 0, y, .44, width * .56, .03, .05, .004)
  }
  for (let i = -5; i <= 5; i++) {
    box(board, iron, i * .3, .38, .391, .045, .4, .12, .008)
  }
  for (const side of sides) {
    profile(board, amber, side * 1.02, .12,
      [[.23, .23], [.31, .68], [.44, .75], [.55, .704], [.42, .268]])
    cyl(board, iron, side * 1.02, .668, .455, .083, .18, 'x')
    profile(board, gold, side * (tool.halfWidth - .03), .06,
      [[.01, .02], [.22, .1], [.338, .31], [.254, .499], [.037, .609], [.03, .486],
        [.221, .33], [.213, .19]])
    profile(board, steel, side * (tool.halfWidth - .02), .09,
      [[-.04, -.02], [.1, -.02], [.14, .2], [.04, .24], [-.04, .1]], .006)
    box(board, steel, side * (tool.halfWidth - .02), .12, -.02, .08, .22, .1, .01)
    box(circle, iron, side * .55, .5, .46, .18, .3, .262, .02)
    box(circle, steel, side * .55, .5, .46, .08, .18, .25, .01)
    for (const z of [.369, .551]) bolt(circle, side * .55, .65, z, .02, 'y')
  }
  const ringOutline = [[.585, .669], [.585, .744], [.615, .775], [.796, .775], [.816, .751],
    [.816, .677], [.796, .655], [.6, .655], [.585, .669]]
  part(circle, new T.LatheGeometry(ringOutline.map(([r, y]) => new T.Vector2(r, y)), 64), amber, 0, 0, 0)
  part(circle, new T.TorusGeometry(.788, .025, 8, 64), iron, 0, .781, 0).rotation.x = Math.PI / 2
  cyl(circle, black, 0, .725, 0, .23, .153, 'y', 24)
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4
    box(circle, amber, .394 * Math.sin(a), .712, .394 * Math.cos(a), .14, .093, .436, .017).rotation.y = a
    bolt(circle, .724 * Math.sin(a), .788, .724 * Math.cos(a), .028, 'y')
  }
  for (let i = 0; i < 48; i++) {
    const a = i * Math.PI / 24
    box(circle, amber, .828 * Math.sin(a), .712, .828 * Math.cos(a), .069, .112, .095, .01).rotation.y = a
  }
  box(drawbar, gold, 0, .9, .08, 1.78, .18, .48, .03)
  box(drawbar, gold, 0, .92, -.5, .28, .14, 1.15, .02)
  for (const side of sides) {
    box(drawbar, gold, side * .52, .9, -.12, .2, .14, .95, .02).rotation.y = side * .34
    box(drawbar, iron, side * .58, .86, .22, .16, .16, .4, .016)
  }
  cyl(drawbar, iron, 0, .82, 0, .28, .22)
  cyl(drawbar, steel, 0, .95, 0, .16, .08)
  // Circle drive lives on the drawbar so the pinion stays put while the ring turns.
  box(drawbar, iron, .651, .922, 0, .46, .24, .349, .03)
  cyl(drawbar, gold, .851, .902, 0, .124, .208, 'y', 20)
  cyl(drawbar, black, .851, 1.013, 0, .106, .067, 'y', 16)
  cyl(drawbar, iron, .848, .804, 0, .098, .077, 'y', 14)
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    box(drawbar, iron, .857 + .096 * Math.sin(a), .803, .096 * Math.cos(a), .036, .064, .032, .005)
      .rotation.y = a
  }
  cyl(drawbar, amber, .32, 1.02, .31, .14, .22)
  cyl(drawbar, black, .32, 1.16, .31, .1, .08)
  cyl(drawbar, steel, .32, 1.22, .31, .055, .04)
  cyl(root, iron, 0, 1.36, -3.68, .11, .3, 'x', 16)
  cyl(root, steel, 0, 1.36, -3.68, .065, .34, 'x', 12)
  box(root, gold, 0, 1.42, -3.55, .42, .16, .22, .02)
  data.hydraulics.push(() => { drawbar.position.y = circle.position.y })
  ram(root, circle, [-.75, .48, .28], board, [.75, .48, .4], .032)
  for (const side of sides) {
    const end = [side * .685, .884, -.041]
    movingLink(root, [side * .18, 1.36, -3.68], drawbar, end, .2, .15)
    movingLink(root, [side * .18, 1.24, -3.68], drawbar, end, .1, .08)
    box(root, amber, side * .454, 2.05, -1.53, .62, .18, .28, .028)
    box(root, iron, side * .454, 2.05, -1.53, .28, .12, .22, .016)
    cyl(root, gold, side * .723, 2.087, -1.53, .106, .219, 'x')
    ram(root, root, [side * .73, 2.087, -1.53], drawbar, end, .078)
    ram(root, circle, [side * .55, .58, .42], board, [side * 1.02, .66, .45], .036)
    line(root, [[side * .21, 2.088, -.84], [side * .4, 2.235, -1.31],
      [side * .711, 2.232, -1.49], [side * .734, 2.045, -1.54]], .025)
    line(root, [[side * .232, 2.065, -.87], [side * .49, 2.193, -1.29],
      [side * .779, 2.185, -1.49], [side * .787, 2.016, -1.54]], .019)
  }
  for (const side of sides) {
    for (const offset of [-.032, .032]) {
      const start = [side * (.263 + offset), 2.173, -1.739]
      const end = [side * (.458 + offset), .981, .148]
      cyl(root, chrome, ...start, .022, .059, 'z', 8)
      cyl(drawbar, chrome, ...end, .022, .058, 'z', 8)
      flexibleHose(root, start, drawbar, end, .018, [side * .24, -.25, -.07])
    }
  }
  batch(board)
  batch(circle)
  batch(drawbar)
  data.blade = circle
  data.moldboard = board

  // Soil that sticks to the moldboard while a windrow is carried.
  const cling = materials.dust
  const dirtGeo = new T.PlaneGeometry(width * .92, .38, 10, 8)
  const dirtPos = dirtGeo.attributes.position, dirtUv = dirtGeo.attributes.uv
  for (let i = 0; i < dirtPos.count; i++) {
    const y = .095 + .32 * dirtUv.getY(i)
    dirtPos.setY(i, y)
    dirtPos.setZ(i, curve((y - .09) / .51) - .009)
  }
  dirtGeo.computeVertexNormals()
  const dirt = part(board, dirtGeo, cling, 0, 0, 0)
  dirt.userData.dynamic = true
  dirt.castShadow = false
  dirt.visible = false
  data.dirt = dirt
  data.dirtMat = cling

  // Rear scarifier: rams lower the beam so the teeth can break pack behind the tandems.
  const ripper = group(root, 0, 0, 0)
  box(ripper, gold, 0, .975, 4.64, 1.62, .24, .28, .031)
  box(ripper, iron, 0, .975, 4.5, 1.55, .14, .1, .012)
  box(ripper, iron, 0, .975, 4.76, 1.55, .1, .08, .01)
  for (const x of [-.72, -.36, 0, .36, .72]) {
    profile(ripper, amber, x, .108, [
      [4.51, 1.035], [4.78, 1.046], [4.94, .745], [5.058, .441],
      [4.966, .266], [4.805, .252], [4.886, .456], [4.739, .729], [4.548, .89]
    ], .01)
    profile(ripper, steel, x, .13, [[4.886, .444], [5.067, .459], [4.995, .243], [4.767, .218]], .006)
    cyl(ripper, iron, x, .967, 4.528, .06, .16, 'x')
    bolt(ripper, x, .967, 4.58, .028, 'z')
    box(ripper, iron, x, .82, 4.62, .07, .08, .1, .01)
    box(ripper, steel, x, .9, 4.7, .04, .12, .04, .006)
  }
  for (const side of sides) {
    movingLink(root, [side * .512, 1.17, 4.18], ripper, [side * .512, 1.066, 4.635], .14, .121)
    movingLink(root, [side * .512, .797, 4.291], ripper, [side * .512, .876, 4.635], .162, .146)
    for (const y of [.876, 1.066]) {
      cyl(ripper, iron, side * .512, y, 4.635, .076, .202, 'x')
      bolt(ripper, side * .624, y, 4.635, .041)
    }
    ram(root, root, [side * .532, 1.344, 4.129], ripper, [side * .54, .986, 4.766], .064)
    flexibleHose(root, [side * .548, 1.441, 4.141], ripper, [side * .588, 1.041, 4.556], .015,
      [side * .138, .023, .128])
    box(root, iron, side * .54, 1.34, 4.12, .12, .1, .14, .016)
  }
  batch(ripper)
  data.ripper = ripper
  for (const move of data.hydraulics) move()
}

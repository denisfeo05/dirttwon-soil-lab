import * as T from 'three'
import {sidewallMarking} from './grader-surfaces.js'

const tau = 2 * Math.PI
const carcassProfile = [
  [.50, -.431], [.62, -.469], [.71, -.492], [.78, -.484], [.85, -.455], [.92, -.392],
  [.95, -.29], [.965, -.15], [.97, 0],
  [.965, .15], [.95, .29], [.92, .392], [.85, .455], [.78, .484], [.71, .492], [.62, .469], [.50, .431]
]

export function graderWheels({radius: r, width: w}, materials, {group, part, cyl, batch}) {
  const {gold, amber, rubber, tread} = materials
  const label = sidewallMarking()
  const flange = 0x564f42, zinc = 0x9a988a, hub = 0x282b2b
  function lathe(profile, side = 1) {
    const points = profile.map(([radius, axial]) => new T.Vector2(radius * r, axial * w * side))
    if (side < 0) points.reverse()
    return new T.LatheGeometry(points, 56).rotateZ(-Math.PI / 2)
  }

  // One shoulder block and one centre block interlock across the crown.
  function lug(outline, height) {
    return new T.ExtrudeGeometry(new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y))), {
      depth: height, bevelEnabled: true, bevelSize: .006, bevelThickness: .005, bevelSegments: 1
    })
  }
  const mainLug = lug([[.007, -.05], [.076, -.038], [.172, .017], [.179, .061],
    [.118, .077], [.035, .035], [.004, .015]], .023)
  const shoulderLug = lug([[.145, -.012], [.189, .012], [.264, .05], [.27, .104],
    [.211, .107], [.139, .051]], .036)
  // Rotate each pair around the crown to make the opposite tread pitch.
  return [-1, 1].map(side => {
    const spin = group()
    part(spin, lathe(carcassProfile), rubber, 0, 0, 0)
    for (let i = 0; i < 30; i++) for (const row of [-1, 1]) {
      const a = (i + (row > 0 ? .50 : 0)) * tau / 30
      for (const [geometry, radius] of [[mainLug, r * .961], [shoulderLug, r * .932]]) {
        const lug = part(spin, geometry.clone(), tread, 0, Math.sin(a) * radius, Math.cos(a) * radius)
        lug.rotation.set(-a, 0, row > 0 ? 0 : Math.PI)
      }
    }

    // Deep pressed-steel dish with a raised bead seat, recessed centre and drive flange.
    const dish = [
      [.61, .437], [.605, .465], [.574, .489], [.547, .488], [.526, .467], [.521, .408],
      [.476, .365], [.415, .341], [.341, .342], [.284, .387], [.208, .411], [.02, .411]
    ]
    part(spin, lathe(dish, side), gold, 0, 0, 0)
    part(spin, lathe([[.567, .487], [.556, .522], [.522, .528], [.509, .505], [.506, .462]], side),
      amber, 0, 0, 0)
    cyl(spin, flange, 0, 0, 0, r * .51, w * .59, 'x', 36)
    cyl(spin, flange, -side * w * .423, 0, 0, r * .52, .034, 'x', 32)
    cyl(spin, amber, side * w * .427, 0, 0, r * .28, .055, 'x', 28)
    cyl(spin, hub, side * w * .496, 0, 0, r * .175, .058, 'x', 28)
    cyl(spin, flange, side * w * .55, 0, 0, r * .133, .024, 'x', 24)
    for (let i = 0; i < 12; i++) {
      const a = i * tau / 12
      const y = r * .354 * Math.sin(a), z = r * .354 * Math.cos(a)
      cyl(spin, flange, side * w * .347, y, z, .026, .025, 'x', 10)
      cyl(spin, zinc, side * w * .376, y, z, .015, .016, 'x', 6)
    }
    for (let i = 0; i < 6; i++) {
      const a = (i + .5) * tau / 6
      cyl(spin, zinc, side * w * .563, r * .121 * Math.sin(a), r * .121 * Math.cos(a),
        .009, .013, 'x', 6)
    }
    const valve = cyl(spin, hub, side * w * .449, .306, -.12, .012, .064, 'x', 8)
    valve.rotateX(.4)
    cyl(spin, zinc, side * w * .508, .315, -.12, .009, .023, 'x', 8)

    const marks = new T.RingGeometry(r * .70, r * .84, 64, 5)
    const {position, uv} = marks.attributes
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i)
      // Lettering sits on the curve of the sidewall with the same radius as the carcass.
      const distance = Math.hypot(x, y) / r
      const axial = distance < .71 ? .493 : distance < .78
        ? .493 - (distance - .71) * .1143
        : .485 - (distance - .78) * .4143
      position.setXYZ(i, x, y, axial * w)
      uv.setXY(i, .5 + x / (2 * r), .5 + y / (2 * r))
    }
    marks.rotateY(side * Math.PI / 2)
    marks.computeVertexNormals()
    const markings = part(spin, marks, label, 0, 0, 0)
    batch(spin)
    spin.children.find(mesh => mesh.material === markings.material).castShadow = false
    return spin
  })
}

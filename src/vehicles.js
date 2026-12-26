export function wheelSteer(wheels,side,steer){
  const tangent=Math.tan(steer)
  const base=(wheels.rear[0]+wheels.rear[1])/2-wheels.front
  return Math.atan(tangent/(1+side*wheels.x*tangent/base))
}

// Contact envelope of the two rows of tread blocks in grader-wheel.js.
export function tyreLift(wheels,lean){
  const c=Math.cos(lean),s=Math.abs(Math.sin(lean)),r=wheels.radius
  return Math.max(r*c+.18*s,(r*.932+.041)*c+.27*s)-r
}

// Dimensions shared by the vehicle models and the ground simulation.
export const vehicles = {
  0: {
    name: 'Бульдозер ДЗ 210',
    blade: {z: -2.95, edge: -.175, halfWidth: 2.06, wingStart: 1.48, sweep: .32, crest: 1.26, spillDepth: .72,
      lift: .17, angle: 0, swivel: .46, tilt: .13, minLift: -.32, maxLift: .93},
    // Mass in kg, power at the belts in W, forces in N, contact in metres.
    drive: {mass: 21000, inertia: 78000, power: 118000, stall: 270000, governor: 260000, forward: 3.2, reverse: 2.5,
      width: .56, length: 3.1, height: .95, brake: 3.1, steer: .78,
      // Weight the cylinders can put on the edge before the machine tips about its rear support.
      press: 59000, support: 1.55, edgeArm: 5.35},
    camera: {z: -1.55, height: 1.15, distance: 10.85}
  },
  4: {
    name: 'Автогрейдер CAT 140',
    blade: {z: -1.72, edge: 0, halfWidth: 1.85, wingStart: 1.85, sweep: 0, crest: .57, spillDepth: .33,
      lift: .22, angle: .27, swivel: .92, tilt: .22, minLift: -.20, maxLift: .79, maxShift: .85},
    scarifier: {z: 4.92, tip: .25, halfWidth: .72, lift: 0, minLift: -.52, maxLift: 0},
    drive: {mass: 18500, power: 112000, stall: 190000, governor: 220000, forward: 4, reverse: 2.5,
      width: .5, length: .5, height: 1.15, brake: 3.1, frontShare: .3, press: 87000, support: 2.15, edgeArm: 3.87},
    camera: {z: -.4, height: 1.37, distance: 13.2},
    wheels: {x: .97, front: -4.05, rear: [1.36, 2.94], radius: .72, width: .56, maxSteer: .56, maxLean: .32, maxTandem: .28}
  }
}

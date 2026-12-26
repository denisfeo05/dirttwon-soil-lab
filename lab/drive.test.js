import test from 'node:test'
import assert from 'node:assert/strict'
import {Pit} from './soil.js'
import {soilIds} from './soil-materials.js'
import {vehicles} from '../src/vehicles.js'
import {engineForce,resist,shearShare,solveBelt} from './drive.js'

const flat=()=>0
// Smooth 20 cm grid of one soil at a fixed moisture, with the tool raised.
function field(vehicle,{height=flat,wet=.35,kind='earth',soil}={}){
  const sim=new Pit(kind,3)
  sim.setVehicle(vehicle)
  sim.reset(kind,wet,3,height,.2,soil??(()=>soilIds[kind]))
  Object.assign(sim.p,{x:0,z:20,lift:.75,target:.75})
  sim.p.y=sim.height(0,20)
  return sim
}
function run(sim,steps,input){
  for(let i=0;i<steps;i++)sim.step(input)
  return sim.p
}

test('belt solution balances engine force and soil shear',()=>{
  const engine={stall:120000,power:55000,governor:120000}
  const soil={capacity:80000,length:3.1,shearK:.08}
  for(const ground of [-1,0,.4,2])for(const command of [-2,1,3]){
    const {belt,force}=solveBelt(ground,command,engine,soil)
    assert.ok(Math.abs(force-engineForce(belt,command,engine))<300)
    assert.ok(Math.abs(force)<=soil.capacity)
  }
  assert.equal(shearShare(0,3,.1),0)
  assert.equal(resist(.1,1e6,20000,1/60),0)
})

for(const vehicle of [0,4])test(vehicles[vehicle].name+' slows on a climb and holds on the slope when released',()=>{
  const level=run(field(vehicle),300,{gas:1}).speed
  const climb=field(vehicle,{height:(x,z)=>-.2*z})
  assert.ok(run(climb,300,{gas:1}).speed<level*.85)
  assert.ok(climb.p.speed>.3)
  run(climb,120,{})
  const {x,z}=climb.p
  run(climb,60,{})
  assert.deepEqual([climb.p.x,climb.p.z,climb.p.speed],[x,z,0])
  assert.equal(climb.p.rpm,760)
})

test('overloaded blade stalls the dozer with spinning belts and reverse frees it',()=>{
  const sim=field(0),p=sim.p
  run(sim,120,{gas:1})
  const blade=sim.blade
  sim.blade=()=>{p.load=14}
  run(sim,120,{gas:1})
  assert.equal(p.speed,0)
  assert.ok(p.slip>.9)
  const track=p.track
  run(sim,10,{gas:1})
  assert.ok(p.track>track)
  assert.ok(run(sim,60,{gas:-1}).speed<-1)
  sim.blade=blade
})

for(const vehicle of [0,4])test(vehicles[vehicle].name+' brakes into reverse without coasting',()=>{
  const sim=field(vehicle)
  run(sim,150,{gas:1})
  assert.ok(sim.p.speed>2.5)
  assert.ok(run(sim,120,{gas:-1}).speed<-1)
  assert.ok(run(sim,120,{gas:1}).speed>1)
})

test('dozer pivots on the spot and veers towards the belt on poor ground',()=>{
  const spin=field(0)
  run(spin,120,{steer:1})
  assert.ok(spin.p.a>.4)
  assert.ok(Math.hypot(spin.p.x,spin.p.z-20)<.1)
  run(spin,60,{})
  assert.equal(spin.p.turn,0)

  const patchy=field(0,{soil:x=>x>0?soilIds.clay:soilIds.earth,wet:.9})
  const p=patchy.p
  patchy.blade=()=>{p.load=4}
  run(patchy,150,{gas:1})
  assert.ok(p.slipR>p.slipL)
  assert.ok(p.a<-.005)
})

test('angled moldboard pushes the grader sideways and wheel lean counters it',()=>{
  const drive=(angle,lean)=>{
    const sim=field(4),p=sim.p
    p.angle=angle;p.lean=lean
    sim.blade=()=>{p.load=2}
    run(sim,150,{gas:1})
    return p
  }
  const right=drive(.5,0),left=drive(-.5,0),leaned=drive(.5,.2)
  assert.ok(right.x>.03&&left.x<-.03&&right.a<0&&left.a>0)
  assert.ok(Math.abs(right.x+left.x)<.01)
  assert.ok(leaned.x<right.x-.02)
  assert.ok(Math.abs(drive(0,0).x)<.005)
})

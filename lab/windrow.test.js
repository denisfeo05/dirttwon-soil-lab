import test from 'node:test'
import assert from 'node:assert/strict'
import {Pit,dt} from './soil.js'
import {Windrow,windrowProfile} from './windrow.js'

test('windrow follows the loaded edge, rolls, and settles without adding soil',()=>{
  const sim=new Pit('clay',31)
  sim.reset('clay',.7,31,()=>0,.2)
  sim.p.z=3.8
  const pose=sim.edgePose()
  sim.patch(pose.x,pose.z-.42,0,1.9,.27,(i,u)=>{
    if(u>.3){
      sim.fill[i]=(.36+.2*u)/sim.bulkAt(i)
      sim.touch(i)
    }
  })
  const volume=sim.volume(),heights=sim.h.slice()
  const windrow=new Windrow(200)
  windrowProfile(sim,windrow.lanes)
  assert.ok(windrow.lanes.slice(0,4).every(lane=>lane.height===0))
  assert.ok(windrow.lanes.slice(5).some(lane=>lane.height>.4))

  sim.p.heap=.7
  sim.windrowDrive=1.5
  for(let i=0;i<34;i++)windrow.step(sim,dt)
  const clods=windrow.clods
  assert.ok(clods.length>35&&clods.length<=200)
  assert.ok(clods.every(p=>p.bin>=4&&p.wet>.69))
  assert.ok(clods.some(p=>p.t<.44)&&clods.some(p=>p.t>.44))
  assert.ok(clods.some(p=>p.variant<2)&&clods.some(p=>p.variant>=2))
  const clod=clods.find(p=>p.t>.44&&p.t<.7),initialZ=clod.z,spin=clod.spin
  windrow.step(sim,dt)
  assert.ok(clod.z<initialZ&&clod.spin>spin)

  sim.windrowDrive=0
  windrow.step(sim,dt)
  assert.ok(clods.length>0&&clods.every(p=>p.rest>0))
  for(let i=0;i<30;i++)windrow.step(sim,dt)
  assert.equal(clods.length,0)
  assert.equal(sim.volume(),volume)
  assert.deepEqual(sim.h,heights)
})

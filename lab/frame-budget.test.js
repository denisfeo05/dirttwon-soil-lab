import test from 'node:test'
import assert from 'node:assert/strict'
import {FrameBudget,economy,high} from './frame-budget.js'
import {gridGeometry} from './grid-geometry.js'
import {Pit} from './soil.js'

test('render pacing survives repeated camera input and skips missed deadlines',()=>{
  for(const refresh of [60,90,120,144])for(const profile of [economy,high]){
    const budget=new FrameBudget()
    let frames=0
    for(let i=0;i<refresh*5;i++){
      budget.wake()
      if(budget.draw(1000*i/refresh,profile,true))frames++
    }
    assert.equal(frames,profile.fps*5)
    assert.ok(budget.draw(10000,profile,true))
    assert.ok(!budget.draw(10001,profile,true))
  }
})

test('rest requires a full weather sweep and leaves runoff, drying and the fine grid awake',()=>{
  const sim=new Pit('earth',1),budget=new FrameBudget()
  sim.allDirty=false
  const tick=(n=1)=>{for(let i=0;i<n;i++)budget.tick(sim,false)}
  tick(89)
  assert.ok(!budget.sleeping)
  tick()
  assert.ok(budget.sleeping)
  budget.wake()
  assert.ok(!budget.sleeping&&budget.draw(0,economy,false))
  sim.drainage.active.add(1)
  tick(100)
  assert.ok(budget.idle&&!budget.sleeping)
  assert.ok(!budget.draw(400,economy,false))
  assert.ok(budget.draw(400,economy,true))
  assert.ok(!budget.draw(500,economy,true))
  sim.drainage.active.clear()
  sim.drainage.cover(1,.2,.6)
  tick(100)
  assert.ok(!budget.sleeping)
  sim.drainage.soaked.clear()
  sim.detail={fine:new Pit('earth',1,416)}
  sim.detail.fine.wake(1000)
  tick(100)
  assert.ok(!budget.sleeping)
  sim.detail.fine.active.length=0
  tick(90)
  assert.ok(budget.sleeping)
  budget.tick(sim,true)
  assert.ok(!budget.idle&&!budget.sleeping)
})

test('at rest, asphalt cools without advancing vehicle physics',()=>{
  const sim=new Pit('earth',1),i=sim.index(0,0)
  const before={...sim.p}
  assert.ok(sim.pavement.lay(i,'gravel'))
  assert.ok(sim.pavement.compact(i,1))
  assert.ok(sim.pavement.lay(i,'asphalt'))
  sim.advanceIdle(30*60)
  assert.ok(sim.pavement.compact(i,.1))
  sim.advanceIdle(30*60)
  assert.ok(!sim.pavement.compact(i,.1))
  assert.equal(sim.ticks,3600)
  assert.equal(sim.drainage.time,60)
  assert.deepEqual(sim.p,before)
})

test('a long ripper stroke finishes before sleep and a lowered grader scarifier can rest',()=>{
  const sim=new Pit('earth',1),budget=new FrameBudget()
  sim.allDirty=false
  sim.p.ripTarget=1
  for(let i=0;i<120&&!budget.sleeping;i++){
    sim.step()
    budget.tick(sim,false)
  }
  assert.equal(sim.p.rip,1)
  sim.setVehicle(4)
  sim.p.rip=-.52
  for(let i=0;i<100;i++)budget.tick(sim,false)
  assert.ok(budget.sleeping)
})

test('ground and water grids keep the horizontal orientation and the large inset uses 32-bit indices',()=>{
  for(const n of [25,50,100,200,400]){
    const g=gridGeometry(20,n),end=(n+1)**2-1
    const {position,normal}=g.attributes
    assert.equal(position.count,end+1)
    assert.deepEqual(Array.from(position.array.slice(0,3)),[-10,0,-10])
    assert.deepEqual(Array.from(position.array.slice(-3)),[10,0,10])
    assert.equal(normal.getY(end),1)
    assert.equal(g.index.count,n*n*6)
    assert.equal(g.index.array.BYTES_PER_ELEMENT,n===400?4:2)
    assert.deepEqual(Array.from(g.index.array.slice(0,6)),[0,n+1,1,n+1,n+2,1])
    assert.equal(g.index.array.at(-2),end)
    g.dispose()
  }
})

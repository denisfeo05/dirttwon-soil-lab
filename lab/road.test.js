import test from 'node:test'
import assert from 'node:assert/strict'
import {Pit} from './soil.js'
import {planRoute, inspectRoad, inspectSurface, roadWidth} from './road.js'
import {asphaltDepth, asphaltSurface, gravelDepth, gravelSurface, spoilSurface} from './pavement.js'
import {roadSession} from './road-session.js'
import {soilIds} from './soil-materials.js'
import {worldHeight, worldSoil, worldHalf, worldSpacing, yard, quarry, ridge, valley} from './world.js'

test('roads can connect landmarks in any direction and bend across the large map', () => {
  const direct = planRoute(yard,quarry,null,worldHeight)
  const bend = planRoute(yard,quarry,{x:-22,z:5},worldHeight)
  const other = planRoute(ridge,yard,null,worldHeight)
  assert.ok(direct.length>100)
  assert.ok(bend.length>direct.length)
  assert.deepEqual([bend.stations[0].x,bend.stations[0].z],[yard.x,yard.z])
  const end=bend.stations.at(-1)
  assert.ok(Math.hypot(end.x-quarry.x,end.z-quarry.z)<1e-10)
  assert.equal(bend.stations[0].target,worldHeight(yard.x,yard.z))
  assert.ok(Math.abs(end.target-worldHeight(quarry.x,quarry.z))<1e-10)
  for(const plan of [direct,bend,other]){
    for(const {samples} of plan.stations){
      const left=samples[0],right=samples.at(-1)
      assert.ok(Math.abs(Math.hypot(right.x-left.x,right.z-left.z)-roadWidth)<1e-10)
    }
  }
})

test('acceptance requires the projected heights and usable slopes across the entire route', () => {
  const ideal=(x,z)=>(14-z)*.04
  const plan=planRoute({x:0,z:14},{x:0,z:-14},null,ideal)
  const good=inspectRoad(plan,ideal)
  assert.equal(good.progress,1)
  assert.ok(good.done)

  const gap=inspectRoad(plan,(x,z)=>ideal(x,z)-(x>1.15&&Math.abs(z)<.3?.24:0))
  assert.ok(gap.progress>.9&&gap.progress<1)
  assert.ok(!gap.done)
  assert.equal(gap.sections[35].cells.at(-1),'fill')

  const step=inspectRoad(plan,(x,z)=>ideal(x,z)+(Math.abs(z)<.01?.11:0))
  assert.ok(!step.done)
  assert.equal(step.sections[35].cells[4],'slope')
})

test('free play reuses the soil grid and resumes earthworks beyond the original test pad', () => {
  const sim=new Pit('earth',31)
  const session=roadSession(sim)
  const grid=sim.h
  sim.reset('earth',null,31,worldHeight,worldSpacing,worldSoil)
  assert.equal(sim.h,grid)
  assert.equal(sim.half,worldHalf)
  const {p}=sim
  p.x=yard.x;p.z=yard.z;p.y=sim.height(p.x,p.z);p.target=-.08
  const initial=sim.volume()
  for(let i=0;i<190;i++)sim.step({gas:1})
  assert.ok(p.z<yard.z-3)
  assert.ok(p.moved>.3)
  assert.ok(Math.abs(sim.volume()-initial)<1e-6)
  const before=[p.z,p.moved,sim.volume()]
  const settlement=sim.settlement
  const stamps=sim.stamps
  assert.ok(settlement.count>0)
  for(let i=0;i<2;i++)sim.surfaceWork('compact')
  assert.ok(sim.surfaceWork('gravel')>0)
  const {x:workX,z:workZ}=sim.surfaceWorkZone()
  const paving=sim.roadSection(workX,workZ)
  assert.ok(paving.gravel>=gravelDepth)
  const rainCell=sim.index(valley.x,valley.z)
  sim.rainAt(valley.x,valley.z)
  const water=sim.water[rainCell]
  const plan=planRoute(yard,quarry,null,worldHeight)
  session.record()
  session.suspend({routes:[plan],selected:0})
  assert.ok(session.suspended)
  sim.reset()
  assert.equal(sim.half,25)
  assert.equal(sim.water[rainCell],0)
  sim.reset('earth',null,31,worldHeight,worldSpacing,worldSoil)
  assert.equal(session.resume().routes[0],plan)
  assert.deepEqual([p.z,p.moved,sim.volume()],before)
  assert.equal(p.speed,0)
  assert.equal(sim.settlement,settlement)
  assert.equal(sim.stamps,stamps)
  assert.ok(water>0)
  assert.equal(sim.water[rainCell],water)
  assert.ok(sim.drainage.active.has(rainCell))
  assert.deepEqual(sim.roadSection(workX,workZ),paving)
  assert.ok(!session.suspended)
})

test('sand keeps its material when spread over clay, and the clay reappears after scraping',()=>{
  const sim=new Pit('earth',31)
  sim.reset('earth',.45,31,worldHeight,worldSpacing,worldSoil)
  const sand=sim.index(quarry.x,quarry.z),clay=sim.index(valley.x,valley.z)
  assert.equal(sim.surfaceType(sand),soilIds.sand)
  assert.equal(sim.surfaceType(clay),soilIds.clay)
  assert.equal(sim.surfaceType(sim.index(ridge.x,ridge.z)),soilIds.earth)

  const initial=sim.volume(),clayBulk=sim.bulkAt(clay)
  sim.add(clay,sim.remove(sand,.14))
  assert.equal(sim.surfaceType(clay),soilIds.sand)
  assert.equal(sim.bulkAt(clay),sim.bulkAt(sand))
  assert.ok(sim.bulkAt(clay)<clayBulk)
  sim.add(sand,sim.remove(clay,sim.fill[clay]*sim.expansion(clay)))
  assert.equal(sim.surfaceType(clay),soilIds.clay)
  assert.ok(Math.abs(sim.volume()-initial)<1e-8)
})

test('runoff moves into a lower ditch and soaks into the receiving ground',()=>{
  const sim=new Pit('clay',31)
  sim.reset('clay',.55,31,x=>-.13*x-(Math.abs(x-.4)<.05?.1:0),worldSpacing)
  const source=sim.index(0,0),ditch=sim.index(.4,0)
  sim.rainAt(0,0,.1,.045)
  const initial=sim.water[source]
  assert.equal(sim.water[ditch],0)
  for(let i=0;i<8;i++)sim.step()
  assert.ok(sim.water[ditch]>.004)
  assert.ok(sim.water[source]<initial*.25)
  assert.ok(sim.wet[ditch]>.55)
  assert.ok(Math.abs(sim.volume()-sim.initial)<1e-8)
})

test('a drained clay hollow dries from above and cutting exposes the wetter subsoil',()=>{
  const sim=new Pit('clay',31)
  sim.reset('clay',.10,31,()=>0)
  sim.h.fill(0);sim.native.fill(0)
  const i=sim.index(0,0)
  sim.h[i]=sim.native[i]=-.15
  sim.rainAt(0,0,.025,.085)
  const advance=seconds=>{
    for(let n=0;n<seconds*60;n++)sim.drainage.step(sim,[.0015,.003,.00065],1/60)
  }
  advance(10)
  assert.equal(sim.water[i],0)
  assert.ok(sim.wet[i]>.70&&sim.moistureBelow(i)>.12)
  advance(110)
  const surface=sim.wet[i],deep=sim.moistureBelow(i)
  assert.ok(surface<.12&&deep>surface+.015)
  sim.remove(i,.065,true)
  assert.ok(Math.abs(sim.wet[i]-deep)<1e-6)
  advance(500)
  assert.ok(!sim.drainage.soaked.has(i)&&sim.wet[i]<.102)
})

test('paving adds height, compacts without losing material, and shields the base from a blade',()=>{
  const sim=new Pit('earth',31)
  sim.reset('earth',.45,31,()=>0,worldSpacing)
  sim.p.z=3.8
  const i=sim.index(0,0),base=sim.h[i]
  assert.equal(sim.surfaceWork('gravel'),0)
  sim.surfaceWork('compact')
  sim.surfaceWork('compact')
  assert.ok(sim.surfaceWork('gravel')>0)
  const gravel=sim.volume('gravel')
  assert.equal(sim.pavement.surface(i),gravelSurface)
  assert.ok(sim.h[i]-base>gravelDepth)
  assert.equal(sim.surfaceWork('asphalt'),0)
  sim.surfaceWork('compact')
  sim.surfaceWork('compact')
  assert.equal(sim.volume('gravel'),gravel)
  assert.ok(sim.surfaceWork('asphalt')>0)
  const looseAsphalt=sim.h[i],asphalt=sim.volume('asphalt')
  sim.surfaceWork('compact')
  sim.surfaceWork('compact')
  assert.ok(sim.h[i]<looseAsphalt)
  assert.equal(sim.volume('asphalt'),asphalt)
  const section=sim.roadSection(0,0)
  assert.ok(section.gravel>=gravelDepth&&section.asphalt>=asphaltDepth)
  assert.ok(Math.abs(sim.h[i]-base-section.gravel-section.asphalt)<1e-6)
  sim.pavement.clock+=60
  assert.equal(sim.pavement.compact(i,1),false)
  assert.equal(sim.pavement.surface(i),asphaltSurface)
  assert.equal(sim.remove(i,.30,true),0)
  assert.equal(sim.volume('gravel'),gravel)
  assert.equal(sim.volume('asphalt'),asphalt)

  const donor=sim.index(5,0),earth=sim.volume()
  sim.add(i,sim.remove(donor,.04))
  assert.equal(sim.pavement.surface(i),spoilSurface)
  sim.add(donor,sim.remove(i,.3))
  assert.equal(sim.pavement.surface(i),asphaltSurface)
  assert.ok(Math.abs(sim.volume()-earth)<1e-8)
  assert.ok(sim.surfaceWork('mill')>0)
  assert.equal(sim.volume('asphalt'),0)
  assert.equal(sim.pavement.surface(i),gravelSurface)
  sim.add(donor,sim.remove(i,.04))
  assert.ok(Math.abs(sim.volume('gravel')-gravel)<1e-9)
  assert.equal(sim.pavement.surface(donor),gravelSurface)
})

test('surface acceptance fails when an edge is thin or the underlying layer is underpacked',()=>{
  const height=()=>0
  const plan=planRoute({x:0,z:0},{x:12,z:0},null,height)
  const sound={base:0,basePack:.92,gravel:.15,gravelPack:.92,asphalt:.08,asphaltPack:.92,cover:0}
  const inspect=(stage,patch)=>inspectSurface(plan,()=>.23,(x,z)=>
    patch&&x>5&&x<7&&z>1.5?{...sound,...patch}:sound,stage)
  assert.ok(inspect('asphalt').done)
  assert.equal(inspect('asphalt',{asphalt:.06}).done,false)
  assert.equal(inspect('asphalt',{asphalt:.06}).sections[15].cells.at(-1),'asphalt')
  assert.equal(inspect('asphalt',{gravelPack:.7}).sections[15].cells.at(-1),'pack')
  assert.equal(inspect('base',{basePack:.8}).done,false)
  assert.ok(inspect('gravel',{asphalt:0}).done)
})

test('tracks cross pavement without cutting through it, and repeated rain wets its earth shoulder',()=>{
  const sim=new Pit('earth',31)
  sim.reset('earth',.45,31,()=>0,worldSpacing,()=>soilIds.earth)
  sim.p.z=3.8
  for(const action of ['compact','compact','gravel','compact','compact','asphalt','compact','compact']){
    assert.ok(sim.surfaceWork(action)>0)
  }
  const road=sim.index(0,0),shoulder=sim.index(2.4,0)
  const native=sim.native[road],roadWet=sim.wet[road],shoulderWet=sim.wet[shoulder]
  sim.p.z=6
  sim.p.target=.65
  sim.rainAt(1,0,3,.05)
  for(let i=0;i<120;i++)sim.step({gas:1})
  const firstWet=sim.wet[shoulder]
  sim.rainAt(1,0,3,.05)
  for(let i=0;i<120;i++)sim.step({gas:1})
  assert.ok(sim.p.z<-2)
  assert.equal(sim.native[road],native)
  assert.equal(sim.pavement.surface(road),asphaltSurface)
  assert.equal(sim.wet[road],roadWet)
  assert.ok(firstWet>shoulderWet&&sim.wet[shoulder]>firstWet)
})

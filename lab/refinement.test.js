import test from 'node:test'
import assert from 'node:assert/strict'
import {Pit,dt} from './soil.js'
import {soilIds} from './soil-materials.js'
import {refineWorld} from './refinement.js'
import {stony,topsoil} from './strata.js'
import {roadSession} from './road-session.js'
import {worldSoil} from './world.js'
import {vehicles,tyreLift} from '../src/vehicles.js'
import {trialGas} from './trial-report.js'

const flat=()=>0
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`)
function world(){
  const sim=new Pit('earth',31)
  sim.reset('earth',.10,31,flat,.20,worldSoil)
  Object.assign(sim.p,{x:0,z:0,lift:.65,target:.65})
  return sim
}

test('wet fill drains on a dry bed, including single 5 cm parcels and a return visit',()=>{
  const sim=world()
  for(const fine of [false,true]){
    const f=fine?refineWorld(sim).fine:sim
    const z=fine?2:0,src=f.index(-6,z),dst=f.index(6,z)
    f.wet[src]=.78
    f.add(dst,f.remove(src,.012),f.parcel,src)
    sim.detail?.flush()
    near(f.wet[dst],.78)
    near(f.moistureBelow(dst),.10,.002)
    if(fine){sim.p.x=-23;sim.detail.move()}
    for(let n=0;n<7200;n++)sim.drainage.step(sim,[0,0,0],dt)
    if(fine){sim.p.x=0;sim.detail.move()}
    assert.ok(f.wet[dst]<.12)
    f.remove(dst,.03)
    near(f.wet[dst],.10,.02)
  }
})

test('crossing horizons mixes only the intersected thickness and exposes the new bed',()=>{
  const w=world(),f=refineWorld(w).fine
  const i=f.index(0,0),pile=f.index(1,0),scale=f.strata.scale[i]
  const deposit=d=>f.add(pile,f.remove(i,d*scale,true),f.parcel,i)
  const turf=f.bedStrength(i)
  deposit(.08)
  assert.equal(f.bed(i),topsoil)
  assert.ok(f.bedStrength(i)<turf)
  deposit(.52)
  assert.equal(f.surfaceType(i),soilIds.sand)
  near(f.parcelSand,.06/.52)
  deposit(.5)
  near(f.parcelSand,.31/.5);near(f.parcelClay,.19/.5)
  assert.equal(f.surfaceType(i),soilIds.clay)
  deposit(.53)
  assert.equal(f.bed(i),stony)
  near(f.strata.rubble[pile],.10/1.63)
  near(f.looseSand[pile],.37/1.63)
  assert.ok(f.bedStrength(i)>2)
  w.detail.flush()
  near(w.volume(),w.initial)
})

test('the mobile grid retains subcell cuts, stamps, water and road stock through shifts and suspension',()=>{
  const w=world(),session=roadSession(w),d=refineWorld(w),f=d.fine
  const i=f.index(0,0),j=f.index(.05,0)
  assert.equal(j-i,1)
  const before=f.h[i]
  f.add(j,f.remove(i,.065,true),f.parcel,i)
  f.stamps.set(j,142,.25)
  f.settlement.set(j,.008)
  f.touch(j)
  d.flush()
  near(w.height(0,0),before-.065)
  const after=w.height(.05,0)
  assert.ok(after>before+.04)
  for(const action of ['compact','compact','gravel','compact','compact','asphalt'])assert.ok(w.surfaceWork(action)>0)
  const layers=['gravel','asphalt','soil'],volume=layers.map(key=>w.volume(key))
  const road=w.roadSection(0,-3.8)
  w.rainAt(0,0,.1,.04)
  for(const x of [4,18,42,-8,0]){
    w.p.x=x;d.move()
    layers.forEach((key,k)=>near(w.volume(key),volume[k]))
  }
  session.suspend({routes:[]})
  w.reset('earth',.10,31,flat,.20,worldSoil)
  session.resume()
  near(w.height(0,0),before-.065)
  near(w.height(.05,0),after)
  const restored=w.detail.fine.index(.05,0)
  near(w.detail.fine.settlement.get(restored),.008)
  assert.equal(w.detail.fine.stamps.get(restored),142*256+64)
  near(w.detail.fine.water[restored],.04)
  assert.deepEqual(w.roadSection(0,-3.8),road)
  layers.forEach((key,k)=>near(w.volume(key),volume[k]))
})

test('a moving knife actually works on the fine field and leaves a conservative coarse footprint',()=>{
  const w=world(),d=refineWorld(w)
  w.p.lift=w.p.target=-.055
  for(let n=0;n<190;n++)w.step({gas:1})
  assert.ok(w.p.moved>.15&&d.revision>1)
  assert.ok(d.fine.settlement.count>0&&w.settlement.count>0)
  near(w.volume(),w.initial)
})

test('grader camber keeps both front tyres on a plane while the beam follows uneven ground',()=>{
  const sim=world(),{wheels}=vehicles[4]
  sim.setVehicle(4)
  sim.h.fill(0);sim.native.fill(0)
  const p=sim.p
  for(const lean of [1,-1]){
    for(let n=0;n<130;n++)sim.step({lean})
    near(p.lean,lean*wheels.maxLean)
    near(p.frontRoll,0)
    near(p.grade,0)
    assert.ok(sim.tyreContact(wheels,1,wheels.front)[3]<.6)
    for(const side of [-1,1]){
      const bottom=p.y-wheels.front*Math.sin(p.pitch)+side*wheels.x*Math.sin(p.frontRoll+p.roll)-tyreLift(wheels,p.lean)
      near(bottom,0,.002)
    }
  }
  sim.patch(wheels.x,wheels.front,0,.6,.6,i=>{sim.h[i]=sim.native[i]=.15})
  for(let n=0;n<70;n++)sim.step({})
  near(p.roll,0,.002)
  near(Math.tan(p.frontRoll)*2*wheels.x,.15,.002)
})

test('wet sand bank volume and profile converge in the two reference passes',()=>{
  const sim=new Pit('sand',31)
  const run=spacing=>{
    sim.resetTrial('sand',.88,spacing)
    sim.p.y=sim.height(0,sim.p.z)
    let t=0
    while(t<=9.5){
      t+=dt
      sim.p.target=t<2.1?-.04:t<4.2?.33:.79
      const dir=t<.48?0:t<4.24?1:t<4.92?0:t<6.45?-1:0
      sim.step({gas:trialGas(sim.p.speed,dir),swivel:t>1.91&&t<2.61?1:0})
    }
    near(sim.volume(),sim.initial)
    return {cut:sim.p.moved,profile:Array.from({length:91},(_,k)=>sim.height(0,4-k/10))}
  }
  const fine=run(.05),coarse=run(.2)
  assert.ok(fine.cut>5)
  near(coarse.cut/fine.cut,1,.05)
  for(const [k,h] of coarse.profile.entries())near(h,fine.profile[k],.1)
})

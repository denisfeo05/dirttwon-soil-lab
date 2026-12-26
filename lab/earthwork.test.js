import test from 'node:test'
import assert from 'node:assert/strict'
import {Pit,N} from './soil.js'
import {resolve,soilIds} from './soil-materials.js'
import {bekkerSinkage,cuttingForce} from './earthwork.js'

function field(kind,wet,spacing=.05,height=()=>0){
  const sim=new Pit(kind,3)
  sim.reset(kind,wet,3,height,spacing,()=>soilIds[kind])
  Object.assign(sim.p,{z:12,lift:.30,target:.30})
  return sim
}
function run(sim,ticks,input){
  for(let i=0;i<ticks;i++)sim.step(input)
}
function conserved(sim){
  assert.ok(Math.abs(sim.volume()-sim.initial)<1e-8)
}

test('cutting load rises faster than depth and includes the windrow above the knife',()=>{
  const force=(depth,heap=0)=>cuttingForce(depth,heap,9000,.55)
  assert.ok(force(.30)>6*force(.05))
  assert.ok(force(.15,.5)>force(.15)*1.25)
  assert.equal(force(0,.5),0)
})

test('lowering the blade on firm clay raises the nose instead of punching a hole',()=>{
  const sand=field('sand',.1),clay=field('clay',.1)
  run(sand,110,{raise:-1})
  run(clay,110,{raise:-1})
  assert.ok(clay.p.y>.05&&clay.p.pitch>.025)
  assert.ok(sand.p.y<.02&&sand.p.moved>.1)
  assert.ok(clay.edgePose().base>sand.edgePose().base+.15)
  run(clay,80,{raise:1})
  assert.equal(clay.p.jack,0)
  assert.ok(clay.p.y<.02)
  conserved(clay)
})

test('a shallow cut stays near the set depth after the tracks enter the cut',()=>{
  const sim=field('earth',.35)
  sim.p.lift=sim.p.target=-.05
  run(sim,300,{gas:1})
  assert.ok(sim.p.z<5)
  assert.ok(sim.p.trim>.025)
  // Sample the floor well behind the moving knife and between the tracks.
  for(const z of [5,6,7,8])assert.ok(sim.height(0,z)>-.11&&sim.height(0,z)<-.015,`floor at ${z}: ${sim.height(0,z)}`)
  conserved(sim)
})

test('angled blade sheds overflow towards the outside of its windrow',()=>{
  const result=angle=>{
    const sim=field('sand',.1)
    sim.p.angle=angle
    const s=Math.sin(angle),c=Math.cos(angle)
    sim.patch(0,0,angle,.7,.5,i=>{sim.fill[i]=1.7/sim.bulkAt(i);sim.touch(i)})
    sim.initial=sim.volume()
    const side=()=>{
      let total=0
      sim.patch(0,0,angle,2,2,(i,u)=>total+=u*sim.fill[i])
      return total
    }
    const before=side()
    sim.spill(0,0,angle,0,c,s,0)
    assert.ok(sim.sandFlows.length>0)
    for(const [from,to,amount,wet,mode] of sim.sandFlows){
      assert.notEqual(from,to)
      assert.ok(amount>0&&wet<.11)
      assert.equal(mode,'edge')
    }
    conserved(sim)
    return side()-before
  }
  assert.ok(result(.4)<-.3)
  assert.ok(result(-.4)>.3)
})

test('blade-edge flux sums real sand transfers even when fleck samples are skipped',()=>{
  const sim=field('sand',.1),i=sim.index(0,0),to=i+1
  sim.fill[i]=.16;sim.touch(i)
  sim.initial=sim.volume()
  const amount=sim.remove(i,.03)
  sim.add(to,amount)
  sim.sandTransfer(i,to,amount,'edge',1,false)
  const [volume,fromX,fromZ,toX,toZ,wet]=sim.sandEdges[1]
  assert.equal(volume,amount*sim.spacing**2)
  assert.ok(Math.abs((toX-fromX)/volume-1)<1e-10)
  assert.equal(fromZ,toZ)
  assert.ok(wet/volume<.11)
  assert.equal(sim.sandFlows.length,0)
  conserved(sim)
})

test('repeated passes deepen a rut more slowly as the ground packs',()=>{
  const sim=field('clay',.88),p=sim.p
  p.lift=p.target=.9
  const i=sim.index(1.21,10),initial=sim.h[i]
  const pass=()=>{
    Object.assign(p,{z:12,x:0,speed:0,turn:0,command:0,a:0})
    run(sim,90,{gas:1})
    return initial-sim.h[i]
  }
  const first=pass(),second=pass(),third=pass()
  assert.ok(first>.006&&second>first+.001)
  assert.ok(third-second<second-first)
  conserved(sim)
})

test('dry sand shoulders shed soil into shallow compacted ruts at either grid spacing',()=>{
  for(const spacing of [.05,.20]){
    const infill=wet=>{
      const sim=field('sand',wet,spacing),rut=sim.index(0,0),shoulder=rut+1
      sim.h.fill(0);sim.native.fill(0)
      sim.native[rut]=-.44*spacing+.008
      sim.settlement.set(rut,.008)
      sim.print[rut]=.85
      sim.pack[rut]=.46
      sim.touch(rut)
      sim.initial=sim.volume()
      sim.settle()
      conserved(sim)
      return [sim.fill[rut],sim.native[shoulder]]
    }
    const [dry,shoulder]=infill(.10)
    assert.ok(dry>0&&shoulder<0)
    assert.deepEqual(infill(.45),[0,0])
  }
})

test('controlled trials start from the same shape with different soil properties',()=>{
  const sim=new Pit('sand',31)
  sim.resetTrial('sand',.10)
  const height=sim.h.slice(),sand=sim.initial,i=sim.index(0,-1)
  assert.ok(sim.fill[i]>0)
  sim.resetTrial('clay',.88)
  assert.deepEqual(sim.h,height)
  assert.ok(sim.initial<sand&&sim.wet[i]>.87)
  assert.equal(sim.sandFlows.length,0)
  const location=[1.2,-1.2],fine=sim.height(...location)
  sim.resetTrial('clay',.88,.20)
  assert.ok(Math.abs(sim.height(...location)-fine)<.003)
  assert.equal(sim.cutFloor,-.65)
  assert.equal(sim.world,false)
})

test('a first cut removes native crust and its extra resistance stays gone on a second pass',()=>{
  const sim=field('earth',.20),i=sim.index(0,0),to=sim.index(2,0)
  const intact=sim.crust[i],hardness=sim.crustStrength(i)
  assert.ok(intact>40&&hardness>.05)
  const first=sim.remove(i,.006,true)
  assert.ok(sim.crust[i]<intact&&sim.crustStrength(i)<hardness)
  sim.add(to,first)
  const next=sim.remove(i,.04,true)
  sim.add(to,next)
  assert.equal(sim.crust[i],0)
  assert.equal(sim.crustStrength(i),0)
  conserved(sim)
})

test('pressure, footprint width and soil moisture change settlement without moving soil stock',()=>{
  const sim=field('clay',.88),i=sim.index(0,0),dry=sim.index(3,0)
  sim.wet[dry]=.10
  const original=sim.h[i],bed=sim.native[i]
  const wet=resolve('clay',.88)
  const at=(pressure,width,pack)=>bekkerSinkage(pressure,width,wet.kc,wet.kPhi,wet.sinkExponent,pack)
  assert.ok(at(90000,.56,0)>at(45000,.56,0))
  assert.ok(at(60000,.30,0)<at(60000,.56,0))
  assert.ok(at(60000,.56,.8)<at(60000,.56,0))
  assert.equal(sim.loadGround(i,60000,.56,1,0),0)
  assert.equal(sim.loadGround(dry,60000,.56,1,0),0)
  sim.touch(i)
  assert.equal(sim.native[i],bed)
  assert.ok(sim.settlement.get(i)>2*sim.settlement.get(dry))
  assert.ok(original-sim.h[i]>.02)
  conserved(sim)

  const settled=sim.h[i],cut=sim.remove(i,.10)
  assert.ok(cut>.10)
  assert.ok(Math.abs(settled-sim.h[i]-.10)<1e-6)
  sim.add(sim.index(-3,0),cut)
  conserved(sim)
})

test('a one-metre sand face fails on both grid spacings with a similar profile',()=>{
  const width=spacing=>{
    const sim=field('sand',.35,spacing,x=>x>0?1:0)
    const row=(N-1)/2
    for(let j=row-36;j<=row+36;j++)for(let k=row-2;k<=row+2;k++)sim.wake(j*N+k)
    for(let t=0;t<650;t++){sim.ticks++;sim.settle()}
    let lo,hi
    for(let k=row-40;k<=row+40;k++){
      const h=sim.h[row*N+k]
      if(lo===undefined&&h>.1)lo=k
      if(hi===undefined&&h>.9)hi=k
    }
    conserved(sim)
    return (hi-lo)*spacing
  }
  const fine=width(.05),coarse=width(.2)
  assert.ok(fine>.5&&coarse>.5)
  assert.ok(Math.abs(fine-coarse)<=.25)
})

test('fresh clay holds, then fails across several cells at about the same time on either grid',()=>{
  function failure(spacing){
    const sim=field('clay',.88,spacing,x=>x>=0?1.26:0)
    for(let row=sim.cell(-3);row<=sim.cell(3);row++){
      for(let col=sim.cell(-.25);col<=sim.cell(.45);col++){
        const i=row*N+col
        sim.scar[i]=1
        sim.wake(i)
      }
    }
    const lip=sim.index(0,0),inside=sim.index(.20,0)
    const lipHeight=sim.h[lip],insideHeight=sim.h[inside]
    run(sim,240,{})
    assert.equal(sim.h[lip],lipHeight)
    while(sim.ticks<1300&&lipHeight-sim.h[lip]<.06)sim.step()
    const time=sim.ticks/60
    assert.ok(sim.h[lip]<lipHeight-.06)
    run(sim,70,{})
    assert.ok(sim.h[inside]<insideHeight-.025)
    assert.ok(sim.height(-.20,0)>.08)
    conserved(sim)
    return {time,lip:sim.h[lip]}
  }
  const fine=failure(.05),coarse=failure(.2)
  assert.ok(Math.abs(fine.time-coarse.time)<1.2)
  assert.ok(Math.abs(fine.lip-coarse.lip)<.12)
})

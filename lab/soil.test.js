import test from 'node:test'
import {bladePose} from '../src/dozer-geometry.js'
import assert from 'node:assert/strict'
import {Pit,D,N,half,soils,moistures,defaultMoisture} from './soil.js'
import {vehicles} from '../src/vehicles.js'

function conserved(sim){
  const delta=sim.volume()-sim.initial
  assert.ok(Math.abs(delta)<1e-8,'bank volume drift '+delta+' m³')
}
function pin(kind,wet=moistures[defaultMoisture[kind]].wet,seed=1){
  const sim=new Pit(kind,seed)
  sim.reset(kind,wet,seed)
  return sim
}

test('50 m pad, idle blade and repeatable reset',()=>{
  const sim=pin('earth')
  assert.equal((N-1)*D,50)
  const initial=sim.initial
  for(let i=0;i<80;i++)sim.step()
  assert.equal(sim.dirty.size,0)
  assert.equal(sim.p.moved,0)
  sim.step({gas:1,tilt:1,swivel:1})
  sim.reset('earth',moistures.damp.wet,1)
  assert.equal(sim.volume(),initial)
  assert.equal(sim.p.angle,0)
  assert.equal(sim.p.tip,0)
  assert.equal(sim.active.length,0)
  assert.equal(sim.samples.length,0)
})

test('changed rows cover repeated edits, tile boundaries and reset',()=>{
  const sim=new Pit('earth',17),{dirty}=sim
  for(const x of [100,98,101,100])sim.touch(500*N+x)
  sim.touch(N*N-1)
  assert.equal(dirty.size,2)
  assert.equal(dirty.left[500],98)
  assert.equal(dirty.right[500],101)
  assert.equal(dirty.left[N-1],N-1)
  dirty.clear()
  sim.touch(500*N+100)
  assert.equal(dirty.left[500],100)
  assert.equal(dirty.right[500],100)
  sim.reset('clay',.7)
  assert.equal(dirty.size,0)
  assert.ok(sim.allDirty)
})

for(const kind of Object.keys(soils)){
  test(kind+' conserves bank volume during digging, sideslip, turning and reverse',()=>{
    const sim=pin(kind),p=sim.p
    p.target=-.045
    for(let i=0;i<181;i++){
      sim.step({gas:i>28?1:0,swivel:i>82?1:0,tilt:i>128?-1:0})
    }
    assert.ok(p.angle>0&&p.tip<0)
    assert.ok(p.moved>1&&p.load>1&&p.slip>.06)
    assert.ok(sim.height(0,2.1)<-.015)
    assert.ok(sim.samples.length>0)
    assert.ok(sim.height(1.21,5.7)<-.005)
    conserved(sim)
    const z=p.z
    for(let i=0;i<130;i++)sim.step({gas:-1,steer:.6,raise:1,swivel:-1,tilt:1})
    assert.ok(p.z>z&&p.angle<0&&p.tip>0)
    assert.ok(p.slip<.2)
    assert.ok(sim.fill.every(x=>x>=0))
    conserved(sim)
  })
}

test('cut forms a wedge, blade keeps pushing and raising it releases pressure',()=>{
  const sim=pin('earth'),p=sim.p
  const height=sim.height(0,.3)
  p.target=-.045
  for(let i=0;i<126;i++)sim.step({gas:i>28?1:0})
  let crest=0
  const lip=bladePose(p).z-.18
  for(let x=-1.6;x<=1.6;x+=.1)crest=Math.max(crest,sim.height(x,lip),sim.height(x,.3))
  assert.ok(crest>height+.15)
  assert.ok(sim.height(0,lip)>height-.08)
  const moved=p.moved
  for(let i=0;i<60;i++)sim.step({gas:1})
  assert.ok(p.moved>moved)
  const pressure=p.load
  for(let i=0;i<100;i++)sim.step({raise:1})
  assert.ok(p.load<pressure*.5)
  conserved(sim)
})

test('in-place tilt cuts only the low end of the edge',()=>{
  const sim=pin('earth')
  const z=bladePose(sim.p).z-.025
  const high=sim.height(1.7,z),low=sim.height(-1.7,z)
  for(let i=0;i<60;i++)sim.step({tilt:1})
  assert.equal(sim.height(1.7,z),high)
  assert.ok(sim.height(-1.7,z)<low-.015)
  conserved(sim)
})

function flatten(sim){
  sim.h.fill(0);sim.native.fill(0);sim.fill.fill(0);sim.pack.fill(0);sim.print.fill(0);sim.scar.fill(0);sim.wall.fill(0)
  sim.datum.fill(0)
  sim.pending.fill(0);sim.barrier.length=sim.active.length=0
  sim.fillWet(sim.moisture)
  sim.p.x=0;sim.p.z=20;sim.p.y=0;sim.p.speed=0
  sim.dirty.clear()
}

test('grader steers on the move and cuts under the frame without losing bank volume',()=>{
  const sim=pin('earth'),p=sim.p
  flatten(sim)
  p.z=5.7
  sim.initial=sim.volume()
  sim.setVehicle(4)
  for(let i=0;i<60;i++)sim.step({steer:1})
  assert.ok(p.steer>.5)
  assert.equal(p.a,0)
  assert.equal(p.x,0)
  assert.equal(p.z,5.7)
  assert.equal(p.moved,0)

  for(let i=0;i<50;i++)sim.step({raise:-1})
  for(let i=0;i<95;i++)sim.step({gas:1,swivel:1,tilt:1})
  assert.ok(p.moved>.1)
  assert.ok(p.angle>.46&&p.tip>.13)
  assert.ok(sim.print[sim.index(.97,7.06)]>0)
  assert.ok(sim.height(0,5.7-1.72)<-.025)

  const oldHeading=p.a
  for(let i=0;i<65;i++)sim.step({gas:1,steer:1,raise:1})
  assert.ok(p.a>oldHeading)
  const {x,z,moved}=p
  sim.setVehicle(0)
  assert.deepEqual({x:p.x,z:p.z,moved:p.moved},{x,z,moved})
  assert.equal(p.steer,0)
  assert.equal(p.angle,0)
  assert.equal(p.lean,0)
  assert.equal(p.shift,0)
  conserved(sim)
})

test('grader holds wheel lean and shifts the cutting edge sideways',()=>{
  const sim=pin('earth'),p=sim.p
  flatten(sim)
  p.z=4.8
  sim.initial=sim.volume()
  sim.setVehicle(4)
  for(let i=0;i<90;i++)sim.step({lean:1,shift:1})
  assert.equal(p.lean,vehicles[4].wheels.maxLean)
  assert.equal(p.shift,vehicles[4].blade.maxShift)
  const held={lean:p.lean,shift:p.shift}
  for(let i=0;i<8;i++)sim.step({})
  assert.deepEqual({lean:p.lean,shift:p.shift},held)
  p.lift=p.target=-.1
  p.angle=0
  for(let i=0;i<90;i++)sim.step({gas:1})
  assert.ok(p.moved>.08)
  // Sample the floor behind the live windrow, outside the tyre footprints.
  const floorZ=sim.edgePose().z+.6
  assert.ok(sim.native[sim.index(1.6,floorZ)]<-.05)
  assert.ok(sim.native[sim.index(-1.6,floorZ)]>-.005)
  conserved(sim)
})

test('grader tandem beams pitch over a one-sided rear bump',()=>{
  const sim=pin('earth'),p=sim.p
  flatten(sim)
  p.z=0
  const {x:axle,rear:[,zAft]}=vehicles[4].wheels
  for(let i=0;i<sim.h.length;i++){
    const x=(i%N)*D-half,z=Math.floor(i/N)*D-half
    if(x>-axle-.4&&x<-axle+.4&&z>zAft-.45&&z<zAft+.45){
      sim.fill[i]=.22/sim.bulkAt(i);sim.h[i]=.22;sim.wake(i)
    }
  }
  sim.initial=sim.volume()
  sim.setVehicle(4)
  p.z=0
  p.lift=p.target=.4
  for(let i=0;i<90;i++)sim.step({})
  assert.ok(p.tandemL>0.04)
  assert.ok(p.tandemL>p.tandemR+.03)
  assert.ok(Math.abs(p.tandemL)<=vehicles[4].wheels.maxTandem)
  sim.setVehicle(0)
  assert.equal(p.tandemL,0)
  assert.equal(p.tandemR,0)
  conserved(sim)
})

test('grader scarifier lowers, loosens pack and moldboard cling builds while cutting',()=>{
  const sim=pin('earth'),p=sim.p
  flatten(sim)
  p.z=0
  const z=vehicles[4].scarifier.z
  for(let i=0;i<sim.h.length;i++){
    const x=(i%N)*D-half,zz=Math.floor(i/N)*D-half
    if(Math.abs(x)<1.1&&zz>z-.5&&zz<z+.5){
      sim.fill[i]=.18/sim.bulkAt(i);sim.h[i]=.18;sim.pack[i]=.85;sim.wake(i)
    }
    if(Math.abs(x)<2&&zz>-1.2&&zz<-.4){
      sim.fill[i]=.35/sim.bulkAt(i);sim.h[i]=.35;sim.wake(i)
    }
  }
  sim.initial=sim.volume()
  sim.setVehicle(4)
  p.z=0
  p.lift=p.target=.5
  for(let i=0;i<90;i++)sim.step({rip:-1})
  assert.equal(p.rip,vehicles[4].scarifier.minLift)
  const packed=sim.pack[sim.index(0,z)]
  for(let i=0;i<70;i++)sim.step({gas:1})
  assert.ok(sim.pack[sim.index(0,z)]<packed-.2)
  assert.ok(p.moved>0)
  p.z=-2.2
  p.lift=p.target=-.12
  p.angle=0
  for(let i=0;i<80;i++)sim.step({gas:1})
  assert.ok(p.cling>0.08)
  sim.setVehicle(0)
  assert.equal(p.rip,0)
  assert.equal(p.cling,0)
  conserved(sim)
})

function cone(sim,height=1.6,radius=1.15){
  for(let i=0;i<sim.h.length;i++){
    const x=(i%N)*D-half,z=Math.floor(i/N)*D-half,r=Math.hypot(x,z)
    if(r>radius)continue
    const y=height*(1-r/radius)
    if(y<=0)continue
    sim.fill[i]=y/sim.bulkAt(i);sim.h[i]=y;sim.wake(i)
  }
  sim.initial=sim.volume()
}
function peak(sim){
  let y=0
  for(const h of sim.h)if(h>y)y=h
  return y
}
function fillSlope(sim){
  let m=0
  for(let i=N+1;i<N*(N-1)-1;i++){
    if(i%N===0||i%N===N-1||sim.fill[i]<.002)continue
    const h=sim.h[i]
    m=Math.max(m,(h-sim.h[i+1])/D,(h-sim.h[i-1])/D,(h-sim.h[i+N])/D,(h-sim.h[i-N])/D)
  }
  return Math.atan(m)*180/Math.PI
}
function settleCone(kind,wet=moistures[defaultMoisture[kind]].wet){
  const sim=pin(kind,wet)
  flatten(sim);cone(sim)
  const start=peak(sim)
  const done=pin(kind,wet)
  flatten(done);cone(done)
  for(let i=0;i<2400;i++)done.step()
  const end=peak(done),target=start-.9*(start-end)
  let t90=2400
  for(let i=1;i<=2400;i++){
    sim.step()
    if(peak(sim)<=target){t90=i;break}
  }
  return {sim,done,t90,slope:fillSlope(done),peak:end}
}
function face(kind){
  const sim=pin(kind)
  flatten(sim)
  for(let i=0;i<sim.h.length;i++){
    const x=(i%N)*D-half,z=Math.floor(i/N)*D-half
    if(x<0&&x>-3&&Math.abs(z)<2){sim.native[i]=1.2;sim.h[i]=1.2;sim.wake(i)}
  }
  for(let i=0;i<180;i++)sim.step()
  const lip=Math.round((0+half)/D)*N+Math.round((-.05+half)/D)
  return sim.h[lip]
}
function wetRange(sim){
  let lo=1,hi=0
  for(const w of sim.wet){if(w<lo)lo=w;if(w>hi)hi=w}
  return {lo,hi}
}

test('sand settles faster than loam, clay stays viscous',()=>{
  const sand=settleCone('sand'),earth=settleCone('earth'),clay=settleCone('clay')
  assert.ok(sand.t90<earth.t90&&earth.t90<clay.t90)
  assert.ok(sand.t90<120&&clay.t90>earth.t90+80)
  conserved(sand.sim);conserved(clay.done)
})

test('moisture changes repose: damp sand holds, wet sand and clay flatten',()=>{
  const dry=settleCone('sand',moistures.dry.wet)
  const damp=settleCone('sand',moistures.damp.wet)
  const soak=settleCone('sand',moistures.wet.wet)
  const clay=settleCone('clay',moistures.wet.wet)
  assert.ok(damp.slope>dry.slope+4)
  assert.ok(soak.slope<dry.slope-6)
  assert.ok(clay.slope<24)
  assert.ok(dry.slope>32&&dry.slope<39)
})

test('excavated clay and loam swell more than sand, packing lowers the fill',()=>{
  const pile=kind=>{
    const sim=pin(kind)
    flatten(sim)
    for(let i=0;i<sim.h.length;i++){sim.native[i]=.4;sim.h[i]=.4}
    const i=Math.round(half/D)*N+Math.round(half/D)
    const j=i+40
    sim.add(j,sim.remove(i,.2))
    return {swell:sim.h[j]-.4,sim,j}
  }
  const sand=pile('sand'),earth=pile('earth'),clay=pile('clay')
  assert.ok(sand.swell>.21&&sand.swell<.24)
  assert.ok(earth.swell>sand.swell&&clay.swell>earth.swell)
  const before=clay.sim.volume()
  clay.sim.pack[clay.j]=1;clay.sim.touch(clay.j)
  assert.ok(clay.sim.h[clay.j]<.4+clay.swell-.05)
  assert.ok(Math.abs(clay.sim.volume()-before)<1e-8)
})

test('native clay holds a cut while sand collapses toward repose',()=>{
  const sand=face('sand'),earth=face('earth'),clay=face('clay')
  assert.ok(clay>earth&&earth>sand)
  assert.ok(clay>.78&&sand<.68)
})

test('starting piles follow the active repose of each material',()=>{
  const sand=pin('sand',moistures.dry.wet),clay=pin('clay',moistures.wet.wet)
  assert.ok(sand.height(-8.1,-8)<clay.height(-8.1,-8)-.2)
  const wet=pin('sand',moistures.wet.wet)
  assert.ok(wet.height(-8.1,-8)>sand.height(-8.1,-8)+.15)
})

test('reset paints a mixed moisture field that changes between generations',()=>{
  const a=new Pit('earth',11),b=new Pit('earth',29)
  const ra=wetRange(a),rb=wetRange(b)
  assert.ok(ra.hi-ra.lo>.25)
  assert.ok(rb.hi-rb.lo>.25)
  assert.notEqual(a.wet[5000],b.wet[5000])
  a.reset('earth',null,11)
  assert.equal(a.wet[5000],new Pit('earth',11).wet[5000])
  conserved(a)
})

test('random sand stays mostly loose, with dry and damp patches',()=>{
  const sim=new Pit('sand',11)
  let dry=0,damp=0
  for(const w of sim.wet){if(w<.28)dry++; else if(w<.7)damp++}
  assert.ok(dry/sim.wet.length>.45)
  assert.ok(damp/sim.wet.length>.08)
  assert.ok(sim.moisture<.34)
  const cone=new Pit('sand',11)
  cone.reset('sand',null,11)
  for(let i=0;i<cone.h.length;i++){
    const x=(i%N)*D-half,z=Math.floor(i/N)*D-half,r=Math.hypot(x,z)
    cone.native[i]=0;cone.fill[i]=0;cone.pack[i]=0;cone.h[i]=0
    if(r>1.15)continue
    const y=1.6*(1-r/1.15)
    if(y<=0)continue
    cone.fill[i]=y/cone.bulkAt(i);cone.h[i]=y;cone.wake(i)
  }
  cone.p.x=0;cone.p.z=20
  for(let i=0;i<180;i++)cone.step()
  assert.ok(fillSlope(cone)<40)
})

test('raised blade releases a sand windrow and a long push stays near the crest',()=>{
  const sim=pin('sand',moistures.dry.wet),p=sim.p
  p.target=-.045
  for(let i=0;i<180;i++)sim.step({gas:i>20?1:0})
  const piled=sim.height(0,bladePose(p).z-.18)
  for(let i=0;i<140;i++)sim.step({raise:1})
  for(let i=0;i<180;i++)sim.step()
  assert.ok(sim.barrier.length<40)
  assert.ok(sim.height(0,bladePose(p).z-.18)<piled-.025)
  const push=pin('sand',moistures.dry.wet)
  push.p.target=-.045
  for(let i=0;i<420;i++)push.step({gas:i>20?1:0})
  assert.ok(push.height(0,bladePose(push.p).z-.18)<1.72)
  conserved(sim);conserved(push)
})

test('blade heap adds draft and a long push stays near moldboard capacity',()=>{
  const sim=pin('earth'),p=sim.p
  p.target=-.05
  for(let i=0;i<220;i++)sim.step({gas:i>24?1:0})
  assert.ok(p.heap>1)
  assert.ok(p.load>2.5)
  assert.ok(p.pitch<-.008)
  for(let i=0;i<260;i++)sim.step({gas:1})
  assert.ok(p.heap<6.2)
  conserved(sim)
})

test('tracks pack and sink soft fill under machine weight',()=>{
  const sim=pin('sand',moistures.wet.wet)
  flatten(sim)
  const i=sim.index(1.21,20),before=sim.h[i]
  for(let k=0;k<sim.h.length;k++){
    if(Math.hypot((k%N)*D-half-1.21,Math.floor(k/N)*D-half-20)<1.1){
      sim.fill[k]=.22;sim.h[k]=.22*sim.bulkAt(k);sim.wake(k)
    }
  }
  sim.initial=sim.volume()
  sim.p.x=0;sim.p.z=20;sim.p.y=.2
  for(let t=0;t<90;t++)sim.step({gas:.35})
  const j=sim.index(1.21,sim.p.z)
  assert.ok(sim.pack[j]>.08)
  assert.ok(sim.print[j]>.2)
  assert.ok(sim.h[j]<before+.22*sim.bulkAt(j)-.008)
  conserved(sim)
})

test('creeping finish pass packs the surface under the cutting edge',()=>{
  const sim=pin('earth',moistures.damp.wet)
  flatten(sim)
  // The whole machine stands on the layer, so the edge stays level with it.
  sim.p.z=8;sim.p.y=.0625;sim.p.target=sim.p.lift=-.005
  for(let i=0;i<sim.h.length;i++){
    const x=(i%N)*D-half,z=Math.floor(i/N)*D-half
    if(Math.abs(x)<2.1&&z>1&&z<11){sim.fill[i]=.05;sim.h[i]=.05*sim.bulkAt(i);sim.wake(i)}
  }
  sim.initial=sim.volume()
  for(let t=0;t<120;t++)sim.step({gas:.1})
  let packed=0
  for(let i=0;i<sim.h.length;i++){
    const x=(i%N)*D-half,z=Math.floor(i/N)*D-half
    // Stay between the tracks so packing comes from the cutting edge.
    if(Math.abs(x)<.55&&z>3.5&&z<4&&sim.pack[i]>.1)packed++
  }
  assert.ok(packed>8)
  conserved(sim)
})

test('deep native dig builds berms on the lips and reports trench depth',()=>{
  const sim=pin('earth',moistures.damp.wet)
  flatten(sim)
  for(let i=0;i<sim.h.length;i++){
    sim.native[i]=.35;sim.h[i]=.35;sim.fill[i]=0
  }
  sim.initial=sim.volume()
  sim.p.x=0;sim.p.z=12;sim.p.y=.35;sim.p.target=-.28;sim.p.lift=-.28
  for(let t=0;t<160;t++)sim.step({gas:1})
  assert.ok(sim.p.trench>.08)
  const floor=sim.height(0,sim.p.z-3)
  const bank=Math.max(sim.height(2.3,sim.p.z-3),sim.height(-2.3,sim.p.z-3))
  assert.ok(bank>floor+.04)
  assert.ok(sim.p.berm>.01)
  conserved(sim)
})

test('ripper heaves native into loose fill and keeps bank volume',()=>{
  const sim=pin('earth',moistures.damp.wet)
  flatten(sim)
  for(let i=0;i<sim.h.length;i++){
    sim.native[i]=.18;sim.datum[i]=.18;sim.h[i]=.18;sim.fill[i]=0;sim.pack[i]=.8
  }
  sim.initial=sim.volume()
  sim.p.x=0;sim.p.z=10;sim.p.y=.18;sim.p.rip=1;sim.p.ripTarget=1
  const packed=sim.pack[sim.index(0,13.1)]
  for(let t=0;t<90;t++)sim.step({gas:1})
  const i=sim.index(0,sim.p.z+3.1)
  assert.ok(sim.fill[i]>0)
  assert.ok(sim.pack[i]<packed)
  assert.ok(sim.h[i]>.18)
  conserved(sim)
})

test('tilted blade load pulls the machine toward the heavy side',()=>{
  const sim=pin('earth')
  flatten(sim)
  for(let i=0;i<sim.h.length;i++){
    const x=(i%N)*D-half
    sim.native[i]=x>0?.45:0;sim.datum[i]=sim.native[i];sim.h[i]=sim.native[i];sim.fill[i]=0
  }
  sim.initial=sim.volume()
  sim.p.x=0;sim.p.z=8;sim.p.y=.2;sim.p.target=-.12;sim.p.lift=-.12
  for(let t=0;t<80;t++)sim.step({gas:1})
  assert.ok(sim.p.bias>0.08)
  conserved(sim)
})

test('sand trench walls cave after weathering while clay holds longer',()=>{
  function trench(kind,wet){
    const sim=pin(kind,wet)
    flatten(sim)
    for(let i=0;i<sim.h.length;i++){
      const x=(i%N)*D-half
      if(Math.abs(x)<.55){sim.native[i]=-.35;sim.h[i]=-.35;sim.scar[i]=.55}
      else{sim.native[i]=.2;sim.h[i]=.2;sim.scar[i]=.55}
      sim.fill[i]=0
      if(Math.abs(x)<1.1)sim.wake(i)
    }
    sim.initial=sim.volume()
    for(let t=0;t<1100;t++)sim.step()
    // Spoil collects on the lower lip, not only at the trench centreline.
    return sim.height(.5,0)
  }
  const sand=trench('sand',moistures.wet.wet)
  const clay=trench('clay',moistures.damp.wet)
  assert.ok(sand>clay+.04)
  assert.ok(sand>-.28)
})

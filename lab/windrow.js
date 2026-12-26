import {vehicles} from '../src/vehicles.js'
import {clamp,gravelFragment} from './soil.js'
import {soilIds} from './soil-materials.js'
import {gravelSurface} from './pavement.js'

const bins=8
const probes=[.14,.28,.48,.72,1.00,1.34]
const {halfWidth,wingStart,sweep,crest}=vehicles[0].blade
const mix=(a,b,t)=>a+(b-a)*t

// The simulation already transported this soil. Sample its new surface after
// the last physics step and only retain enough detail to animate its skin.
export function windrowProfile(sim,lanes){
  const pose=sim.edgePose(),c=Math.cos(pose.angle),s=Math.sin(pose.angle)
  const width=halfWidth*pose.span
  for(let bin=0;bin<bins;bin++){
    const lane=lanes[bin]
    const u=((bin+.5)/bins*2-1)*width,y=pose.base+u*pose.slope
    const wing=sweep*Math.max(0,Math.abs(u)-wingStart)
    lane.u=u
    lane.height=0
    lane.toe=probes[1]
    lane.crest=probes[0]
    for(const front of probes){
      const offset=front+wing
      const x=pose.x+c*u-s*offset,z=pose.z-s*u-c*offset
      const i=sim.index(x,z),surface=sim.pavement.surface(i)
      const mobile=surface?sim.pavement.mobile(i):sim.fill[i]*sim.expansion(i)
      if(mobile<.022)continue
      const height=sim.height(x,z)-y
      if(height>.06)lane.toe=front
      if(front<=.72&&height>lane.height){
        lane.height=Math.min(crest,height)
        lane.crest=front
        lane.kind=surface===gravelSurface?gravelFragment:sim.surfaceType(i)
        lane.wet=sim.wet[i]
      }
    }
    lane.toe=Math.max(lane.toe,lane.crest+.20)
  }
  return pose
}

function roll(sim,p,lane,pose,c,s,dt,speed){
  const run=.23+lane.height+lane.toe-lane.crest
  const progress=dt*speed*p.pace/run
  p.t+=progress
  const rising=p.t<.44
  const phase=rising?p.t/.44:clamp((p.t-.44)/.56,0,1)
  const u=lane.u+p.offset+phase*p.drift
  const front=(rising?mix(.11,lane.crest,phase):mix(lane.crest,lane.toe,phase))+
    sweep*Math.max(0,Math.abs(u)-wingStart)
  p.x=pose.x+c*u-s*front
  p.z=pose.z-s*u-c*front
  const floor=sim.height(p.x,p.z)
  const edge=pose.base+u*pose.slope
  p.y=rising?Math.max(floor-p.radius*.52,edge+lane.height*phase)+p.radius*.32
    :floor+p.radius*(.45-.31*phase)+.055*Math.sin(phase*Math.PI)
  p.spin+=progress*run/p.radius
  p.angle=pose.angle+p.drift*.38
  p.size=p.radius*Math.min(1,p.t*10,Math.max(0,(1-p.t)*8+.20))
}

export class Windrow {
  constructor(limit){
    this.limit=limit
    this.lanes=Array.from({length:bins},()=>({height:0,credit:0}))
    this.clods=[]
    this.terrain=null
    this.seed=5731
    this.nextLane=0
  }
  random(){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0
    return this.seed/4294967296
  }
  emit(bin){
    const lane=this.lanes[bin],sand=lane.kind===soilIds.sand
    const clay=lane.kind===soilIds.clay
    const coarse=this.random()<(sand?.12:clay?.59:.49)
    const flow=sand?1.09:clay?1-.27*lane.wet:1-.13*lane.wet
    const radius=sand?mix(.009,coarse?.028:.018,this.random()):
      coarse?mix(.049,.137,this.random()):mix(.016,.043,this.random())
    this.clods.push({
      bin,t:0,rest:0,vy:0,spin:this.random()*6,angle:0,
      offset:(this.random()-.5)*.51,
      drift:(this.random()-.5)*.25,pace:(.77+this.random()*.55)*flow,
      radius,size:radius,kind:lane.kind,wet:lane.wet,shade:.82+this.random()*.32,
      variant:(coarse?0:2)+Number(this.random()>.5)
    })
  }
  step(sim,dt){
    if(this.terrain!==sim.pavement||this.vehicle!==sim.vehicle){
      this.terrain=sim.pavement
      this.vehicle=sim.vehicle
      this.clods.length=0
      for(const lane of this.lanes)lane.credit=0
    }
    const driving=sim.vehicle===0&&sim.p.heap>.025&&sim.windrowDrive>.055
    let pose,c,s,speed
    if(driving){
      pose=windrowProfile(sim,this.lanes)
      c=Math.cos(pose.angle);s=Math.sin(pose.angle)
      speed=clamp(.19+sim.windrowDrive*.76,.23,1.85)
    }
    let count=0
    for(const p of this.clods){
      const lane=this.lanes[p.bin]
      if(p.rest===0&&driving&&lane.height>.085&&p.t<1&&!(lane.kind===soilIds.sand&&lane.wet<.32)){
        roll(sim,p,lane,pose,c,s,dt,speed)
      }else{
        p.rest+=dt
        const floor=sim.height(p.x,p.z)
        p.vy-=dt*9.81
        p.y=Math.max(floor-p.radius*.18,p.y+p.vy*dt)
        p.size=Math.min(p.size,p.radius*clamp(1-p.rest/.46,0,1))
        if(p.size<=0)continue
      }
      this.clods[count++]=p
    }
    this.clods.length=count
    // Alternate the first lane so a full pool cannot starve the same edge.
    for(let offset=0;offset<bins;offset++){
      const bin=(this.nextLane+offset)%bins,lane=this.lanes[bin]
      if(!driving||lane.height<.095||(lane.kind===soilIds.sand&&lane.wet<.32)){
        lane.credit=0
        continue
      }
      const rate=(9+32*lane.height)*clamp(speed/.64,.46,1.8)
      lane.credit=Math.min(5,lane.credit+dt*rate)
      while(lane.credit>=1&&this.clods.length<this.limit){
        lane.credit--
        this.emit(bin)
        roll(sim,this.clods.at(-1),lane,pose,c,s,dt*(.15+.7*this.random()),speed)
      }
    }
    this.nextLane=(this.nextLane+1)%bins
    return this.clods
  }
}

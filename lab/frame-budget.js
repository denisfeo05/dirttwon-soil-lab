import {vehicles} from '../src/vehicles.js'

// Rendering has its own clock. Wheel contact and soil always use 60 Hz.
export const economy={pixels:1000000,fps:30,feedMs:62}
export const high={pixels:2350000,fps:60,feedMs:26}

// Longer than one complete weather sweep on both grids (at most 72 steps).
// A scar that still weakens a slope reactivates cells during that sweep.
const restSteps=90

export class FrameBudget{
  constructor(){this.next=-Infinity;this.wake()}
  wake(){
    if(this.idle)this.next=-Infinity
    this.still=0
    this.quiet=0
  }
  tick(sim,controlled){
    const {p,detail,drainage}=sim
    const grid=detail?.fine??sim
    const lifting=Math.abs(p.lift-p.target-p.trim)>.001&&p.jack<.054
    const ripper=!vehicles[sim.vehicle].wheels&&p.rip!==p.ripTarget
    const moving=controlled||p.speed||p.turn||p.steer||p.rpm>760||lifting||ripper||
      sim.allDirty||grid.samples.length||grid.sandFlows.length
    this.still=moving?0:this.still+1
    const pending=sim.active.length||grid.active.length||drainage.active.size||drainage.soaked.size||
      sim.dirty.size||sim.finishDirty.size
    this.quiet=moving||pending?0:this.quiet+1
  }
  get idle(){return this.still>=restSteps}
  get sleeping(){return this.quiet>=restSteps}
  draw(now,profile,changed){
    // Present the final resting pose once. Slow drying only needs occasional
    // redraws, and an unchanged scene doesn't need a beacon animation.
    if(this.sleeping)return true
    if(this.idle&&!changed)return false
    if(now<this.next-1)return false
    const interval=1000/(this.idle?5:profile.fps)
    // Preserve fractional phase on e.g. 90 Hz screens, discard missed frames.
    this.next=(now-this.next>=interval?now:this.next)+interval
    return true
  }
}

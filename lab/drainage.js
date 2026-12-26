import {asphaltSurface,gravelSurface} from './pavement.js'
import {soilIds} from './soil-materials.js'

// Depth is in metres. Only cells with a film of surface water enter the queue.
const dryDepth=.0002
const evaporation=.000025
const surfaceCapacity=1/12,deepCapacity=.24
const drying=[.050,.091,.032]
const percolation=[.025,.060,.012]
const deepDrain=[.014,.026,.008]

export class Drainage {
  constructor(size) {
    this.size=size
    this.depth=new Float32Array(size*size)
    this.active=new Set()
    this.soaked=new Map()
    this.time=0
    this.neighbors=[-1,1,-size,size]
  }

  reset() {
    this.depth.fill(0)
    this.active.clear()
    this.soaked=new Map()
    this.time=0
  }

  below(i,wet){return this.soaked.get(i)?.deep??wet}

  // A parcel brings its surface water, not the climate of the source cell.
  cover(i,bed,wet){
    if(Math.abs(wet-bed)<.001||this.soaked.has(i))return
    this.soaked.set(i,{deep:bed,ambient:bed,last:this.time})
  }

  rain(sim,x,z,radius,depth) {
    const n=this.size,{spacing,half}=sim
    const left=sim.cell(x-radius),right=sim.cell(x+radius)
    const top=sim.cell(z-radius),bottom=sim.cell(z+radius)
    for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++){
      const dx=col*spacing-half-x,dz=row*spacing-half-z
      const weight=1-(dx*dx+dz*dz)/(radius*radius)
      if(weight<=0)continue
      const i=row*n+col
      this.depth[i]+=depth*weight
      sim.detail?.water(i,0)
      this.active.add(i)
      sim.dirty.add(i)
    }
  }

  step(sim,infiltration,dt) {
    const {depth,active,neighbors,size:n}=this
    const {h,wet}=sim
    this.time+=dt
    this.dry(sim)
    const limit=Math.min(active.size,900)
    if(limit===0)return
    // Cells reached by the current pass join the back of the queue.
    const cells=active.values()
    for(let k=0;k<limit;k++){
      const i=cells.next().value
      if(i===undefined)break
      active.delete(i)
      depth[i]=Math.max(0,depth[i]-evaporation)
      const surface=sim.pavement.surface(i)
      const rate=surface===asphaltSurface?0:surface===gravelSurface?.00025:infiltration[sim.surfaceType(i)]
      const top=wet[i]
      const absorbed=Math.min(depth[i],rate*(1-top),surfaceCapacity*(1-top))
      if(absorbed>0){
        if(!this.soaked.has(i))this.soaked.set(i,{deep:top,ambient:top,last:this.time})
        wet[i]=Math.min(1,top+absorbed/surfaceCapacity)
        depth[i]-=absorbed
        if(sim.fill[i]>0)sim.touch(i)
        else sim.wake(i)
      }

      const col=i%n,row=(i/n)|0
      const head=h[i]+depth[i]
      let destination=i,drop=0
      for(let leg=0;leg<4;leg++){
        const side=(sim.ticks+leg)&3
        if((side===0&&col===0)||(side===1&&col===n-1)||
           (side===2&&row===0)||(side===3&&row===n-1))continue
        const j=i+neighbors[side],difference=head-h[j]-depth[j]
        if(difference>drop){drop=difference;destination=j}
      }
      if(drop>dryDepth){
        const move=Math.min(depth[i]*.32,drop*.35)
        depth[i]-=move
        depth[destination]+=move
        sim.detail?.water(destination,0)
        if(depth[destination]>dryDepth)active.add(destination)
        sim.dirty.add(destination)
      }
      if(depth[i]>dryDepth)active.add(i)
      else depth[i]=0
      sim.detail?.water(i,wet[i]-top)
      sim.dirty.add(i)
    }
  }

  dry(sim){
    const {soaked,time,depth}=this,{wet}=sim
    const limit=Math.min(soaked.size,640),cells=soaked.entries()
    for(let k=0;k<limit;k++){
      const [i,layer]=cells.next().value
      soaked.delete(i)
      const elapsed=time-layer.last
      layer.last=time
      const surface=sim.pavement.surface(i)
      const type=sim.surfaceType(i),subsoil=sim.soilType[i]??soilIds.earth
      const before=wet[i],ambient=layer.ambient
      if(surface!==asphaltSurface){
        const available=Math.max(0,before-Math.max(ambient,layer.deep))
        const seep=Math.min(available*surfaceCapacity*(1-Math.exp(-percolation[type]*elapsed)),
          (1-layer.deep)*deepCapacity)
        layer.deep+=seep/deepCapacity
        const top=before-seep/surfaceCapacity
        const air=depth[i]>dryDepth?0:surface===gravelSurface?.35:1
        // A dry cover can also draw moisture back from the buried ground.
        const rate=top<ambient?percolation[type]:air*drying[type]
        wet[i]=ambient+(top-ambient)*Math.exp(-rate*elapsed)
      }
      layer.deep=ambient+(layer.deep-ambient)*Math.exp(-deepDrain[subsoil]*elapsed)
      if(wet[i]!==before)sim.detail?.water(i,wet[i]-before,ambient)
      if((wet[i]*255|0)!==(before*255|0)){
        if(sim.fill[i]>0)sim.touch(i)
        else{
          sim.finishDirty.add(i)
          sim.wake(i)
        }
      }
      if(activeMoisture(wet[i],layer,surface)||depth[i]>dryDepth)soaked.set(i,layer)
    }
  }
}

function activeMoisture(wet,layer,surface){
  return layer.deep-layer.ambient>.001||(surface!==asphaltSurface&&Math.abs(wet-layer.ambient)>.001)
}

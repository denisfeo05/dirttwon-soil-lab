import {Pit,clamp,N,D} from './soil.js'
import {Settlement} from './earthwork.js'
import {Strata} from './strata.js'
import {Pavement} from './pavement.js'
import {TrackStamps} from './track-stamps.js'

// A parent owns 4 x 4 children. The outer two rows of parents on each
// side are a guard band around the 20 m render patch.
const blocks=104,side=blocks*4
const offsets=Array.from({length:16},(_,k)=>(k>>2)*side+(k&3))
const fields=['native','fill','pack','print','scar','crust','knifeHeading','depositHeading','looseSand','looseClay','soilType']
const recordWidth=fields.length+5
const cacheLimit=12000

export function refineWorld(world){
  if(!world.world||world.spacing!==D*4)throw new Error('Expected 20 cm construction grid')
  return world.detail??=new WorkGrid(world)
}

class WorkGrid{
  constructor(world){
    this.world=world
    const f=this.fine=new Pit(world.kind,world.seed,side)
    f.p=world.p;f.world=true;f.mixed=world.mixed;f.baseSoil=world.baseSoil
    f.cutFloor=world.cutFloor;f.half=world.half
    f.strata=world.strata?new Strata(side*side):null
    f.parentGrid=this
    this.cache=new Map()
    this.changed=new Set()
    this.stock=new Float64Array(9)
    this.mean=new Float64Array(9)
    this.move()
  }
  contains(x,z){
    return Math.abs(x-this.cx)<10&&Math.abs(z-this.cz)<10
  }
  local(i){
    const x=i%N-this.left,z=((i/N)|0)-this.top
    return x<0||x>=blocks||z<0||z>=blocks?-1:4*(z*side+x)
  }
  parent(j){
    return (this.top+Math.floor(j/(side*4)))*N+this.left+((j%side)>>2)
  }
  // Snapshot only worked groups. Coarse stock always stays authoritative
  // outside the window, even after eviction of the fine footprint history.
  remember(i){
    const f=this.fine,j=this.local(i)
    const roads=f.pavement.tiles.size>0&&f.pavement.tile(j)
    const data=new Float64Array(16*(recordWidth+(roads?9:0)))
    let k=0
    for(const offset of offsets){
      const a=j+offset
      for(const field of fields)data[k++]=f[field][a]
      data[k++]=f.wet[a]-this.world.wet[i]
      data[k++]=f.settlement.get(a)
      data[k++]=f.stamps.get(a)
      data[k++]=f.strata?.rubble[a]??0
      data[k++]=f.pending[a]
      if(roads){f.pavement.readStock(a,data,k);k+=9}
    }
    this.cache.delete(i)
    this.cache.set(i,data)
    if(this.cache.size>cacheLimit)this.cache.delete(this.cache.keys().next().value)
  }
  move(){
    const w=this.world,f=this.fine
    const origin=v=>clamp(Math.round((w.cell(v)-blocks/2)/20)*20,0,N-1-blocks)
    const left=origin(w.p.x),top=origin(w.p.z)
    if(left===this.left&&top===this.top)return
    for(const i of this.changed)this.remember(i)
    const previous=this.changed
    this.changed=new Set()
    this.left=left;this.top=top
    this.cx=(left+blocks/2)*w.spacing-w.half
    this.cz=(top+blocks/2)*w.spacing-w.half
    f.x0=left*w.spacing-w.half-D;f.z0=top*w.spacing-w.half-D
    f.pavement=new Pavement(side);f.pavement.clock=w.pavement.clock
    f.stamps=new TrackStamps(side);f.settlement=new Settlement(side)
    f.pending.fill(0);f.wall.fill(0)
    f.active.length=f.barrier.length=f.samples.length=f.sandFlows.length=0
    for(const edge of f.sandEdges)edge.fill(0)
    for(let z=0;z<blocks;z++)for(let x=0;x<blocks;x++){
      const i=(z+top)*N+x+left,j=4*(z*side+x)
      const saved=this.cache.get(i)
      const roads=saved?saved.length>recordWidth*16:w.pavement.tiles.size&&w.pavement.surface(i)
      if(saved){this.changed.add(i);this.cache.delete(i)}
      else if(roads)w.pavement.readStock(i,this.stock)
      const settle=w.settlement.get(i),stamp=w.stamps.get(i)
      const cut=w.datum[i]-w.native[i]
      let k=0
      for(let n=0;n<16;n++){
        const a=j+offsets[n]
        const ax=f.x0+(4*x+(n&3))*D,az=f.z0+(4*z+(n>>2))*D
        // Interpolate the immutable datum. Only excavation relative to it
        // counts as transported stock, so a change of window cannot mint dirt.
        f.datum[a]=w.sample(w.datum,ax,az)
        f.water[a]=w.water[i]
        if(f.strata){
          f.strata.parent[a]=w.strata.parent[i]
          f.strata.scale[a]=w.strata.scale[i]
        }
        let mark
        if(saved){
          for(const field of fields)f[field][a]=saved[k++]
          f.wet[a]=clamp(w.wet[i]+saved[k++],0,1)
          f.settlement.set(a,saved[k++])
          mark=saved[k++]
          if(f.strata)f.strata.rubble[a]=saved[k]
          k++
          if(saved[k++])f.wake(a)
          if(roads){f.pavement.writeStock(a,saved,k);k+=9}
        }else{
          f.native[a]=f.datum[a]-cut
          f.fill[a]=w.fill[i];f.wet[a]=w.wet[i];f.pack[a]=w.pack[i]
          f.print[a]=w.print[i];f.scar[a]=w.scar[i];f.crust[a]=w.crust[i]
          f.knifeHeading[a]=w.knifeHeading[i];f.depositHeading[a]=w.depositHeading[i]
          f.looseSand[a]=w.looseSand[i];f.looseClay[a]=w.looseClay[i]
          f.soilType[a]=w.soilType[i]
          if(f.strata)f.strata.rubble[a]=w.strata.rubble[i]
          if(settle)f.settlement.set(a,settle)
          mark=stamp
          if(w.pending[i])f.wake(a)
          if(roads)f.pavement.writeStock(a,this.stock)
        }
        if(mark)f.stamps.set(a,mark>>8,(mark&255)/256)
        f.reheight(a)
      }
    }
    for(const i of previous)if(this.local(i)<0)w.wake(i)
    this.revision=(this.revision??0)+1
  }
  // The whole map shares one runoff and drying calculation. Propagate
  // increments, preserving subcell moisture differences created by the blade.
  water(i,delta,ambient){
    const w=this.world,old=w.wet[i]-delta
    // Apply the same fractional drying to every child. Subtracting the
    // parent's average loss leaves an isolated wet clod permanently wet.
    const ratio=ambient===undefined||old===ambient?1:clamp((w.wet[i]-ambient)/(old-ambient),0,1)
    const j=this.local(i)
    if(j<0){
      const saved=this.cache.get(i)
      if(saved&&ratio!==1){
        const width=saved.length/16
        for(let k=fields.length;k<saved.length;k+=width)saved[k]*=ratio
      }
      return
    }
    const f=this.fine
    for(const offset of offsets){
      const a=j+offset
      f.water[a]=this.world.water[i]
      if(delta){
        f.wet[a]=clamp(w.wet[i]+(f.wet[a]-old)*ratio,0,1)
        if(f.fill[a])f.reheight(a)
        if(delta>0&&ambient===undefined)f.wake(a)
      }
    }
  }
  reduce(i,j){
    const f=this.fine,w=this.world
    const roads=f.pavement.tiles.size||w.pavement.tiles.size
    const oldWet=w.wet[i]
    let cut=0,fill=0,wet=0,pack=0,print=0,scar=0,crust=0,sand=0,clay=0,rock=0,sink=0,mark=0
    if(roads)this.mean.fill(0)
    for(const offset of offsets){
      const a=j+offset,v=f.fill[a]
      cut+=f.datum[a]-f.native[a]
      fill+=v;wet+=f.wet[a];pack+=f.pack[a];print+=f.print[a]
      scar+=f.scar[a];crust+=f.crust[a];sink+=f.settlement.get(a)
      sand+=v*f.looseSand[a];clay+=v*f.looseClay[a]
      if(f.strata)rock+=v*f.strata.rubble[a]
      if(!mark||offset===side+1)mark=f.stamps.get(a)
      if(roads){
        f.pavement.readStock(a,this.stock)
        for(let k=0;k<9;k++)this.mean[k]=k===4?Math.max(this.mean[k],this.stock[k]):this.mean[k]+this.stock[k]/16
      }
    }
    w.native[i]=w.datum[i]-cut/16
    w.fill[i]=fill/16;w.wet[i]=wet/16;w.pack[i]=pack/16;w.print[i]=print/16
    w.scar[i]=scar/16;w.crust[i]=Math.round(crust/16)
    w.settlement.set(i,sink/16)
    w.stamps.set(i,mark>>8,(mark&255)/256)
    w.knifeHeading[i]=f.knifeHeading[j+side+1];w.depositHeading[i]=f.depositHeading[j+side+1]
    if(fill>0){
      w.looseSand[i]=sand/fill;w.looseClay[i]=clay/fill
      if(w.strata)w.strata.rubble[i]=rock/fill
    }
    if(w.strata)w.soilType[i]=w.bed(i).type
    if(roads)w.pavement.writeStock(i,this.mean)
    w.drainage.cover(i,oldWet,w.wet[i])
    w.reheight(i);w.dirty.add(i)
    this.changed.add(i)
  }
  flush(){
    const {dirty,finishDirty}=this.fine
    if(!dirty.size&&!finishDirty.size)return
    for(let row=0;row<side;row+=4){
      let lo=side,hi=0
      for(let z=row;z<row+4;z++){
        lo=Math.min(lo,dirty.left[z],finishDirty.left[z])
        hi=Math.max(hi,dirty.right[z],finishDirty.right[z])
      }
      for(let x=lo&~3;x<=hi;x+=4){
        const j=row*side+x
        this.reduce(this.parent(j),j)
      }
    }
    dirty.clear();finishDirty.clear()
  }
  step(input){
    const w=this.world,f=this.fine
    if(Math.max(Math.abs(w.p.x-this.cx),Math.abs(w.p.z-this.cz))>2.8)this.move()
    f.vehicle=w.vehicle;f.driveLimit=w.driveLimit;f.ticks=w.ticks;f.line=w.line
    f.pavement.clock=w.pavement.clock
    f.step(input)
    w.line=f.line;w.windrowDrive=f.windrowDrive
    this.flush()
  }
}

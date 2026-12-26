import {beltTravel,bladePose,gauge,lipOffset,reach,shoePhase,shoePressure} from '../src/dozer-geometry.js'
import {vehicles,tyreLift,wheelSteer} from '../src/vehicles.js'
import {lookup,minReposeSlope,resolve,soilIds} from './soil-materials.js'
import {Drainage} from './drainage.js'
import {bearingLayer,bekkerSinkage,cuttingForce,edgeForce,faceHeight,Settlement,windrowDrag} from './earthwork.js'
import {creep,draftForce,gravity,resist,solveBelt} from './drive.js'
import {Pavement,asphaltSurface,basePacking,gravelSurface,spoilSurface} from './pavement.js'
import {TrackStamps,trackHeading} from './track-stamps.js'
import {Strata,stony} from './strata.js'
import {worldSoil} from './world.js'
export {defaultMoisture,moistures,resolve,soils} from './soil-materials.js'
// Lengths in metres. Stock and transfers use bank volume, independent of porosity.
export const D=.05,N=1001,A=D*D,half=25,dt=1/60
export const clamp=(v,l,h)=>Math.max(l,Math.min(v,h))
// Keep the initial knife 2.575 m behind the origin for the reference pass.
const startZ=2.575+reach(.17)+lipOffset
const sin=Math.sin,cos=Math.cos,lerp=(a,b,t)=>a+(b-a)*t
const infiltration=[.00016,.00031,.000055]
// Bound both the area of moving ground and the cost of the edge stencil.
const settleBudget=spacing=>Math.round(5000*(D/spacing)**1.4)
const faceReach=.85, fractureReach=.38
const faceSamples=[.10,.20,.35,.55,faceReach]
export const gravelFragment=3
function hash2(ix,iz,seed){
  let n=Math.imul(ix,374761393)+Math.imul(iz,668265263)+seed
  n=Math.imul(n^(n>>>13),1274126177)
  return ((n^(n>>>16))>>>0)/4294967296
}
function fade(t){return t*t*(3-2*t)}
function valueNoise(x,z,seed){
  const x0=Math.floor(x),z0=Math.floor(z),fx=fade(x-x0),fz=fade(z-z0)
  return lerp(lerp(hash2(x0,z0,seed),hash2(x0+1,z0,seed),fx),lerp(hash2(x0,z0+1,seed),hash2(x0+1,z0+1,seed),fx),fz)
}
function fbm(x,z,seed){
  return .55*valueNoise(x,z,seed)+.3*valueNoise(x*2.07,z*2.07,seed+19)+.15*valueNoise(x*4.13,z*4.13,seed+47)
}
// Accumulate horizontal spans across all physics steps since the last frame.
// A cell can move several times in one step, but only its final height is drawn.
class DirtyRows{
  constructor(N){
    this.sizeN=N
    this.left=new Uint16Array(N)
    this.right=new Uint16Array(N)
    this.clear()
  }
  clear(){
    this.left.fill(this.sizeN)
    this.right.fill(0)
    this.size=0
  }
  add(i){
    const N=this.sizeN
    const row=(i/N)|0,x=i%N
    if(this.left[row]===N)this.size++
    if(x<this.left[row])this.left[row]=x
    if(x>this.right[row])this.right[row]=x
  }
}
function dominantSoil(sand,clay){
  const earth=1-sand-clay
  return sand>earth&&sand>=clay?soilIds.sand:clay>earth?soilIds.clay:soilIds.earth
}
export class Pit{
  constructor(kind='earth',seed,side=N){
    this.side=side
    this.neighbors=[-1,1,-side,side,-side-1,side+1,side-1,1-side]
    this.kind=kind
    this.spacing=D;this.half=half;this.cutFloor=-.65
    this.vehicle=0
    const size=side*side
    this.h=new Float32Array(size)
    this.native=new Float64Array(size)
    this.fill=new Float64Array(size)
    this.wet=new Float32Array(size)
    this.pack=new Float32Array(size)
    this.print=new Float32Array(size)
    this.scar=new Float32Array(size)
    this.crust=new Uint8Array(size) // remaining native crust in quarter millimetres
    this.knifeHeading=new Uint8Array(size)
    this.depositHeading=new Uint8Array(size)
    this.datum=new Float32Array(size)
    this.wall=new Int8Array(size)
    this.soilType=new Uint8Array(size)
    // Share of the loose layer in bank volume. Loam is the remaining fraction.
    this.looseSand=new Float32Array(size)
    this.looseClay=new Float32Array(size)
    this.drainage=new Drainage(side)
    this.water=this.drainage.depth
    this.barrier=[]
    this.active=[];this.nextActive=[];this.pending=new Uint8Array(size)
    this.dirty=new DirtyRows(side)
    this.finishDirty=new DirtyRows(side)
    this.p={x:0,z:startZ,y:0,a:0,pitch:0,roll:0,speed:0,track:0,angle:0,lift:.17,target:.17,
      slip:0,load:0,cut:0,moved:0,turn:0,steer:0,tip:0,lean:0,shift:0,tandemL:0,tandemR:0,
      heap:0,trench:0,berm:0,cling:0,bias:0,grade:0,rip:0,ripTarget:0,
      command:0,rpm:760,twist:0,rolled:0,slipL:0,slipR:0,
      jack:0,press:0,trim:0}
    this.ticks=0
    this.samples=[]
    this.sandFlows=[]
    this.sandEdges=[new Float64Array(6),new Float64Array(6)]
    this.parcel=.45
    this.parcelGravel=0
    this.parcelSand=0;this.parcelClay=0
    if(side===N)this.reset(kind,null,seed)
  }
  material(i,table,loose){
    if(!this.mixed)return Math.fround(table[this.baseSoil](this.wet[i]))
    return this.mixedMaterial(i,table,loose??this.fill[i]>0)
  }
  mixedMaterial(i,table,loose){
    const wet=this.wet[i]
    if(!loose)return Math.fround(table[this.soilType[i]](wet))
    const sand=this.looseSand[i],clay=this.looseClay[i]
    if(sand===1)return Math.fround(table[soilIds.sand](wet))
    if(clay===1)return Math.fround(table[soilIds.clay](wet))
    if(sand===0&&clay===0)return Math.fround(table[soilIds.earth](wet))
    return Math.fround(table[soilIds.earth](wet)*(1-sand-clay)+table[soilIds.sand](wet)*sand+table[soilIds.clay](wet)*clay)
  }
  surfaceType(i){
    if(this.pavement.surface(i)===spoilSurface){
      const {sand,clay}=this.pavement.spoilMix(i)
      return dominantSoil(sand,clay)
    }
    if(!this.mixed||this.fill[i]<=0)return this.soilType[i]
    return dominantSoil(this.looseSand[i],this.looseClay[i])
  }
  bed(i){return this.strata?.bed(i,Math.max(0,this.datum[i]-this.native[i]))}
  stoneShare(i){
    if(!this.strata)return 0
    return this.fill[i]>.001?this.strata.rubble[i]:Number(this.bed(i)===stony)
  }
  bedStrength(i){
    if(!this.strata)return 1
    return this.fill[i]>.001?1+.58*this.strata.rubble[i]:this.bed(i).strength
  }
  bulkAt(i){
    return this.material(i,lookup.bulk)
  }
  fillWet(moisture,seed){
    if(moisture!=null){
      this.wet.fill(clamp(moisture,0,1))
      this.seed=seed??this.seed??1
    }else{
      const next=seed??((Math.random()*1e9)|0)
      this.seed=next
      const {spacing,half}=this
      for(let row=0;row<N;row++)for(let col=0;col<N;col++){
        const i=row*N+col,x=col*spacing-half,z=row*spacing-half
        const n=clamp((fbm(x/5.2,z/5.2,next)-.5)*1.85+.5,0,1)
        const type=this.soilType[i]
        this.wet[i]=type===soilIds.sand?clamp(.06+.52*n**1.35,.05,.78)
          :type===soilIds.clay?clamp(.22+.70*n+(this.mixed?.15:0),.12,.95)
          :clamp(.08+.80*n,.05,.94)
      }
    }
    let sum=0
    for(const wet of this.wet)sum+=wet
    this.moisture=sum/this.wet.length
    this.mat=resolve(this.kind,this.moisture)
  }
  resetTrial(kind,wet,spacing=D){
    this.reset(kind,wet,31,undefined,spacing,undefined,true)
  }
  reset(kind=this.kind,moisture=null,seed,terrain,spacing=D,terrainSoil,referencePile=false){
    this.detail=null
    this.kind=kind
    this.spacing=spacing
    this.world=Boolean(terrain&&spacing!==D)
    const half=this.half=spacing*(N-1)/2
    this.x0=this.z0=-half
    this.cutFloor=this.world?-8:-.65
    this.mixed=Boolean(terrainSoil)
    this.strata=terrainSoil===worldSoil?new Strata(this.h.length):null
    this.parcelRock=0
    const type=this.baseSoil=soilIds[kind]
    if(terrainSoil){
      for(let row=0;row<N;row++)for(let col=0;col<N;col++){
        this.soilType[row*N+col]=terrainSoil(col*spacing-half,row*spacing-half)
      }
    }else this.soilType.fill(type)
    this.looseSand.fill(Number(type===soilIds.sand))
    this.looseClay.fill(Number(type===soilIds.clay))
    this.parcelSand=Number(type===soilIds.sand)
    this.parcelClay=Number(type===soilIds.clay)
    this.parcel=moisture??.45
    this.parcelGravel=0
    this.pavement=new Pavement(N)
    this.settlement=new Settlement(N)
    this.fillWet(moisture,seed)
    this.drainage.reset()
    this.stamps=new TrackStamps(N)
    this.print.fill(0);this.pack.fill(0);this.scar.fill(0);this.wall.fill(0)
    this.knifeHeading.fill(0)
    this.depositHeading.fill(0)
    for(const edge of this.sandEdges)edge.fill(0)
    this.pending.fill(0);this.barrier.length=this.active.length=this.nextActive.length=this.samples.length=this.sandFlows.length=0
    this.dirty.clear()
    this.finishDirty.clear()
    this.ticks=0
    Object.assign(this.p,{x:0,z:startZ,y:0,a:0,cut:0,moved:0})
    this.setVehicle(this.vehicle)
    for(let row=0;row<N;row++)for(let col=0;col<N;col++){
      const i=row*N+col,x=col*spacing-half,z=row*spacing-half
      const noise=.012*sin(2*x+z)*cos(3*z-x)+.004*sin(x*11+z*2)+.003*cos(x*2+z*9)
      const soil=this.soilType[i]
      this.strata?.seed(i,x,z,soil)
      const skin=soil===soilIds.sand?14*this.wet[i]:soil===soilIds.clay?21:30
      this.crust[i]=Math.round(4*skin*(.77+.22*sin(x*1.1+z*.91)))
      if(terrain){
        this.h[i]=this.native[i]=terrain(x,z)+noise*.45
        this.fill[i]=0
        continue
      }
      const slope=referencePile ? .57 : this.material(i,lookup.slope,false)*.86
      const base=noise
      const ridge=Math.max(0,Math.abs(x)-1.12)
      const r=Math.sqrt(ridge*ridge+(z+1.32)**2)
      const pile=Math.max(0,Math.min(1.64,(3.12-r)*slope),
        1.94-slope*1.18*Math.hypot(x+10,z+8),1.48-slope*1.22*Math.hypot(x-11,z+5))
      this.native[i]=base
      const looseHeight=pile*(1+.024*sin(3*x+z)*cos(3*z)+.011*sin(8*z+3*x))
      this.h[i]=base+looseHeight
      this.fill[i]=looseHeight/this.material(i,lookup.bulk,false)
    }
    this.datum.set(this.native)
    this.initial=this.volume()
    this.allDirty=true
  }
  setVehicle(index){
    this.vehicle=index
    this.windrowDrive=0
    const {blade,wheels,scarifier}=vehicles[index]
    this.driveLimit=this.half-(wheels?5.3:4.7)
    const p=this.p
    p.x=clamp(p.x,-this.driveLimit,this.driveLimit)
    p.z=clamp(p.z,-this.driveLimit,this.driveLimit)
    Object.assign(p,{pitch:0,roll:0,speed:0,track:0,angle:blade.angle,lift:blade.lift,target:blade.lift,
      slip:0,load:0,turn:0,steer:0,tip:0,lean:0,shift:0,tandemL:0,tandemR:0,
      heap:0,trench:0,berm:0,cling:0,bias:0,grade:0,
      rip:scarifier?scarifier.lift:0,ripTarget:0,command:0,rpm:760,twist:0,rolled:0,slipL:0,slipR:0,frontRoll:0,
      jack:0,press:0,trim:0})
    this.line=null
  }
  volume(layer='soil'){
    const area=this.spacing**2
    if(layer!=='soil')return this.pavement.volume(layer,area)
    let total=0
    for(let i=0;i<this.h.length;i++)total+=this.native[i]+this.fill[i]
    return total*area+this.pavement.volume(layer,area)
  }
  height(x,z,baseOnly=false){
    if(this.detail?.contains(x,z))return this.detail.fine.height(x,z,baseOnly)
    const height=this.sample(this.h,x,z)
    if(!baseOnly||!this.pavement.tiles.size)return height
    return height-this.sample(null,x,z)
  }
  sample(field,x,z){
    const N=this.side
    const {spacing,x0,z0}=this
    const u=clamp((x-x0)/spacing,0,N-1.001),v=clamp((z-z0)/spacing,0,N-1.001)
    const j=(v|0)*N+(u|0),fx=u%1,fz=v%1
    if(field)return lerp(lerp(field[j],field[j+1],fx),lerp(field[j+N],field[j+N+1],fx),fz)
    const p=this.pavement
    return lerp(lerp(p.height(j),p.height(j+1),fx),lerp(p.height(j+N),p.height(j+N+1),fx),fz)
  }
  cell(x,origin=this.x0){return clamp(Math.round((x-origin)/this.spacing),0,this.side-1)}
  index(x,z){return this.cell(z,this.z0)*this.side+this.cell(x)}
  moistureAt(x,z){
    const grid=this.detail?.contains(x,z)?this.detail.fine:this
    return grid.wet[grid.index(x,z)]
  }
  moistureBelow(i){
    if(this.parentGrid)return this.parentGrid.world.moistureBelow(this.parentGrid.parent(i))
    return this.drainage.below(i,this.wet[i])
  }
  emitSample(i,vx,vz,depth,track=false){
    const type=this.parcelGravel>=.5||this.parcelRock>.35?gravelFragment:dominantSoil(this.parcelSand,this.parcelClay)
    this.samples.push([i,vx,vz,depth,type,this.parcel,track])
  }
  sandTransfer(from,to,amount,mode,edgeSide=0,sample=true){
    const N=this.side
    if(from===to||amount<=1e-6||this.parcelSand<.55||this.parcelGravel>=.5)return
    const volume=amount*this.spacing**2
    if(edgeSide){
      const edge=this.sandEdges[Number(edgeSide>0)]
      edge[0]+=volume
      edge[1]+=(from%N)*volume;edge[2]+=((from/N)|0)*volume
      edge[3]+=(to%N)*volume;edge[4]+=((to/N)|0)*volume
      edge[5]+=this.parcel*volume
    }
    const flows=this.sandFlows
    if(sample&&flows.length<240)flows.push([from,to,volume,this.parcel,mode])
  }
  rainAt(x,z,radius=9,depth=.055){
    this.drainage.rain(this,x,z,radius,depth)
  }
  roadSection(x,z){
    if(this.detail?.contains(x,z))return this.detail.fine.roadSection(x,z)
    const i=this.index(x,z)
    return {...this.pavement.section(i),base:this.height(x,z,true),basePack:this.pack[i]}
  }
  surfaceWorkZone(){
    const p=this.p
    return {x:p.x-3.8*sin(p.a),z:p.z-3.8*cos(p.a),angle:p.a,width:1.9,length:2}
  }
  surfaceWork(action){
    if(this.detail){
      this.detail.move()
      const area=this.detail.fine.surfaceWork(action)
      this.detail.flush()
      return area
    }
    const {x,z,angle,width,length}=this.surfaceWorkZone()
    let cells=0
    this.patch(x,z,angle,width,length,i=>{
      let changed=false
      if(action==='compact'){
        if(this.pavement.surface(i))changed=this.pavement.compact(i,.46)
        else if(this.pack[i]<1){
          this.pack[i]=Math.min(1,this.pack[i]+.46)
          changed=true
        }
      }else if(action==='mill')changed=this.pavement.mill(i)
      else if((action==='gravel'||action==='asphalt')&&this.pack[i]>=basePacking)
        changed=this.pavement.lay(i,action)
      if(changed){
        this.touch(i)
        cells++
      }
    })
    return cells*this.spacing**2
  }
  wake(i){
    if(this.detail&&this.detail.local(i)>=0)return
    if(!this.pending[i]){this.pending[i]=1;this.active.push(i)}
  }
  reheight(i){
    this.h[i]=this.native[i]-this.settlement.get(i)+this.fill[i]*this.expansion(i)+this.pavement.height(i)
  }
  touch(i){
    this.reheight(i)
    if(this.detail&&this.detail.local(i)<0)this.detail.cache.delete(i)
    this.dirty.add(i)
    this.wake(i)
  }
  expansion(i){return 1+(this.bulkAt(i)-1)*(1-this.pack[i])}
  // Friction of a paved surface; soil uses cohesion and friction in bearing().
  pavedGrip(i,surface){
    return surface===asphaltSurface?.93-Math.min(this.water[i]*8,.30):.81-Math.min(this.water[i]*3,.14)
  }
  setParcel(i,loose,cut){
    const amount=loose+cut
    this.parcelGravel=0
    this.parcelRock=0
    if(amount<=0)return
    this.parcel=this.wet[i]
    if(!this.mixed)return
    if(this.strata){
      this.parcelSand=loose*this.looseSand[i]/amount
      this.parcelClay=loose*this.looseClay[i]/amount
      this.parcelRock=loose*this.strata.rubble[i]/amount
      if(cut>0)this.strata.excavate(this,i,cut,amount)
      return
    }
    const type=this.soilType[i]
    this.parcelSand=(loose*this.looseSand[i]+(type===soilIds.sand?cut:0))/amount
    this.parcelClay=(loose*this.looseClay[i]+(type===soilIds.clay?cut:0))/amount
  }
  nativeCut(i,depth){
    if(depth<=0)return 0
    const settlement=this.settlement.get(i)
    const cut=clamp(depth,0,Math.max(0,this.native[i]-settlement-this.cutFloor))
    if(cut>0&&this.crust[i])this.crust[i]=Math.max(0,this.crust[i]-Math.max(1,Math.round(cut*4000)))
    if(!settlement||!cut)return cut
    // The part removed from the compressed layer expands back to bank volume.
    const fraction=Math.min(1,cut/(bearingLayer-settlement))
    const recovered=settlement*fraction
    this.settlement.set(i,settlement-recovered)
    return cut+recovered
  }
  crustStrength(i){
    return this.crust[i]*.002*Math.max(0,1-this.fill[i]/.027)*Math.max(0,1-this.wet[i]*1.12)
  }
  markFace(i,cut){
    const N=this.side
    const old=this.scar[i]
    this.scar[i]=Math.max(old,Math.min(1,.72+cut*3.5))
    if(old>=.72)return
    const col=i%N,row=(i/N)|0
    const span=Math.max(1,Math.floor(.16/this.spacing))
    for(let k=1;k<=span;k++){
      const scar=.38*(1-.5*k/span)
      if(col>=k)this.scar[i-k]=Math.max(this.scar[i-k],scar)
      if(col+k<N)this.scar[i+k]=Math.max(this.scar[i+k],scar)
      if(row>=k)this.scar[i-k*N]=Math.max(this.scar[i-k*N],scar)
      if(row+k<N)this.scar[i+k*N]=Math.max(this.scar[i+k*N],scar)
    }
  }
  remove(i,d,markScar=false){
    const N=this.side
    const paved=this.pavement.tiles.size?this.pavement.cut(i,d):null
    if(paved)d=paved.depth
    const expansion=this.expansion(i)
    const f=Math.min(this.fill[i],d/expansion)
    const cut=this.nativeCut(i,d-f*expansion)
    this.setParcel(i,f,cut)
    const roadGravel=paved?.gravel??0,spoil=paved?.spoil??0
    const earth=f+cut,amount=earth+roadGravel+spoil
    if(paved){
      if(amount<=0)return 0
      this.parcelGravel=roadGravel/amount
      if(spoil>0){
        this.parcel=this.wet[i]
        this.parcelSand=(earth*this.parcelSand+spoil*paved.sand)/(earth+spoil)
        this.parcelClay=(earth*this.parcelClay+spoil*paved.clay)/(earth+spoil)
      }
    }
    this.fill[i]-=f;this.native[i]-=cut
    if(f>0&&this.fill[i]<1e-8)this.wet[i]=this.moistureBelow(i)
    if(markScar&&earth>0&&d>.004)this.stamps.set(i,0,0)
    if(cut>0){
      this.pack[i]*=Math.max(0,1-cut/bearingLayer)
      if(markScar)this.wet[i]+=(this.moistureBelow(i)-this.wet[i])*Math.min(1,cut/.06)
    }
    else if(f>0&&this.fill[i]<1e-8)this.pack[i]=0
    this.touch(i)
    if(cut>0){
      // Only tool cuts mint a fresh face. Gravity collapse must not re-arm cohesion.
      if(markScar)this.markFace(i,cut)
      const x=i%N,z=(i/N)|0
      if(x>0)this.wake(i-1)
      if(x<N-1)this.wake(i+1)
      if(z>0)this.wake(i-N)
      if(z<N-1)this.wake(i+N)
    }
    return amount
  }
  add(i,v,wet=this.parcel,source=i){
    const N=this.side
    if(v<=0)return
    if(this.pavement.tiles.size||this.parcelGravel>0){
      const soil=this.pavement.deposit(i,v,this.parcelGravel,this.parcelSand,this.parcelClay)
      if(soil<=0){this.touch(i);return}
      v=soil
    }
    const fill=this.fill[i],oldWet=this.wet[i]
    if(source!==i&&v>Math.max(.00015,.018*Math.min(fill,.12))){
      const dx=i%N-source%N,dz=((i/N)|0)-((source/N)|0)
      this.depositHeading[i]=trackHeading(Math.atan2(dx,dz))
    }else if(fill<.0002)this.depositHeading[i]=0
    this.wet[i]=fill+v>1e-8?(oldWet*fill+wet*v)/(fill+v):wet
    if(!this.parentGrid)this.drainage.cover(i,oldWet,this.wet[i])
    if(this.mixed){
      if(this.strata)this.strata.rubble[i]=(fill*this.strata.rubble[i]+v*this.parcelRock)/(fill+v)
      this.looseSand[i]=(fill*this.looseSand[i]+v*this.parcelSand)/(fill+v)
      this.looseClay[i]=Math.min(1-this.looseSand[i],(fill*this.looseClay[i]+v*this.parcelClay)/(fill+v))
    }
    this.pack[i]*=fill/(fill+v)
    this.print[i]*=Math.max(0,1-v*13)
    this.fill[i]+=v
    this.touch(i)
  }
  // Rasterise a rotated rectangle. u is across the lip and v is forward.
  patch(x,z,a,w,l,fn){
    const N=this.side
    const c=cos(a),s=sin(a)
    const dx=Math.abs(c)*w+Math.abs(s)*l,dz=Math.abs(c)*l+Math.abs(s)*w
    const {spacing,x0,z0}=this
    const l0=this.cell(x-dx),l1=this.cell(x+dx)
    for(let j=this.cell(z-dz,z0),end=this.cell(z+dz,z0);j<=end;j++){
      const b=j*spacing+z0-z
      for(let k=l0;k<=l1;k++){
        const d=k*spacing+x0-x,u=d*c-b*s,v=-d*s-b*c
        if(Math.abs(u)<=w&&Math.abs(v)<=l)fn(j*N+k,u,v)
      }
    }
  }
  // Sample the same physical distances from the lip on either grid. Account
  // for the first half cell between the lip and the high node.
  faceExcess(src,dx,dz,step,slope){
    const N=this.side
    const row=(src/N)|0,col=src%N,h=this.h,offset=dz*N+dx
    let excess=0
    for(const run of faceSamples){
      const sample=run/step+.5,k=Math.floor(sample),t=sample-k
      const x=col+(k+1)*dx,z=row+(k+1)*dz
      if(x<0||x>=N||z<0||z>=N)break
      const low=lerp(h[src+k*offset],h[src+(k+1)*offset],t)
      excess=Math.max(excess,h[src]-low-slope*run)
    }
    return excess
  }
  collapseBlock(src,dst,dx,dz,step,overload,fractured){
    const N=this.side
    if(fractured.has(src))return
    const h=this.h,offset=dst-src,row=(src/N)|0,col=src%N
    const floor=h[dst],drop=Math.min(.32,.08+overload*.38)
    let deposit=dst
    for(let k=0;k*step<fractureReach;k++){
      const x=col-k*dx,z=row-k*dz
      if(x<0||x>=N||z<0||z>=N)break
      const i=src-k*offset
      if(this.detail&&(this.detail.local(i)>=0||this.detail.local(deposit)>=0))break
      if(this.pavement.surface(i)||this.fill[i]>.001||this.wall[i]*this.wall[dst]<0)break
      if(fractured.has(i)||h[i]<floor+.08)continue
      const start=k*step,end=Math.min(start+step,fractureReach)
      const share=(end-start)/step*(1-(start+end)/(2*fractureReach))
      const depth=Math.min(h[i]-floor,drop*share)
      const amount=this.remove(i,depth)
      if(amount<=0)continue
      fractured.add(i)
      this.scar[i]*=.32
      this.add(deposit,amount,this.parcel,i)
      if(k===0&&this.samples.length<280)this.emitSample(i,dx*.4,dz*.4,drop)
      const xToe=col+(k+2)*dx,zToe=row+(k+2)*dz
      const next=deposit+offset
      if(deposit===src+(k+1)*offset&&xToe>=0&&xToe<N&&zToe>=0&&zToe<N&&
        h[next]<h[src]&&this.wall[next]*this.wall[deposit]>=0)deposit=next
    }
  }
  // Relax downhill pairs. Alternate neighbour order to avoid a preferred
  // flow direction. Ground behind the steel face cannot receive the wedge.
  settle(){
    const N=this.side
    const list=this.active,h=this.h,spacing=this.spacing
    const pavement=this.pavement.tiles.size?this.pavement:null
    this.active=this.nextActive
    this.active.length=0
    this.nextActive=list
    const start=this.ticks%8
    const tolerance=.027*spacing
    const minDrop=spacing*minReposeSlope+tolerance
    // Flux per unit edge length uses the slope, not the height difference.
    // Dividing by the cell width again converts that flux to a height change.
    const flowScale=(D/spacing)**2
    let fractured
    const limit=Math.min(list.length,settleBudget(spacing))
    // Keep deferred cells ahead of new work so the blade cannot starve a distant slope.
    for(let k=limit;k<list.length;k++)this.active.push(list[k])
    for(let k=0;k<limit;k++){
      const i=list[k]
      this.pending[i]=0
      if(this.detail&&this.detail.local(i)>=0)continue
      if(i<=N||i>=N*(N-1)||i%N===0||i%N===N-1)continue
      for(let m=0;m<8;m++){
        const n=(start+m)%8,j=i+this.neighbors[n]
        if(this.detail&&this.detail.local(j)>=0)continue
        if(this.wall[i]*this.wall[j]<0)continue
        const delta=h[i]-h[j],drop=Math.abs(delta)
        if(drop<=.14*spacing+.003)continue
        const src=delta>0?i:j,dst=src===i?j:i
        const step=spacing*(n<4?1:Math.SQRT2)
        // Dry, untracked shoulders creep into the compacted track print.
        const rutDrop=drop-step*(.14+.24*this.pack[src])-.003
        if(rutDrop>0&&drop<.10&&this.print[dst]>.29&&this.print[src]<.20&&
           (this.pack[dst]>this.pack[src]+.08||this.settlement.get(dst)>.004)&&
           this.wet[src]<.29&&this.soilType[src]===soilIds.sand&&
           (!this.mixed||this.fill[src]===0||this.looseSand[src]>.7)&&
           (!pavement||(!pavement.surface(src)&&!pavement.surface(dst)))){
          const amount=this.remove(src,Math.min(rutDrop*.23*flowScale,.010))
          this.add(dst,amount,this.parcel,src)
          if((src+this.ticks)%17===0)this.sandTransfer(src,dst,amount,'slope')
          continue
        }
        if(drop<=minDrop)continue
        const surface=pavement?pavement.surface(src):0
        if(surface){
          if(surface===asphaltSurface)continue
          const gravel=surface===gravelSurface
          const slope=gravel?.75+.18*pavement.gravelPackAt(src):.62
          const excess=Math.abs(delta)-step*slope-tolerance
          if(excess>0){
            const depth=Math.min(excess*(gravel?.34:.24)*flowScale,pavement.mobile(src))
            const amount=this.remove(src,depth)
            this.add(dst,amount,this.parcel,src)
            if(amount>0&&this.samples.length<280&&(src+this.ticks)%31===0)this.emitSample(src,0,.12,excess)
          }
          continue
        }
        const loose=this.fill[src]>.001
        const slope=this.material(src,lookup.slope,loose)+(loose?this.material(src,lookup.packSlope)*this.pack[src]:0)
        const diff=Math.abs(delta)-step*slope-tolerance
        if(diff<=0)continue
        const scar=this.scar[src]
        if(!loose){
          const limit=faceHeight(this.material(src,lookup.cohesion,false),this.material(src,lookup.friction,false),
            this.material(src,lookup.hold,false),scar,this.material(src,lookup.unitWeight,false))
          const dx=dst%N-src%N,dz=((dst/N)|0)-((src/N)|0)
          const excess=this.faceExcess(src,dx,dz,step,slope)-limit
          if(excess<=0)continue
          if(limit>=.45){
            this.collapseBlock(src,dst,dx,dz,step,excess,fractured??=new Set())
            continue
          }
        }
        const flow=this.material(src,lookup.flow)
        const cave=loose?1:.6+.9*(1-scar)+Math.max(0,this.wet[src]-.5)*.85
        const depth=Math.min(diff*flow*cave*flowScale,loose?this.fill[src]:.042*(D/spacing)*(1-.6*scar))
        const amount=this.remove(src,depth)
        this.add(dst,amount,this.parcel,src)
        if(this.parcelSand>.55&&(src+this.ticks)%29===0)this.sandTransfer(src,dst,amount,'slope')
        if(!loose&&amount>0){
          // A failed face fractures its neighbours and exposes more soil.
          this.scar[src]*=.6
          if(src%N>0)this.scar[src-1]*=.93
          if(src%N<N-1)this.scar[src+1]*=.93
          if(src>=N)this.scar[src-N]*=.93
          if(src<N*(N-1))this.scar[src+N]*=.93
        }
        if(!loose&&this.samples.length<280&&(src+this.ticks)%31===0){
          this.emitSample(src,0,.12,diff)
        }
      }
    }
  }
  // Weather fresh trench walls a few rows per tick so collapse can arrive later.
  weather(){
    const N=this.side
    const rows=Math.round(14*N/1001)
    for(let r=0;r<rows;r++){
      const row=(this.ticks*rows+r)%N
      if(row===0||row===N-1)continue
      for(let col=1;col<N-1;col++){
        const i=row*N+col,scar=this.scar[i]
        if(scar<.001||this.detail&&this.detail.local(i)>=0)continue
        const wet=this.wet[i],stick=this.material(i,lookup.stick,false)
        const before=scar
        this.scar[i]*=1-(.014+.055*(1-stick)+.045*Math.max(0,wet-.35))
        if(this.scar[i]<.002)this.scar[i]=0
        if(before>=.002){
          this.wake(i)
          if((before*255|0)!==(this.scar[i]*255|0)&&this.datum[i]-this.native[i]>.001)this.finishDirty.add(i)
        }
      }
    }
  }
  // Strength of the soil a tool has to break, and how much of it is firm.
  // Loose fill only loads the wedge; packed fill counts as firm in proportion.
  ground(i,y,out){
    const surface=this.pavement.surface(i),top=this.h[i]-y
    out.height=top
    if(surface===asphaltSurface){
      out.firm=top;out.cohesion=120000;out.friction=.8
      return out
    }
    if(surface===gravelSurface){
      out.firm=top*.5;out.cohesion=2500;out.friction=.75
      return out
    }
    const pack=this.pack[i],loose=this.fill[i]*this.expansion(i)*(1-pack)
    const buried=Math.max(0,this.datum[i]-this.native[i])
    out.firm=top-loose
    out.cohesion=this.material(i,lookup.cohesion)*this.material(i,lookup.strength)*this.bedStrength(i)*(1+.7*pack)*(1+Math.min(.8,buried*1.35))
    out.friction=this.material(i,lookup.friction)
    return out
  }
  edgePose(){
    const p=this.p,tool=vehicles[this.vehicle].blade
    if(!vehicles[this.vehicle].wheels)return bladePose(p)
    const a=p.a+p.angle,shift=p.shift||0
    return {x:p.x+tool.z*sin(p.a)+tool.edge*sin(a)+shift*cos(a),z:p.z+tool.z*cos(p.a)+tool.edge*cos(a)-shift*sin(a),
      base:p.y-tool.z*sin(p.pitch)+p.lift,angle:a,slope:sin(p.roll+p.tip),span:1}
  }
  // The cylinders push the edge down with a limited force. When the ground does
  // not yield, their stroke lifts the nose instead, up to a short travel.
  // Returns how far the edge really went down.
  pressEdge(stroke,distance){
    const p=this.p,{drive,blade}=vehicles[this.vehicle]
    const {x,z,base,angle,slope,span}=this.edgePose(),s=sin(angle),c=cos(angle)
    const moving=clamp(distance/dt/.35,0,1),soil={}
    let force=0,depth=0
    const width=2*blade.halfWidth*span,n=11
    for(let k=0;k<n;k++){
      const u=(k/(n-1)-.5)*width*.96,front=.07-blade.sweep*Math.max(0,Math.abs(u)-blade.wingStart)
      this.ground(this.index(x+c*u-s*front,z-s*u-c*front),base+u*slope,soil)
      force+=edgeForce(soil.firm,soil.cohesion,soil.friction,moving)*width/n
      depth=Math.max(depth,soil.firm)
    }
    const old=p.jack,arm=drive.edgeArm
    // Raising first lets the nose back down.
    let gap=Math.max(0,old*arm+stroke)
    if(gap>0){
      const yielding=clamp(1-force/drive.press,0,1)
      gap-=Math.min(gap,dt*.72*yielding+(depth<=0?dt*.72:0))
    }
    // Moving onto harder ground makes the edge climb until the force fits.
    if(distance>0&&force>drive.press)gap+=Math.min(Math.max(0,depth),distance*.4*Math.min(1,force/drive.press-1))
    const limit=.055*arm
    const stop=Math.max(0,gap-limit)
    gap=Math.min(gap,limit)
    if(stop>0&&stroke>0)p.lift+=Math.min(stop,stroke)
    p.jack=gap<1e-5?0:gap/arm
    p.press=gap>0?Math.min(force,drive.press):Math.min(force,drive.press)*clamp(stroke/dt/.2,0,1)
    p.pitch+=p.jack-old
    p.y+=(p.jack-old)*drive.support
    return stroke-Math.min(stop,Math.max(0,stroke))-(p.jack-old)*arm
  }
  // Tracks follow the floor cut by the blade, which would steepen every cut.
  // Follow the original ground trend at the depth set when the cut started.
  // Gradually blend back to the cylinders when the operator lifts or reverses.
  holdDepth(cutting){
    const p=this.p
    if(!cutting){
      this.line=null
      p.trim+=clamp(-p.trim,-dt*.5,dt*.5)
      return
    }
    const {x,z,base}=this.edgePose()
    const datum=this.sample(this.datum,x,z)
    const free=base-p.lift-p.jack*vehicles[this.vehicle].drive.edgeArm
    this.line??=free-datum
    const trim=clamp(datum+this.line-free,0,.5)
    p.trim+=clamp(trim-p.trim,-dt*.7,dt*.7)
  }
  blade(distance,vertical,yaw,roll,stroke,driving,lifting){
    const N=this.side
    const p=this.p
    const tool=vehicles[this.vehicle].blade
    const {halfWidth,wingStart,sweep,crest,spillDepth}=tool
    const wheels=vehicles[this.vehicle].wheels
    const {x,z,base,angle:a,slope,span}=this.edgePose()
    const s=sin(a),c=cos(a)
    const knife=trackHeading(a)
    const turn=p.turn*dt+yaw
    const advance=wheels?distance*cos(p.angle)+tool.z*p.turn*dt*sin(p.angle):
      (distance+reach(p.lift)-reach(p.lift+stroke))*cos(p.angle)-reach(p.lift)*p.turn*dt*sin(p.angle)
    const pushing=advance>.00015||Math.abs(turn)>.0002
    this.windrowDrive=!wheels&&driving&&pushing&&!lifting?Math.max(0,advance/dt):0
    // Fine grade even when the automatic depth correction raises the cylinders.
    const pressing=!lifting&&Math.abs(advance)<.007&&(Math.abs(advance)>.0002||vertical>.00012)
    const area=this.spacing**2
    // Workable moldboard pocket in m³ of the raised windrow.
    const capacity=4.8
    let resistance=0,heap=0,left=0,right=0,stickSum=0,stickN=0
    const cuts=[],slides=[],packs=[],soil={}
    // Forces act on a window ahead of the edge and are averaged over its length.
    const reachAhead=.4
    // On the large grid the trailing lip can pass between adjacent samples.
    // Taper the bite across the partially covered part of a coarse cell.
    const feather=Math.max(0,this.spacing-D)*.25
    for(const i of this.barrier){
      this.wall[i]=0
      this.wake(i)
    }
    this.barrier.length=0
    this.patch(x,z,a,halfWidth*span,1.12,(i,u,v)=>{
      const front=v-sweep*Math.max(0,Math.abs(u)-wingStart)
      if(front<-.19||front>1.05)return
      const y=base+u*slope
      const depth=this.h[i]-y
      const surface=this.pavement.surface(i)
      const mobile=surface?this.pavement.mobile(i):this.fill[i]
      // The moldboard holds soil only while the blade is driving into the pile.
      // A raised or idle lip lets the windrow slump, even if steel still overlaps it.
      if(!lifting&&pushing&&front<.13&&depth>.02&&this.h[i]<y+crest){
        this.wall[i]=front<-.017?-1:1
        this.barrier.push(i)
      }
      // Count only the pocket against the steel face, not the whole approach slope.
      if(front>.02&&front<.55&&depth>.05)heap+=Math.min(depth,crest)*area
      // A light finish pass packs and irons the surface instead of only relocating it.
      if(pressing&&front>-.06&&front<.22&&depth>-.02&&depth<.12){
        const bite=Math.max(0,depth+.01)
        if(bite>.0004||mobile>.002)packs.push([i,bite])
      }
      if(depth<.0001)return
      const step=advance+turn*u
      const buried=Math.max(0,this.datum[i]-this.native[i])
      const loose=mobile
      const hardness=surface===asphaltSurface?5.8:surface===gravelSurface?1.27:
        this.material(i,lookup.strength)*this.bedStrength(i)*(1+.7*this.pack[i])*(1+Math.min(.8,buried*1.35)+this.crustStrength(i))
      if(driving&&front>=0&&front<.82){
        this.ground(i,y,soil)
        const piled=Math.min(1.7,Math.max(0,soil.height-Math.max(0,soil.firm)))
        let r=area*windrowDrag(piled,soil.friction)
        if(front<reachAhead)r+=area/reachAhead*cuttingForce(Math.min(soil.firm,1.2),piled,
          soil.cohesion*(1+this.crustStrength(i)),soil.friction)
        r/=draftForce
        resistance+=r
        if(u<0)left+=r;else right+=r
        stickSum+=this.material(i,lookup.stick);stickN++
      }
      if(front<-.115-feather||front>.095){
        if(front>.095&&front<.73&&step>0&&loose>.004&&depth>.19){
          // Soil climbs the curved face and folds over the front of the wedge.
          // The blade angle dominates the exit; tilt and wing shape bias it further.
          const drift=clamp(-2.2*sin(p.angle)+.37*u+1.4*sin(p.tip),-1.6,1.6)
          const stick=this.material(i,lookup.stick),flow=this.material(i,lookup.flow)
          const turnover=step*depth*(.16+1.4*flow)*(1-this.pack[i]*.68)
          const share=Math.min(loose,turnover/(1+.9*stick))
          if(share>.0001)slides.push([i,u,front,share,drift,depth,stick])
        }
        return
      }
      // A reverse pass scrapes only loose fill. Cut first, then deposit,
      // so no parcel gets counted twice in the same sweep.
      const lower=Math.max(0,vertical-u*roll)
      const bite=step<0&&lower===0?Math.min(loose,-step*.42):lower+Math.max(0,step)*8.2/hardness
      const coverage=feather?clamp((front+.115+feather)/(2*feather),0,1):1
      const d=Math.min(depth*clamp((.085-front)/.123,0,1),bite*coverage)
      if(d>.00001)cuts.push([i,u,front,d,step<0&&lower===0,depth])
    })
    const deposit=(u,f,v,wet,from,sample=false)=>{
      const l=f+sweep*Math.max(0,Math.min(halfWidth,Math.abs(u))-wingStart)
      const to=this.index(x+c*u-s*l,z-s*u-c*l)
      this.add(to,v,wet,from)
      const side=Math.abs(u)>halfWidth*.78?Math.sign(u):0
      if(from!==undefined&&(side||sample))this.sandTransfer(from,to,v,side?'edge':'blade',side,sample)
    }
    let cut=0,bermVol=0
    for(const [i,u,f,d,drag,depth] of cuts){
      const native0=this.native[i]
      const amount=this.remove(i,d,true)
      const wet=this.parcel
      cut+=amount
      const takenNative=native0-this.native[i]
      if(takenNative>.0002)this.knifeHeading[i]=knife
      const dig=amount>1e-9?takenNative/amount:0
      // Deep native bite throws spoil onto the lips as berms, not only ahead.
      const deep=clamp((takenNative-.006)*14,0,1)*dig
      const stick=this.material(i,lookup.stick)
      const bermFrac=drag?0:deep*(.38+.22*stick)*(1-Math.abs(p.angle)*.35)
      const berm=amount*bermFrac,rest=amount-berm
      const drift=clamp(-sin(p.angle)*1.48+u*.16+1.1*sin(p.tip),-1,1)
      const spread=1.12-clamp(stick*.28,0,.46)
      const offset=drag?-.26:(.18+Math.min(.38,depth*.29))*spread
      if(rest>1e-8)for(let k=0;k<4;k++){
        const distance=offset*(.71+k*.24)
        const sample=k===2&&(i+this.ticks)%11===0
        deposit(u+drift*distance*.69,distance,rest*.25,wet,i,sample)
      }
      if(berm>1e-7){
        bermVol+=berm*area
        const out=Math.sign(u)||(u===0?(Math.sign(p.tip)||1):Math.sign(u))
        const lip=clamp(out*(2.08+.4*deep+Math.abs(u)*.12),-2.55,2.55)
        const bias=out*.12*Math.sin(p.tip)
        deposit(lip+bias,-.14-.1*deep,berm*.5,wet,i)
        deposit(lip*.92+bias,-.02,berm*.28,wet,i)
        deposit(lip*.78+bias,.1+.06*deep,berm*.22,wet,i)
        if(this.samples.length<320&&(i+this.ticks)%19===0){
          this.emitSample(i,out*.15*c-s*.05,-out*.15*s-c*.05,depth)
        }
      }
    }
    for(const [i,u,f,d,drift,depth,stick] of slides){
      // A yielding source can disappear after an earlier transfer this step.
      // Do not turn native ground into a parcel during windrow circulation.
      const surface=this.pavement.surface(i)
      const mobile=surface?this.pavement.mobile(i):this.fill[i]*this.expansion(i)
      if(mobile<=0)continue
      const amount=this.remove(i,Math.min(d,mobile)),wet=this.parcel
      const rise=clamp(depth/crest,0,1),overflow=clamp((depth-spillDepth)*1.3,0,1)
      const side=u+drift*(.12+.4*rise+.25*overflow)
      const landing=f+.075+.23*rise/(1+stick)
      const bunched=clamp(.24+.54*stick,.24,.9)
      deposit(side,landing,amount*bunched,wet,i,(i+this.ticks)%11===0)
      deposit(side+drift*.25,landing+.19,amount*(1-bunched),wet,i)
      if(amount>0&&this.samples.length<320&&(i+this.ticks)%17===0){
        this.emitSample(i,drift*c-s,-drift*s-c,depth)
      }
    }
    for(const [i,bite] of packs){
      if(this.pavement.surface(i)){
        if(this.pavement.compact(i,.07*(.4+bite*6)))this.touch(i)
        continue
      }
      const rate=this.material(i,lookup.packRate)
      this.pack[i]=Math.min(1,this.pack[i]+rate*.12*(.4+bite*6))
      this.print[i]=Math.min(1,this.print[i]+.1)
      if(bite>.02&&this.fill[i]>.006){
        const depth=Math.min(bite*.12,this.fill[i]*this.expansion(i))
        if(depth>1e-5){
          const amount=this.remove(i,depth),wet=this.parcel
          // A finishing pass feathers each small bite along its own lane.
          const dx=i%N*this.spacing+this.x0-x,dz=((i/N)|0)*this.spacing+this.z0-z
          const u=dx*c-dz*s
          deposit(u,.19,amount*.55,wet,i)
          deposit(u+.13,.16,amount*.225,wet,i)
          deposit(u-.13,.16,amount*.225,wet,i)
        }
      }else this.touch(i)
    }
    if(pushing)this.spill(x,z,a,base,c,s,slope,lifting)
    // Light windrows keep the old cutting draft. Only an overloaded moldboard
    // adds extra resistance so the machine bogs instead of swallowing more soil.
    if(driving)resistance+=Math.max(0,heap-capacity)*.7+Math.min(heap,capacity)*.04
    const stick=stickN?stickSum/stickN:this.material(this.index(x,z),lookup.stick)
    // Clay and wet loam film the moldboard. Raising or reversing lets it drop.
    const clingWant=pushing?Math.min(.9,heap*.14*stick+cut*stick*.03):p.cling*.7
    p.cling+=(clingWant-p.cling)*(lifting||advance<0?.28:.11)
    if(lifting)p.cling*=.84
    resistance+=p.cling*.35
    p.heap=heap
    p.berm=p.berm*.985+bermVol
    p.cut=cut*area
    p.moved+=p.cut
    p.load+=(resistance-p.load)*.17
    const split=left+right
    p.bias+=((split>1e-5?(right-left)/split:0)-p.bias)*.14
    // Measure behind the blade so the windrow in front cannot hide the floor.
    const tx=x+.55*s,tz=z+.55*c
    const floor=this.height(tx,tz)
    const bank=.5*(this.height(tx+(halfWidth+.7)*c,tz-(halfWidth+.7)*s)+this.height(tx-(halfWidth+.7)*c,tz+(halfWidth+.7)*s))
    p.trench+=(Math.max(0,bank-floor)-p.trench)*.22
  }
  scarify(travel){
    const cfg=vehicles[this.vehicle].scarifier
    if(!cfg||this.p.rip>-0.12)return 0
    const p=this.p,s=sin(p.a),c=cos(p.a)
    const tip=p.y+cfg.tip+p.rip-cfg.z*sin(p.pitch)
    const x=p.x+cfg.z*s,z=p.z+cfg.z*c
    const step=Math.abs(travel)
    if(step<.00008)return 0
    const area=this.spacing**2
    let resistance=0,cut=0
    this.patch(x,z,p.a,cfg.halfWidth,.34,(i,u,v)=>{
      const tooth=Math.min(Math.abs(u+.593),Math.abs(u),Math.abs(u-.593))
      if(tooth>.13||Math.abs(v)>.24)return
      const surface=this.pavement.surface(i)
      if(surface===asphaltSurface)return
      const depth=this.h[i]-tip
      if(depth<.004)return
      const hard=this.material(i,lookup.strength)*this.bedStrength(i)*(1+.85*this.pack[i])
      resistance+=area*hard*(.35+depth)
      const bite=step*(.62-tooth*2.4)/Math.max(.35,hard)
      const d=surface?Math.min(depth,bite,this.pavement.mobile(i)):Math.min(depth,bite)
      if(d<=.00002){
        if(!surface){
          this.pack[i]*=.9
          this.touch(i)
        }
        return
      }
      const amount=this.remove(i,d)
      cut+=amount
      if(!surface)this.pack[i]*=.12
      const wet=this.parcel
      this.add(i,amount*.7,wet)
      this.add(this.index(x+c*u-s*(v-.14),z-s*u-c*(v-.14)),amount*.3,wet,i)
      if(this.samples.length<320&&(i+this.ticks)%11===0)this.emitSample(i,-s,-c,depth)
    })
    p.moved+=cut*area*.2
    return resistance
  }
  spill(x,z,a,base,c,s,slope,lifting=false){
    const {halfWidth,wingStart,sweep,crest}=vehicles[this.vehicle].blade
    const extra=[],fans=[]
    this.patch(x,z,a,halfWidth+.12,1.85,(i,u,v)=>{
      const front=v-sweep*Math.max(0,Math.abs(u)-wingStart)
      if(front<.04)return
      const y=base+u*slope
      const over=this.h[i]-(y+crest)
      const surface=this.pavement.surface(i)
      const mobile=surface?this.pavement.mobile(i):this.fill[i]*this.expansion(i)
      if(front<=1.18&&over>.012&&mobile>0&&(!lifting||!surface&&this.surfaceType(i)===soilIds.sand))
        extra.push([i,u,front,Math.min(over,mobile)])
      if((lifting||this.windrowDrive>.05)&&!surface&&front>.10&&mobile>.025&&this.h[i]-y>crest*.55&&this.surfaceType(i)===soilIds.sand){
        // The rolling surface can still avalanche while the lip rises.
        // Find an open downhill path in front of the steel or past a wing.
        const run=.5,rest=this.material(i,lookup.slope)*run
        let to=i,excess=.018
        for(const lateral of [-1,-.707,0,.707,1]){
          const du=run*lateral,dv=run*(lateral===0?1:Math.abs(lateral)===1?0:.707)
          const j=this.index(x+c*(u+du)-s*(v+dv),z-s*(u+du)-c*(v+dv))
          const drop=this.h[i]-this.h[j]-rest
          if(drop>excess){excess=drop;to=j}
        }
        if(to!==i)fans.push([i,to,excess,rest])
      }
    })
    for(const [i,u,front,over] of extra){
      const flow=this.material(i,lookup.flow)
      const mobile=this.pavement.surface(i)?this.pavement.mobile(i):this.fill[i]*this.expansion(i)
      const amount=this.remove(i,Math.min(mobile,Math.min(over,.07)*(.5+flow*.55)))
      const wet=this.parcel
      const drift=clamp(-2.1*sin(this.p.angle)+.36*u,-1.3,1.3)
      const wing=clamp(u+.68*drift,-halfWidth-.55,halfWidth+.55)
      const reach=front+.22+.18*flow
      const to=this.index(x+c*wing-s*reach,z-s*wing-c*reach)
      this.add(to,amount*.62,wet,i)
      const side=Math.abs(wing)>halfWidth*.69?Math.sign(wing):0
      this.sandTransfer(i,to,amount*.62,'edge',side,(i+this.ticks)%9===0)
      this.add(this.index(x+c*u-s*(front+.38),z-s*u-c*(front+.38)),amount*.38,wet,i)
    }
    for(const [i,to,excess,rest] of fans){
      const available=this.fill[i]*this.expansion(i)
      const drop=Math.min(excess,this.h[i]-this.h[to]-rest)
      if(available<=0||drop<=0)continue
      const flux=Math.min(.085,drop*.44*this.material(i,lookup.flow))*(1-this.pack[i])
      const amount=this.remove(i,Math.min(available,flux))
      this.add(to,amount,this.parcel,i)
      if((i+this.ticks)%17===0)this.sandTransfer(i,to,amount,'slope')
    }
  }
  loadGround(i,pressure,width,exposure,slip){
    const pack=this.pack[i]
    const target=bekkerSinkage(pressure,width,this.material(i,lookup.kc),
      this.material(i,lookup.kPhi),this.material(i,lookup.sinkExponent),pack)
    const prior=this.settlement.get(i)
    // An unloaded track leaves its plastic settlement behind. Excavation
    // depth is kept separately and cannot suppress a rut on a graded surface.
    const fill=this.fill[i]
    const stress=fill>0?Math.exp(-fill*this.expansion(i)/width):1
    const deeperWet=Math.max(0,this.moistureBelow(i)-this.wet[i])
    const sink=target*stress*(1+deeperWet*.65)
    const more=Math.min(Math.max(0,this.native[i]-prior-this.cutFloor),
      Math.max(0,sink-prior)*(1-Math.exp(-exposure*1.35)))
    if(more>1e-7)this.settlement.set(i,prior+more)
    const shear=target*slip*slip*exposure*.38
    // Motions below a micrometre per step only stamp the surface.
    if(shear>1e-6)return shear
    if(more>1e-7||fill>0)this.touch(i)
    else this.dirty.add(i)
    return 0
  }
  tracks(left,right){
    const N=this.side
    const p=this.p,{spacing,x0,z0}=this
    const motion=Math.min(1.35,Math.abs(left+right)*.775)
    const yaw=Math.min(1,Math.abs(p.turn)*1.8)
    const {mass,height,width,length}=vehicles[this.vehicle].drive
    const lean=clamp(height*Math.tan(p.roll)/(2*gauge),-.45,.45)
    const weightOnBelts=mass*gravity*cos(p.pitch)-p.press*.8
    if(Math.max(Math.abs(left),Math.abs(right))<.0001)return
    const heading=trackHeading(p.a)
    for(const side of [-1,1]){
      const x=p.x+side*gauge*cos(p.a),z=p.z-side*gauge*sin(p.a)
      const slip=side<0?p.slipL:p.slipR,spin=slip*slip
      const travel=beltTravel(p.track,p.twist,side)
      const driven=Math.abs(side<0?left:right)
      const groundTravel=Math.abs(p.speed+side*p.turn*gauge)*dt
      const meanPressure=weightOnBelts*(.5-side*lean)/(width*length)
      const weight=Math.min(1,.42+.58*motion+Math.min(.4,driven*1.1)+spin*.2)
      this.patch(x,z,p.a,.438,1.56,(i,u,v)=>{
        const shoe=shoePressure(v,travel)
        const pressure=weight*(.74+.26*shoe)*(1+.18*yaw)
        const mark=Math.min(1-this.print[i],pressure*(.55+.45*motion))
        this.print[i]+=mark
        this.stamps.set(i,heading,shoePhase(v,travel),mark>.015)
        if(this.pavement.surface(i)){
          if(this.pavement.compact(i,pressure*(.025+motion*.04)))this.touch(i)
          else this.dirty.add(i)
          return
        }
        const rate=this.material(i,lookup.packRate)
        this.pack[i]=Math.min(1,this.pack[i]+pressure*rate*(.028+motion*.04))
        const contactPressure=meanPressure*(.82+.36*shoe)
        const exposure=groundTravel/length+driven*(spin+yaw*.22)
        const d=this.loadGround(i,contactPressure,width,exposure,Math.min(1,slip+yaw*.25))
        // Vibration from shoes weakens fresh trench walls under and beside the track.
        if(this.scar[i]>.01){
          this.scar[i]*=.9-.06*spin
          this.wake(i)
        }
        if(d>0){
          const out=Math.sign(u||side)
          const dx=out*.56-u+out*yaw*.12
          const j=this.index((i%N)*spacing+x0+cos(p.a)*dx,Math.floor(i/N)*spacing+z0-sin(p.a)*dx)
          const amount=this.remove(i,d)
          this.add(j,amount,this.parcel,i)
          if((i+this.ticks)%13===0)this.sandTransfer(i,j,amount,'track')
          if(this.samples.length<320&&spin>.18&&(i+this.ticks)%11===0){
            this.emitSample(i,out*.4*cos(p.a),out*-.4*sin(p.a),.18+spin,true)
          }
        }
      })
    }
  }
  // Three rear shanks shatter native ground into loose fill in place.
  rip(travel){
    const p=this.p
    if(p.rip<.28||Math.abs(travel)<.00012)return
    const down=clamp((p.rip-.26)/.74,0,1)
    const s=sin(p.a),c=cos(p.a)
    const tip=p.y+.12-down*.46
    let resist=0
    for(const u of [-1.34,0,1.34]){
      const x=p.x+u*c+3.12*s,z=p.z-u*s+3.12*c
      this.patch(x,z,p.a,.11,.28,(i)=>{
        if(this.pavement.surface(i))return
        const depth=this.h[i]-tip
        if(depth<.008)return
        const buried=Math.max(0,this.datum[i]-this.native[i])
        const hardness=this.material(i,lookup.strength)*this.bedStrength(i)*(1+.85*this.pack[i])*(1+Math.min(.9,buried*1.5))
        const bite=Math.min(depth,Math.abs(travel)*1.55/hardness)*down
        const take=bite>1e-5?this.nativeCut(i,bite):0
        if(take>0){
          this.setParcel(i,0,take)
          this.native[i]-=take
          this.add(i,take)
          this.pack[i]=0
          this.scar[i]=Math.min(1,this.scar[i]+.45)
          this.touch(i)
          resist+=take*hardness
          if(this.samples.length<320&&(i+this.ticks)%13===0)this.emitSample(i,0,.2,depth)
        }else{
          this.pack[i]*=1-down*.28
          this.touch(i)
        }
      })
    }
    p.load+=(resist*this.spacing**2*4.2-p.load)*.12
  }
  // Shear strength and rolling drag of the ground below one contact point.
  // Mohr–Coulomb: cohesion acts on the area, friction on the carried weight.
  bearing(x,z,weight,area,out){
    const i=this.index(x,z),surface=this.pavement.surface(i)
    if(surface===asphaltSurface||surface===gravelSurface){
      out.capacity+=weight*this.pavedGrip(i,surface)
      out.shearK+=.03
      out.drag+=weight*(surface===asphaltSurface?.025:.04)
      return
    }
    const loose=clamp(this.fill[i]/.06,0,1)*(1-this.pack[i])
    out.capacity+=area*this.material(i,lookup.cohesion)*(1-.65*loose)+weight*this.material(i,lookup.friction)
    out.shearK+=this.material(i,lookup.shearK)*(1+.6*loose)
    out.drag+=weight*(.02+this.material(i,lookup.rut)*(1.5-.6*this.pack[i])+.05*loose)
  }
  // Average of several points, so half a belt on a wet patch loses half the grip.
  groundUnder(points,weight,area,length){
    const n=points.length,out={capacity:0,shearK:0,drag:0,length}
    for(const [x,z] of points)this.bearing(x,z,weight/n,area/n,out)
    out.shearK/=n
    return out
  }
  // Shared engine state: the commanded speed ramps like a loaded transmission.
  throttle(gas,drive){
    const p=this.p,wanted=gas*(gas>0?drive.forward:drive.reverse)
    // A direction change drops demand above the real speed, then keeps ramping down.
    if(p.command*wanted<0)p.command=clamp(p.command,Math.min(0,p.speed),Math.max(0,p.speed))
    p.command=gas?p.command+clamp(wanted-p.command,-dt*3.1,dt*(p.command<0?3.1:2.6)):p.speed
    const spool=clamp(.4+(p.rpm-760)/1500,.4,1)
    return {stall:drive.stall*spool,power:drive.power*spool,governor:drive.governor}
  }
  // Load pulls the revolutions down from high idle; a lifted pedal returns to idle.
  rev(gas,power,drive){
    const p=this.p,load=clamp(power/drive.power,0,1)
    const wanted=gas?760+Math.min(1,Math.abs(gas))*(1340-480*load):760
    p.rpm+=(wanted-p.rpm)*.09
    if(Math.abs(wanted-p.rpm)<.5)p.rpm=wanted
  }
  driveDozer(gas,steer,drive){
    const p=this.p,s=sin(p.a),c=cos(p.a),{mass,width,length}=drive
    const weight=mass*gravity*cos(p.pitch)-p.press*.8,lean=clamp(drive.height*Math.tan(p.roll)/(2*gauge),-.45,.45)
    const working=gas!==0||steer!==0
    const engine=this.throttle(gas,drive)
    const top=gas<0?drive.reverse:drive.forward
    const hill=-mass*gravity*sin(Math.atan(p.grade))
    const blade=p.load*draftForce
    let force=hill,moment=0,drag=0,capacity=0,power=0
    const belts=[],slips=[]
    for(const side of [-1,1]){
      const points=[]
      for(let k=-2;k<=2;k++){
        const l=k*length/5
        points.push([p.x+side*gauge*c-l*s,p.z-side*gauge*s-l*c])
      }
      // A higher right side moves weight onto the left belt.
      const soil=this.groundUnder(points,weight*(.5-side*lean),width*length,length)
      capacity+=soil.capacity;drag+=soil.drag
      const ground=p.speed+side*p.turn*gauge
      if(!working){belts.push(ground);slips.push(0);continue}
      const command=clamp(p.command+side*steer*drive.steer*gauge,-top,top)
      // The differential passes braking power from the inner belt to the outer one.
      const share=.5*(1+.7*Math.abs(steer))
      const result=solveBelt(ground,command,{stall:engine.stall*.5,power:engine.power*share,governor:engine.governor*.5},soil)
      force+=result.force;moment+=side*gauge*result.force
      power+=Math.max(0,result.force*result.belt)
      belts.push(result.belt);slips.push(Math.abs(result.slip))
    }
    const ripping=p.rip>.28?p.rip*26000:0
    // Blade and ripper draft act only while they are driven into the ground.
    const speed=p.speed+force*dt/mass
    const draft=speed>0?blade+ripping:ripping
    const brake=working?0:Math.min(capacity,mass*drive.brake+Math.abs(hill))
    p.speed=resist(speed,drag+draft+brake,mass,dt)

    // The loaded end of the blade turns the machine towards itself. Belts must
    // also scrub sideways, which is why a tracked machine slows in a turn.
    const pull=p.speed>0?-Math.min(blade,capacity)*p.bias:0
    const scrub=capacity*length*.13
    const turn=p.turn+(moment+pull)*dt/drive.inertia
    p.turn=turn/(1+scrub*dt/(drive.inertia*Math.hypot(turn,.12)))
    if(!working)p.turn=resist(p.turn,capacity*gauge,drive.inertia,dt)
    else if(!steer&&Math.abs(p.turn)<1e-5)p.turn=0

    p.slipL=gas||steer?slips[0]:0;p.slipR=gas||steer?slips[1]:0
    p.slip=(p.slipL+p.slipR)/2
    this.rev(gas||steer*.6,power,drive)
    p.a+=p.turn*dt
    const side=p.speed>0?blade*sin(p.angle)*.7:0
    const slide=p.speed?Math.abs(p.speed)*creep(side-mass*gravity*sin(p.roll),capacity,.035)*dt:0
    const sn=sin(p.a),cs=cos(p.a)
    let d=p.speed*dt
    const x=p.x-d*sn+slide*cs,z=p.z-d*cs-slide*sn
    if(Math.max(Math.abs(x),Math.abs(z))>this.driveLimit)p.speed=d=0
    else{p.x=x;p.z=z}
    const left=belts[0]*dt,right=belts[1]*dt
    p.track+=(left+right)/2
    p.twist+=(right-left)/(2*gauge)
    return {d,left,right}
  }
  driveGrader(gas,steer,wheels,drive){
    const p=this.p,{mass,width,length}=drive
    const rear=(wheels.rear[0]+wheels.rear[1])/2,base=rear-wheels.front
    const weight=mass*gravity*cos(p.pitch)
    const front=Math.max(weight*.06,weight*drive.frontShare-p.press*.64)
    const tires=zs=>zs.flatMap(z=>[-1,1].map(side=>this.tyreContact(wheels,side,z)))
    const frontTyres=tires([wheels.front])
    const steered=this.groundUnder(frontTyres,front,2*width*length*frontTyres[0][3],length)
    // The locked tandem turns four wheels together; each stands on its own soil.
    const driven=this.groundUnder(tires(wheels.rear),Math.max(weight*.22,weight-p.press-front),4*width*length,length)
    const engine=this.throttle(gas,drive)
    const hill=-mass*gravity*sin(Math.atan(p.grade)),blade=p.load*draftForce
    let force=hill,belt=p.speed,push=0
    p.slip=0
    if(gas){
      const result=solveBelt(p.speed,p.command,engine,driven)
      belt=result.belt;push=result.force;force+=push
      p.slip=Math.abs(result.slip)
    }
    const speed=p.speed+force*dt/mass
    const capacity=driven.capacity+steered.capacity
    const brake=gas?0:Math.min(capacity,mass*drive.brake+Math.abs(hill))
    p.speed=resist(speed,driven.drag+steered.drag+(speed>0?blade:0)+brake,mass,dt)
    p.slipL=p.slipR=p.slip
    this.rev(gas,Math.max(0,push*belt),drive)

    p.steer+=clamp(steer*wheels.maxSteer-p.steer,-dt*1.45,dt*1.45)
    // Positive side force points right. An angled moldboard pushes the machine
    // away from the windrow; leaned front wheels push back.
    const side=p.speed>0?blade*sin(p.angle)*.8:0
    const body=mass*(p.speed*p.turn-gravity*sin(p.roll))
    const reach=(rear-vehicles[this.vehicle].blade.z)/base
    const frontForce=side*reach+body*drive.frontShare-front*.5*sin(p.lean)
    const rearForce=side*(1-reach)+body*(1-drive.frontShare)
    // Wheels that spin under power have little grip left to resist sideslip.
    const spare=Math.sqrt(Math.max(.05,1-(push/driven.capacity)**2))
    const v=Math.abs(p.speed)
    const frontSlide=v*creep(frontForce,steered.capacity,.12)
    const rearSlide=v*creep(rearForce,driven.capacity*spare,.09)
    p.turn=(p.speed*Math.tan(p.steer)-frontSlide+rearSlide)/base
    const a=p.a+p.turn*dt,d=p.speed*dt,mid=(p.a+a)/2,slide=rearSlide*dt
    // Move the tandem centre, then recover the chassis origin.
    const x=p.x-d*sin(mid)+slide*cos(mid)+rear*(sin(p.a)-sin(a))
    const z=p.z-d*cos(mid)-slide*sin(mid)+rear*(cos(p.a)-cos(a))
    if(Math.max(Math.abs(x),Math.abs(z))>this.driveLimit){
      p.speed=p.turn=0
      return {d:0,travel:belt*dt}
    }
    Object.assign(p,{x,z,a})
    return {d,travel:belt*dt}
  }
  // Steering, soil shear and rutting share the same contact patch. Camber
  // shifts support to the lower shoulder and narrows the loaded tread.
  tyreContact(wheels,side,z){
    const p=this.p,front=z===wheels.front
    const steer=front?wheelSteer(wheels,side,p.steer):0
    const lean=front?p.lean:0,a=p.a+steer
    const compression=Math.min(1,Math.abs(lean)/wheels.maxLean)
    const offset=wheels.radius*sin(lean)-.27*cos(lean)*Math.tanh(lean/.17)
    return [p.x+side*wheels.x*cos(p.a)+z*sin(p.a)+offset*cos(a),
      p.z-side*wheels.x*sin(p.a)+z*cos(p.a)-offset*sin(a),a,1-.48*compression]
  }
  tireSupport(wheels,travel,wheelTravel=travel){
    const N=this.side
    const p=this.p,spacing=this.spacing
    const front=[],rear=[],drive=vehicles[this.vehicle].drive
    const normalWeight=drive.mass*gravity*cos(p.pitch)
    const frontWeight=Math.max(normalWeight*.06,normalWeight*drive.frontShare-p.press*.64)
    const rearWeight=Math.max(normalWeight*.22,normalWeight-p.press-frontWeight)
    const lean=clamp(drive.height*Math.tan(p.roll)/(2*wheels.x),-.4,.4)
    for(const side of [-1,1])for(const z of [wheels.front,...wheels.rear]){
      const [x,at,a,share]=this.tyreContact(wheels,side,z)
      const width=wheels.width*share
      const leading=z===wheels.front
      const heights=leading?front:rear
      heights.push(this.height(x,at))
      const rolling=leading?travel:wheelTravel
      if(Math.max(rolling,travel)<.0001)continue
      this.patch(x,at,a,width/2,.27,(i,u)=>{
        const pressure=Math.min(1,Math.max(rolling,travel)*2.7/share)*(1-.4*Math.abs(u)/width)
        const mark=Math.min(1-this.print[i],pressure)
        this.print[i]+=mark
        if(this.pavement.surface(i)){
          if(this.pavement.compact(i,pressure*.68))this.touch(i)
          else this.dirty.add(i)
          return
        }
        this.pack[i]=Math.min(1,this.pack[i]+pressure*this.material(i,lookup.packRate))
        if(this.scar[i]>.01){
          this.scar[i]*=1-.23*pressure
          this.wake(i)
        }
        const load=(leading?frontWeight:rearWeight/2)*(.5-side*lean)
        const meanPressure=load/(drive.width*share*drive.length)
        const slip=leading?0:p.slip
        const depth=this.loadGround(i,meanPressure*(1-.3*Math.abs(u)/width),
          drive.width*share,travel/drive.length+rolling*slip*slip,slip)
        if(depth>0){
          const dx=Math.sign(u||1)*(width/2+.1)-u
          const j=this.index((i%N)*spacing+this.x0+cos(a)*dx,Math.floor(i/N)*spacing+this.z0-sin(a)*dx)
          this.add(j,this.remove(i,depth),this.parcel,i)
        }
      })
    }
    const [lf,rf]=front,[lb1,lb2,rb1,rb2]=rear
    const lb=(lb1+lb2)/2,rb=(rb1+rb2)/2
    const tandem=(wheels.rear[0]+wheels.rear[1])/2,span=tandem-wheels.front
    const bogie=wheels.rear[1]-wheels.rear[0]
    const frontHeight=(lf+rf)/2+tyreLift(wheels,p.lean),rearHeight=(lb+rb)/2
    const weight=tandem/span
    p.grade+=(((lf+rf)/2-rearHeight)/span-p.grade)*.19
    const {support}=vehicles[this.vehicle].drive
    p.pitch-=p.jack;p.y-=p.jack*support
    p.pitch+=(Math.atan((frontHeight-rearHeight)/span)-p.pitch)*.19
    p.roll+=(Math.atan((rb-lb)/(2*wheels.x))-p.roll)*.18
    p.frontRoll+=(clamp(Math.atan((rf-lf)/(2*wheels.x))-p.roll,-.32,.32)-p.frontRoll)*.35
    p.y+=(lerp(rearHeight,frontHeight,weight)-p.y)*.21
    p.pitch+=p.jack;p.y+=p.jack*support
    // Walking beams absorb the difference between the two rear contacts on each side.
    const maxTandem=wheels.maxTandem??.28
    const left=clamp(Math.atan((lb2-lb1)/bogie)+p.pitch,-maxTandem,maxTandem)
    const right=clamp(Math.atan((rb2-rb1)/bogie)+p.pitch,-maxTandem,maxTandem)
    p.tandemL+=(left-p.tandemL)*.22
    p.tandemR+=(right-p.tandemR)*.22
  }
  step(input={}){
    if(this.detail){
      this.detail.step(input)
      this.environment()
      return
    }
    const p=this.p
    const {blade,wheels,scarifier,drive}=vehicles[this.vehicle]
    const {gas=0,steer=0,raise=0,swivel=0,tilt=0,lean=0,shift=0,rip=0}=input
    const lift=p.lift,angle=p.angle,tip=p.tip
    let d
    if(wheels){
      p.target=clamp(p.target+raise*dt*.61,blade.minLift,blade.maxLift)
      const aim=Math.min(blade.maxLift,p.target+p.trim)
      p.lift+=clamp(aim-p.lift,-dt*.72,dt*.72)
      p.angle=clamp(p.angle+swivel*dt*.6,-blade.swivel,blade.swivel)
      p.tip=clamp(p.tip+tilt*dt*.18,-blade.tilt,blade.tilt)
      p.lean=clamp(p.lean+lean*dt*.55,-wheels.maxLean,wheels.maxLean)
      p.shift=clamp(p.shift+shift*dt*.58,-blade.maxShift,blade.maxShift)
      if(scarifier)p.rip=clamp(p.rip+rip*dt*.48,scarifier.minLift,scarifier.maxLift)
      const motion=this.driveGrader(gas,steer,wheels,drive)
      d=motion.d
      p.track+=motion.travel
      p.rolled+=d
      this.tireSupport(wheels,Math.abs(d),Math.abs(motion.travel))
      this.holdDepth(gas>0&&p.target<.06)
      const vertical=this.pressEdge(lift-p.lift,d)
      this.blade(d,vertical,p.angle-angle,p.tip-tip,lift-p.lift,gas>0||d>0,p.target>lift+.0002)
      const scarLoad=this.scarify(d)
      if(scarLoad)p.load=Math.min(16,p.load+scarLoad*.07)
    }else{
      p.ripTarget=clamp(p.ripTarget+rip*dt*.7,0,1)
      p.rip+=clamp(p.ripTarget-p.rip,-dt*.55,dt*.55)
      const slow=1/(1+p.load*.055+p.heap*.04+p.rip*.12)
      p.target=clamp(p.target+raise*dt*.61,blade.minLift,blade.maxLift)
      const aim=Math.min(blade.maxLift,p.target+p.trim)
      p.lift+=clamp(aim-p.lift,-dt*.72*slow,dt*.72*slow)
      p.angle=clamp(p.angle+swivel*dt*.6*slow,-blade.swivel,blade.swivel)
      p.tip=clamp(p.tip+tilt*dt*.18*slow,-blade.tilt,blade.tilt)
        const motion=this.driveDozer(gas,steer,drive)
      d=motion.d
      const s=sin(p.a),c=cos(p.a)
      const support=(l,u)=>this.height(p.x+u*c-l*s,p.z-u*s-l*c)
      const pads=[]
      for(const u of [-gauge,gauge])for(const l of [-1.16,1.16]){
        pads.push(Math.max(support(l,u),support(l*.53,u)-.048,support(l,u+.24)-.051,support(l,u-.24)-.051))
      }
      const [lb,lf,rb,rf]=pads
      // The nose lifted by the cylinders rides on top of the ground contact.
      p.pitch-=p.jack;p.y-=p.jack*drive.support
      const pitch=Math.atan((lf+rf-lb-rb)/4.64),roll=Math.atan((rb+rf-lb-lf)/4.84)
      // Draft at the edge only settles the nose slightly on the front rollers.
      const draft=gas>0?Math.min(.012,p.load*.0011):0
      p.grade+=(Math.tan(pitch)-p.grade)*.19
      p.pitch+=(pitch-draft-p.pitch)*.19
      p.roll+=(roll+p.bias*.02-p.roll)*.18
      p.y+=((lb+lf+rb+rf)*.25-p.y)*.21
      p.pitch+=p.jack;p.y+=p.jack*drive.support
      this.holdDepth(gas>0&&p.target<.06)
      this.tracks(motion.left,motion.right)
      this.rip((motion.left+motion.right)/2)
      const vertical=this.pressEdge(lift-p.lift,d)
      this.blade(d,vertical,p.angle-angle,p.tip-tip,lift-p.lift,gas>0||d>0,p.target>lift+.0002)
    }
    this.environment()
  }
  advanceIdle(ticks){
    this.ticks+=ticks
    this.pavement.clock+=ticks*dt
    this.drainage.time+=ticks*dt
    this.detail?.fine.advanceIdle(ticks)
  }
  environment(){
    ++this.ticks
    this.pavement.clock+=dt
    this.settle()
    this.weather()
    if(!this.parentGrid)this.drainage.step(this,infiltration,dt)
  }
}

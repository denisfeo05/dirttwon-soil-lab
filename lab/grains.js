import * as T from 'three/webgpu'
import {Fn,If,attributeArray,instancedArray,instanceIndex,uniform,positionLocal,vec3,vec4,uint} from 'three/tsl'
import {clamp,gravelFragment} from './soil.js'
import {soilIds} from './soil-materials.js'
import {dust} from './dust.js'
import {windrowView} from './windrow-view.js'
import {sandStreams} from './sand-streams.js'

// These visible clods trace a fraction of the sliding flux. Their volume is
// already in the height field, so landing must not add soil a second time.
const count=4096,edge=160,scale=10,stride=12
function look(kind,wet){
  if(kind===gravelFragment)return{
    color:0x8e8982,dust:0xa69b85,size:.83,chance:.21,spray:.22,carry:1.04,lift:.88,life:[.25,.36],
    bounce:.34,slide:.58,squash:.80
  }
  if(kind===soilIds.sand)return{
    color:wet>.7?0xc4924a:wet>.28?0xd4a45c:0xe0b56a,size:wet>.28?.46:.23,
    dust:0xccad7a,chance:.30,spray:.36,carry:1.12,lift:1.18,life:[.18,.34],
    bounce:wet>.7?.11:.30,slide:wet>.28?.60:.80,squash:.92
  }
  if(kind===soilIds.clay)return{
    color:wet>.7?0x6a301c:wet>.28?0x7a3a24:0x8d4a30,size:1.22+wet*.28,
    dust:0x9c6e56,chance:.11,spray:.16,carry:.72,lift:.62,life:[.48,.42],
    bounce:.07,slide:.38,squash:.58
  }
  return{
    color:wet>.7?0x6a432c:0x805337,size:wet>.55?1.08:.96,
    dust:0xb69b77,chance:.19,spray:.29,carry:1,lift:1,life:[.32,.51],
    bounce:.20,slide:.68,squash:.82
  }
}
export function grains(scene,renderer,sim,sun){
  const gpu=renderer.backend.isWebGPUBackend
  const rollWindrow=windrowView(scene,sim,sun,gpu,look)
  const streamSand=sandStreams(scene,sim,gpu)
  const seeds=new Float32Array(count*stride),floor=new Float32Array(edge*edge)
  const geo=new T.DodecahedronGeometry(1)
  const m=new T.MeshStandardNodeMaterial({roughness:.89,flatShading:true})
  const mesh=new T.InstancedMesh(geo,m,count)
  mesh.frustumCulled=false;mesh.visible=false
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(count*3).fill(1),3)
  scene.add(mesh)
  const puffs=dust(scene),color=new T.Color()
  let cursor=0,terrainState=sim.pavement,ox=0,oz=0,alive=0,clear=true
  let seed=341
  const random=()=>((seed=Math.imul(seed,48271)>>>0)/4294967296)
  function webgpu(){
    const pos=instancedArray(count,'vec4'),vel=instancedArray(count,'vec4')
    const spawn=attributeArray(count*3,'vec4'),terrain=attributeArray(edge*edge,'float')
    const traits=instancedArray(count,'vec4')
    const step=uniform(0),origin=uniform(new T.Vector2()),wipe=uniform(0)
    const update=Fn(()=>{
      const i=instanceIndex,point=pos.element(i),speed=vel.element(i)
      const start=i.mul(3),style=traits.element(i)
      const birth=spawn.element(start),launch=spawn.element(start.add(1))
      If(wipe.greaterThan(0),()=>{point.assign(vec4(0))})
      If(birth.w.greaterThan(0),()=>{
        point.assign(birth)
        speed.assign(launch)
        style.assign(spawn.element(start.add(2)))
      })
      If(point.w.greaterThan(0),()=>{
        speed.y.subAssign(step.mul(9.81))
        point.xyz.addAssign(speed.xyz.mul(step))
        speed.w.subAssign(step)
        const uv=point.xz.sub(origin).mul(scale).round().clamp(0,edge-1)
        const h=terrain.element(uint(uv.y).mul(edge).add(uint(uv.x)))
        If(point.y.lessThan(h.add(point.w.mul(.4))),()=>{
          point.y.assign(h.add(point.w.mul(.4)))
          speed.y.assign(speed.y.abs().mul(style.x))
          speed.xz.mulAssign(style.y)
          point.w.mulAssign(.87)
        })
        If(speed.w.lessThanEqual(0),()=>{point.w.assign(0)})
      })
    })().compute(count)
    const coords=pos.toAttribute()
    const squash=traits.toAttribute().z
    m.positionNode=positionLocal.mul(vec3(coords.w,coords.w.mul(squash),coords.w)).add(coords.xyz)
    return dt=>{
      step.value=dt;origin.value.set(ox,oz);wipe.value=+clear
      spawn.value.array.set(seeds);spawn.value.needsUpdate=true
      terrain.value.array.set(floor);terrain.value.needsUpdate=true
      renderer.compute(update)
    }
  }
  function cpu(){
    const state=new Float32Array(seeds.length),transform=new T.Matrix4()
    return dt=>{
      if(clear)state.fill(0)
      let n=0
      for(let j=0;j<count;j++){
        const i=j*stride
        if(seeds[i+3])state.set(seeds.subarray(i,i+stride),i)
        if(state[i+3]<=0)continue
        state[i+5]-=9.81*dt
        for(let k=0;k<3;k++)state[i+k]+=state[i+k+4]*dt
        const x=clamp(Math.round((state[i]-ox)*scale),0,edge-1)
        const z=clamp(Math.round((state[i+2]-oz)*scale),0,edge-1)
        const h=floor[z*edge+x]+state[i+3]*.4
        if(state[i+1]<h){
          state[i+1]=h;state[i+5]=Math.abs(state[i+5])*state[i+8]
          state[i+4]*=state[i+9];state[i+6]*=state[i+9];state[i+3]*=.87
        }
        state[i+7]-=dt
        if(state[i+7]<=0){state[i+3]=0;continue}
        const r=state[i+3]
        mesh.setMatrixAt(n,transform.makeScale(r,r*state[i+10],r).setPosition(state[i],state[i+1],state[i+2]))
        mesh.setColorAt(n++,color.setHex(state[i+11]))
      }
      mesh.count=n;mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true
    }
  }
  const compute=gpu?webgpu():cpu()
  return (dt,camera)=>{
    rollWindrow(dt)
    streamSand(dt)
    if(sim.pavement!==terrainState){
      terrainState=sim.pavement;clear=true;alive=0
      puffs.clear()
    }
    const grid=sim.detail?.fine??sim
    const {samples,p,h,spacing,x0,z0,side:N}=grid
    if(samples.length)alive=1.05
    mesh.visible=alive>0
    if(!mesh.visible){puffs.update(dt,camera);return}
    alive-=dt
    seeds.fill(0)
    const extra=p.rip>.4?.12:0
    let colorsChanged=false
    for(const [i,vx,vz,depth,kind,wet,track] of samples){
      const grit=look(kind,wet)
      const x=(i%N)*spacing+x0,z=Math.floor(i/N)*spacing+z0
      const dryness=1-clamp((wet-.10)/.22,0,1)
      const sand=kind===soilIds.sand
      const dustChance=sand?(track?.75:.11):.12+Math.abs(p.speed)*.06+p.slip*.14
      if(random()<dryness*dustChance){
        puffs.emit(x,h[i]+(sand ? .045 : .12),z,vx*.68+.28,vz*.68-.10,grit.dust,
          sand ? .38+random()*.31 : .66+random()*.55)
      }
      if(sand&&wet<.30)continue
      if(random()>grit.chance+Math.abs(p.speed)*grit.spray+p.slip*.18+extra)continue
      const slot=cursor++%count,k=slot*stride
      const r=(.012+.043*random()**2)*grit.size
      const push=.4+random()*Math.min(1.7,Math.abs(p.speed)*1.25)*grit.carry
      seeds.set([x,h[i]+r,z,r,vx*push+random()-.5,.2+random()*Math.min(2.07,depth*1.58)*grit.lift,
        vz*push,grit.life[0]+random()*grit.life[1],grit.bounce,grit.slide,grit.squash,grit.color],k)
      if(gpu){mesh.setColorAt(slot,color.setHex(grit.color));colorsChanged=true}
    }
    if(colorsChanged)mesh.instanceColor.needsUpdate=true
    samples.length=0
    ox=p.x-8;oz=p.z-8
    for(let j=0;j<edge;j++){
      const offset=grid.cell(oz+j/scale,z0)*N
      for(let i=0;i<edge;i++)floor[j*edge+i]=h[offset+grid.cell(ox+i/scale)]
    }
    compute(dt);clear=false
    puffs.update(dt,camera)
  }
}

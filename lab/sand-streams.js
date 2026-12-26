import * as T from 'three/webgpu'
import {attribute} from 'three/tsl'
import {clamp} from './soil.js'

function sheets(scene,sim,gpu){
  const slopeBudget=gpu?24:14,segments=8,sheetCount=slopeBudget+8
  const positions=new T.BufferAttribute(new Float32Array(sheetCount*(segments+1)*6),3).setUsage(T.DynamicDrawUsage)
  const shading=new T.BufferAttribute(new Float32Array(sheetCount*(segments+1)*2),1).setUsage(T.DynamicDrawUsage)
  const indices=[]
  for(let strip=0;strip<sheetCount;strip++)for(let s=0;s<segments;s++){
    const i=2*(strip*(segments+1)+s)
    indices.push(i,i+1,i+2,i+1,i+3,i+2)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',positions)
  const normals=new Float32Array(positions.array.length)
  for(let i=1;i<normals.length;i+=3)normals[i]=1
  geometry.setAttribute('normal',new T.BufferAttribute(normals,3))
  geometry.setAttribute('sandOpacity',shading)
  geometry.setIndex(indices)
  const material=new T.MeshBasicNodeMaterial({color:0xb68049,transparent:true,side:T.DoubleSide,depthWrite:false})
  material.opacityNode=attribute('sandOpacity','float')
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Sand sheets'
  mesh.frustumCulled=false
  mesh.visible=false
  scene.add(mesh)

  const sides=[{flow:0},{flow:0}],slopes=new Map()
  let time=0,count=0,terrain=sim.pavement
  function ribbon(x,z,dx,dz,wet,width,opacity,edge,phase){
    const length=Math.hypot(dx,dz)
    if(length<.012||opacity<.012)return
    const ux=-dz/length,uz=dx/length
    const root=sim.height(x,z),toe=sim.height(x+dx,z+dz)
    const arc=edge ? .22*(1-.83*wet) : 0
    for(let s=0;s<=segments;s++){
      const t=s/segments
      const taper=Math.sin(t*Math.PI)**.62
      const ripple=Math.sin(38*t-19*time+phase)*.34+Math.sin(73*t-25*time+phase)*.16
      const side=width*(.13+ripple*.16)*t
      const cx=x+t*dx+side*ux,cz=z+t*dz+side*uz
      const span=width*(.27+.73*taper)*(1+.25*ripple)
      const floating=root+(toe-root)*t+4*arc*t*(1-t)
      for(let j=0;j<2;j++){
        const index=2*(count*(segments+1)+s)+j
        const offset=j===0?-span:span
        const px=cx+ux*offset,pz=cz+uz*offset
        const surface=sim.height(px,pz)+.016+.011*taper
        positions.setXYZ(index,px,edge?Math.max(surface,floating):surface,pz)
        shading.setX(index,opacity*taper*(.82+.36*ripple))
      }
    }
    count++
  }
  return (dt,flows)=>{
    if(terrain!==sim.pavement){
      terrain=sim.pavement;time=0;slopes.clear()
      for(const side of sides)side.flow=0
    }
    time+=dt
    count=0
    const grid=sim.detail?.fine??sim
    const {spacing,x0,z0,side:N}=grid
    const alpha=1-Math.exp(-dt*20)
    for(const [i,edge] of grid.sandEdges.entries()){
      const side=sides[i],mass=edge[0]
      const flux=mass/Math.max(1/120,dt)
      if(mass>0){
        const x=edge[1]/mass*spacing+x0,z=edge[2]/mass*spacing+z0
        const dx=(edge[3]-edge[1])/mass*spacing,dz=(edge[4]-edge[2])/mass*spacing
        const blend=side.flow>.002?alpha:1
        for(const [key,value] of Object.entries({x,z,dx,dz,wet:edge[5]/mass})){
          side[key]=(side[key]??value)+blend*(value-(side[key]??value))
        }
      }
      side.flow+=(flux-side.flow)*alpha
      edge.fill(0)
      if(side.flow<.001)continue
      const {x,z,dx,dz,wet}=side
      const length=Math.hypot(dx,dz)
      if(length<.012)continue
      const density=clamp(Math.sqrt(side.flow/.12),0,1)
      const fan=(.035+.11*density)*(1+.58*wet)
      const extension=Math.max(1,.31/length)
      for(let lane=0;lane<4;lane++){
        const sway=(lane-1.5)*fan*.64,offset=sway/length
        ribbon(x-dz*offset,z+dx*offset,dx*extension-dz*offset,dz*extension+dx*offset,wet,
          fan*(lane===1||lane===2?.55:.31),density*.46,true,lane*2.7)
      }
    }
    for(const [from,to,volume,wet,mode] of flows){
      if(mode!=='slope'&&mode!=='blade')continue
      const x=(from%N)*spacing+x0,z=((from/N)|0)*spacing+z0
      const dx=((to%N)-(from%N))*spacing,dz=(((to/N)|0)-((from/N)|0))*spacing
      const drop=grid.h[from]-grid.h[to]
      if(drop<.015)continue
      const key=Math.floor(x/.27)*8192+Math.floor(z/.27)
      const previous=slopes.get(key)
      if(previous?.time===time&&previous.volume>volume)continue
      const reach=clamp((.16+1.6*drop)/Math.hypot(dx,dz),1,3.8)
      slopes.set(key,{x,z,dx:dx*reach,dz:dz*reach,wet,volume,time})
    }
    let remaining=slopeBudget
    for(const [key,trail] of slopes){
      const age=time-trail.time
      if(age>.26){slopes.delete(key);continue}
      if(!remaining)continue
      const {x,z,dx,dz,wet,volume}=trail
      const opacity=(1-age/.26)*clamp(.17+Math.sqrt(volume)*7,.17,.50)
      ribbon(x,z,dx,dz,wet,.023+.033*wet,opacity,false,key%11)
      remaining--
    }
    mesh.visible=count>0
    if(count){
      geometry.setDrawRange(0,count*segments*6)
      for(const attrib of [positions,shading]){
        attrib.clearUpdateRanges()
        attrib.addUpdateRange(0,count*(segments+1)*2*attrib.itemSize)
        attrib.needsUpdate=true
      }
    }
  }
}

// These flecks follow the actual source and destination of each sampled
// transfer. They do not update the cell heights or represent additional soil.
export function sandStreams(scene,sim,gpu){
  const drawSheets=sheets(scene,sim,gpu)
  const limit=gpu?720:360
  // Three uses vertex attributes above 1000 matrices, avoiding uniform
  // blocks that exceed the 16 KiB limit of some WebGL implementations.
  const capacity=1024
  const mesh=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshStandardNodeMaterial({roughness:.93,flatShading:true}),capacity)
  mesh.name='Sand streams'
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.receiveShadow=true
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
  scene.add(mesh)

  const particles=[],matrix=new T.Matrix4(),rotation=new T.Quaternion()
  const origin=new T.Vector3(),scale=new T.Vector3(),color=new T.Color()
  const up=new T.Vector3(0,1,0)
  let terrain=sim.pavement,seed=6029
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  return dt=>{
    if(sim.pavement!==terrain){terrain=sim.pavement;particles.length=0}
    const grid=sim.detail?.fine??sim
    const {sandFlows,x0,z0,spacing,side:N}=grid
    drawSheets(dt,sandFlows)
    let count=0
    for(const grain of particles){
      grain.age+=dt
      if(grain.age<grain.life)particles[count++]=grain
    }
    particles.length=count
    const frameBudget=gpu?42:25
    const batch=Math.min(sandFlows.length,frameBudget)
    for(let k=0;k<batch&&particles.length<limit;k++){
      const [from,to,volume,wet,mode]=sandFlows[Math.floor((k+random())*sandFlows.length/batch)]
      const x=(from%N)*spacing+x0,z=((from/N)|0)*spacing+z0
      const endX=(to%N)*spacing+x0,endZ=((to/N)|0)*spacing+z0
      const dx=endX-x,dz=endZ-z
      const length=Math.hypot(dx,dz)
      const crest=grid.h[from]-grid.h[to]
      const airborne=mode==='track'||mode==='edge'
      const spread=mode==='slope'?Math.min(.24,length+Math.max(0,crest)*1.5):length
      const flakes=volume>.0001?3:volume>.000015?2:1
      for(let f=0;f<flakes&&particles.length<limit;f++){
        const side=(random()-.5)*Math.max(.05,spacing*.7)
        const unitX=dx/length,unitZ=dz/length
        particles.push({
          x:x+unitZ*side,z:z-unitX*side,dx:unitX*spread*(.77+random()*.32),
          dz:unitZ*spread*(.77+random()*.32),angle:Math.atan2(dx,dz),
          age:0,life:.17+random()*.24+length*.18,
          arc:airborne?(mode==='track'?.11:.13)+random()*.09:.013+random()*.018,
          grit:.004+random()*.009+wet*.003,wet,tone:.77+random()*.29,airborne
        })
      }
    }
    sandFlows.length=0

    for(let i=0;i<particles.length;i++){
      const g=particles[i],t=clamp(g.age/g.life,0,1)
      const x=g.x+g.dx*t,z=g.z+g.dz*t
      // Surface avalanches hug the slope; only an ejection forms an arc.
      const lift=4*t*(1-t)*g.arc
      const r=g.grit*Math.min(1,.4+t*8,(1-t)*7)
      origin.set(x,sim.height(x,z)+lift+r*.55,z)
      scale.set(r,r*.62,r*(g.airborne?1.12:2.1))
      rotation.setFromAxisAngle(up,g.angle)
      mesh.setMatrixAt(i,matrix.compose(origin,rotation,scale))
      mesh.setColorAt(i,color.setHex(g.wet>.55?0x9b713f:0xc9a66c).multiplyScalar(g.tone))
    }
    mesh.count=particles.length
    mesh.visible=mesh.count>0
    if(mesh.count){
      for(const attribute of [mesh.instanceMatrix,mesh.instanceColor]){
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0,mesh.count*attribute.itemSize)
        attribute.needsUpdate=true
      }
    }
  }
}

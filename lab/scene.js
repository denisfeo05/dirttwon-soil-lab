import * as T from 'three/webgpu'
import {machine,box,cyl,batch,group} from '../src/fleet.js'
import {vehicles} from '../src/vehicles.js'
import {clamp} from './soil.js'
import {soilSurface} from './terrain-view.js'
import {worldScenery} from './world-scene.js'

const tau=2*Math.PI
let seed=765
const random=()=>((seed=Math.imul(seed,48271)>>>0)/4294967296)
function studioEnv(){
  const size=64,faces=[]
  for(let i=0;i<6;i++){
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=size
    const g=canvas.getContext('2d'),grad=g.createLinearGradient(0,0,0,size)
    const sky=i===2?'#e7f1f8':i===3?'#8d7a5c':'#b7c9d6'
    const ground=i===3?'#5c4e3c':'#7d8b78'
    grad.addColorStop(0,sky);grad.addColorStop(1,ground)
    g.fillStyle=grad;g.fillRect(0,0,size,size)
    faces.push(canvas)
  }
  const tex=new T.CubeTexture(faces)
  tex.needsUpdate=true;tex.colorSpace=T.SRGBColorSpace
  return tex
}
function surroundings(scene,testPad){
  scene.background=new T.Color(0xc5dcea);scene.fog=new T.FogExp2(0xcad4df,.013)
  const sky=new T.SphereGeometry(195,40,36)
  const color=new T.Color(),cols=[]
  for(let i=0;i<sky.attributes.position.count;i++){
    const y=sky.attributes.position.getY(i)/195
    color.setHex(0xffefd8).lerp(new T.Color(0x5ca4dd),clamp(y*2.7,0,1)**.66)
    cols.push(...color.toArray())
  }
  sky.setAttribute('color',new T.Float32BufferAttribute(cols,3))
  scene.add(new T.Mesh(sky,new T.MeshBasicMaterial({side:T.BackSide,vertexColors:true,fog:false})))
  const apron=new T.PlaneGeometry(184,184,100,100).rotateX(-Math.PI/2)
  const pos=apron.attributes.position
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),d=Math.max(Math.abs(x),Math.abs(z))-25
    pos.setY(i,d<1?-.7:Math.max(-.55,d*.095*(2+Math.sin(.21*x+.4*z))+random()*.91-.74))
  }
  apron.computeVertexNormals()
  const bank=new T.Mesh(apron,new T.MeshStandardMaterial({flatShading:true,color:0x817954}))
  testPad.add(bank)
  for(const [r,h,t] of [[90,38,0x646e79],[54,18,0x516552]]){
    const peaks=new T.PlaneGeometry(1,1,132,9),v=peaks.attributes.position
    for(let i=0;i<v.count;i++){
      const a=v.getX(i)*tau,f=v.getY(i)+.5
      const radius=r*(.74+.26*f)+random()*1.7
      const y=h*f*(.86+.25*Math.sin(a*7)+.21*Math.sin(a*13)+random()*.24)-3
      v.setXYZ(i,Math.sin(a)*radius,y,Math.cos(a)*radius)
    }
    peaks.computeVertexNormals()
    testPad.add(new T.Mesh(peaks,new T.MeshStandardMaterial({color:t,side:T.DoubleSide,flatShading:true})))
  }
  const stand=group(),pine=new T.Object3D()
  cyl(stand,0x55391f,0,2.15,0,.135,5)
  for(let i=0;i<5;i++){
    const g=new T.ConeGeometry(1.58-i*.225,3.8-i*.252,9)
    const v=g.attributes.position
    for(let j=0;j<v.count;j++)if(v.getY(j)<0)v.setY(j,v.getY(j)-random()*.65)
    const crown=new T.Mesh(g,new T.MeshStandardMaterial({color:[0x1d3a2a,0x244932,0x345637,0x41633b,0x587548][i],flatShading:true}))
    crown.position.y=3.12+i*1.12;crown.rotation.y=i
    stand.add(crown)
  }
  const rows=[]
  for(let i=0;i<640;i++){
    const a=random()*tau,r=27/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a)))+random()*23
    rows.push([r*Math.cos(a),r*Math.sin(a),.48+random()*1.13,random()*tau])
  }
  // Keep each matrix buffer within WebGL 2’s 16 KiB minimum limit.
  for(const child of stand.children)for(let start=0;start<rows.length;start+=240){
    const chunk=rows.slice(start,start+240)
    child.updateMatrix()
    const trees=new T.InstancedMesh(child.geometry,child.material,chunk.length)
    chunk.forEach(([x,z,k,a],i)=>{
      pine.position.set(x,-.57,z);pine.scale.set(k,k,k);pine.rotation.y=a;pine.updateMatrix()
      trees.setMatrixAt(i,pine.matrix.multiply(child.matrix));trees.setColorAt(i,color.setScalar(.54+((i*71)%83)/127))
    })
    testPad.add(trees)
  }
  const props=group(testPad)
  for(const s of [-1,1])for(let n=-24;n<=24;n+=4)for(const [x,z] of [[24.3*s,n],[n,24.3*s]]){
    cyl(props,0x31343a,x,.42,z,.055,1.13,'y',8)
    cyl(props,0xff6216,x,.925,z,.072,.337,'y',8)
    cyl(props,0xffefcf,x,.93,z,.074,.103,'y',8)
  }
  for(const side of [-1,1])for(let i=-6;i<=6;i++){
    const x=side*5.12,z=i*3
    box(props,0xffefbc,x,.18,z,.048,.5,.048)
    box(props,0xff5d0c,x,.381,z,.053,.138,.053)
  }
  // Instrument towers, concrete dividers and a small survey cabin.
  for(const s of [-1,1]){
    for(let i=-4;i<=4;i++){
      box(props,0x89857d,21.4*s,.326,3*i,.616,.835,2.89,.044)
      box(props,0xffbd36,21.4*s,.756,3*i,.56,.052,2.868)
    }
    for(const z of [-19,19]){
      const x=s*20
      cyl(props,0x474741,x,4.2,z,.088,8.4)
      box(props,0x393e40,x,8.38,z,2.2,.106,.12)
      for(const dx of [-.8,0,.8]){
        box(props,0x32383b,x+dx,8.59,z,.704,.53,.27)
        box(props,0xfff3d9,x+dx,8.59,z-Math.sign(z)*.147,.594,.441,.039)
      }
    }
  }
  box(props,0x344954,10,1.34,-20,7.6,2.82,3.08,.069)
  box(props,0xf5a820,10,2.79,-20,7.8,.22,3.26)
  for(let i=0;i<27;i++)box(props,0x465964,6.45+i*.271,1.32,-18.439,.064,2.59,.055)
  for(const x of [7.6,9.3,11]){
    box(props,0xe8eddf,x,1.595,-18.371,1.448,1.034,.143)
    box(props,0x224150,x,1.595,-18.289,1.288,.88,.03)
  }
  box(props,0xe4e1d5,12.83,1.107,-18.31,.943,2.2,.155)
  batch(props)
}
export function landscape(scene,sim){
  const testPad=group(scene)
  surroundings(scene,testPad)
  let world,freePlay=false
  const sun=new T.DirectionalLight(0xffedcf,2.73)
  sun.castShadow=true;sun.shadow.mapSize.set(1536,1536)
  Object.assign(sun.shadow.camera,{left:-10,right:10,bottom:-10,top:10,near:1,far:65})
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.021;sun.shadow.bias=-.00032
  scene.environment=studioEnv()
  scene.add(sun,sun.target,new T.HemisphereLight(0xe4f0ff,0xe2c7a6,1.22))
  const ground=soilSurface(scene,sim),fleet=new Map()
  const dozer=machine(0)
  fleet.set(0,dozer)
  scene.add(dozer)
  if(dozer.userData.ripper){
    dozer.userData.ripper.visible=true
    dozer.userData.ripHome=dozer.userData.ripper.position.y
  }
  for(const move of dozer.userData.hydraulics)move()
  const lightOffset=new T.Vector3(-4,22,-18)
  sun.shadow.autoUpdate=false
  let vehicle=dozer,track,heading,twist,steering,lift,angle,tip,inCab
  function update(inside){
    const p=sim.p
    if(freePlay!==sim.world){
      freePlay=sim.world
      if(freePlay&&!world)world=worldScenery(scene)
      if(world)world.visible=freePlay
      testPad.visible=!freePlay
      scene.fog.density=freePlay?.0062:.013
      sun.shadow.needsUpdate=true
    }
    ground()
    const switched=vehicle?.userData.index!==sim.vehicle
    if(switched){
      vehicle?.removeFromParent()
      if(!fleet.has(sim.vehicle))fleet.set(sim.vehicle,machine(sim.vehicle))
      vehicle=fleet.get(sim.vehicle)
      scene.add(vehicle)
    }
    const d=vehicle.userData
    const steeringChanged=steering!==p.steer
    const rolling=switched||track!==p.track||heading!==p.a||twist!==p.twist||steeringChanged
    const grader=Boolean(vehicles[sim.vehicle].wheels)
    let bladeChanged=false,ripChanged=false
    if(grader){
      const shift=p.shift||0,lean=p.lean||0
      const bladeZ=vehicles[sim.vehicle].blade.z
      const tandemL=-p.tandemL||0,tandemR=-p.tandemR||0,rip=p.rip||0,soil=p.cling||0
      const tandemChanged=d.tandems?.length===2&&
        (d.tandems[0].rotation.x!==tandemL||d.tandems[1].rotation.x!==tandemR)
      ripChanged=d.ripper&&d.ripper.position.y!==rip
      const clingChanged=d.dirtMat&&Math.abs((d.dirtMat.opacity||0)-soil)>.01
      bladeChanged=d.blade.position.y!==p.lift||d.blade.rotation.y!==p.angle||
        d.blade.position.x!==0||d.blade.position.z!==bladeZ||
        (d.moldboard&&(d.moldboard.position.x!==shift||d.moldboard.rotation.z!==p.tip))||
        d.frontAxle.rotation.z!==p.frontRoll||d.frontHubs[0].rotation.z!==lean||tandemChanged||ripChanged||clingChanged
      if(rolling||bladeChanged||vehicle.position.x!==p.x||vehicle.position.z!==p.z||
        vehicle.position.y!==p.y||vehicle.rotation.x!==p.pitch||vehicle.rotation.z!==p.roll){
        sun.shadow.needsUpdate=true
        vehicle.position.set(p.x,p.y,p.z);vehicle.rotation.set(p.pitch,p.a,p.roll,'YXZ')
      }
      if(switched||bladeChanged){
        d.blade.position.set(0,p.lift,bladeZ)
        d.blade.rotation.set(0,p.angle,0,'YXZ')
        if(d.moldboard){
          d.moldboard.position.x=shift
          d.moldboard.rotation.z=p.tip
        }
        d.frontAxle.rotation.z=p.frontRoll
        for(const hub of d.frontHubs)hub.rotation.z=lean
        if(d.tandems?.length===2){
          d.tandems[0].rotation.x=tandemL
          d.tandems[1].rotation.x=tandemR
        }
        if(d.ripper)d.ripper.position.y=rip
        if(d.dirtMat){
          d.dirtMat.opacity=soil
          if(d.dirt)d.dirt.visible=soil>.04
        }
      }
      if(switched||bladeChanged||(steeringChanged&&d.frontAxle)){
        for(const move of d.hydraulics)move()
      }
    }else{
      bladeChanged=lift!==p.lift||angle!==p.angle||tip!==p.tip
      if(rolling||bladeChanged||inside!==inCab||vehicle.position.x!==p.x||vehicle.position.z!==p.z||
        vehicle.position.y!==p.y||vehicle.rotation.x!==p.pitch||vehicle.rotation.z!==p.roll){
        sun.shadow.needsUpdate=true
        vehicle.position.set(p.x,p.y,p.z);vehicle.rotation.set(p.pitch,p.a,p.roll,'YXZ')
      }
      inCab=inside
      d.station?.(sim,inside)
      d.weather?.(sim)
      d.setBlade?.(p,sim)
      ripChanged=d.ripper&&Math.abs((d.ripper.rotation.x||0)-p.rip*.4)>.002
      if(d.ripper&&ripChanged){
        d.ripper.rotation.x=p.rip*.4
        d.ripper.position.y=(d.ripHome??.6)-p.rip*.28
      }
      if(bladeChanged){
        lift=p.lift;angle=p.angle;tip=p.tip
      }
      if(bladeChanged||ripChanged){
        for(const move of d.hydraulics)move()
      }
    }
    if(rolling||switched){
      track=p.track;heading=p.a;twist=p.twist;steering=p.steer
      for(const spin of d.treads)spin(track,p,sim)
      if(d.rim)d.rim.rotation.z=3*p.steer
    }
    d.updateScreen?.(p.speed)
    if(d.glow)d.glow.opacity=.3+.65*Math.max(0,Math.cos(sim.ticks*.14))**6
    sun.target.position.set(Math.round(p.x),freePlay?Math.round(p.y):0,Math.round(p.z))
    sun.position.copy(sun.target.position).add(lightOffset)
  }
  return {update,dozer,sun}
}

import * as T from 'three/webgpu'
import {box, cyl, batch, group} from '../src/fleet.js'
import {yard, quarry, ridge, valley, worldHeight, worldHalf} from './world.js'

export function worldScenery(scene) {
  const scenery = group(scene)
  const outskirts = new T.PlaneGeometry(450,450,90,90).rotateX(-Math.PI/2)
  const ground = outskirts.attributes.position
  for (let i=0; i<ground.count; i++) {
    const x=ground.getX(i), z=ground.getZ(i)
    const edgeDistance=Math.max(Math.abs(x),Math.abs(z))-worldHalf
    const outerHills=Math.max(0,edgeDistance)*(.08+.07*Math.sin(x*.041+z*.035))
    ground.setY(i,worldHeight(x,z)-.85+outerHills)
  }
  const ring=[]
  const index=outskirts.index.array
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2]
    const x=(ground.getX(a)+ground.getX(b)+ground.getX(c))/3
    const z=(ground.getZ(a)+ground.getZ(b)+ground.getZ(c))/3
    if(Math.max(Math.abs(x),Math.abs(z))>worldHalf)ring.push(a,b,c)
  }
  outskirts.setIndex(ring)
  outskirts.computeVertexNormals()
  scenery.add(new T.Mesh(outskirts,new T.MeshStandardMaterial({color:0x5d7145,flatShading:true})))

  let seed=8191
  const random=()=>((seed=Math.imul(seed,48271)>>>0)/4294967296)
  const needle=new T.ConeGeometry(1.55,4,7)
  const bark=new T.CylinderGeometry(.13,.21,2.4,6)
  const leaves=new T.MeshStandardMaterial({color:0x426746,flatShading:true})
  const wood=new T.MeshStandardMaterial({color:0x513b2a})
  const object=new T.Object3D(), color=new T.Color()
  // Separate groves give the terrain landmarks and leave wide routes in between.
  for(const [cx,cz,rx,rz,count] of [[-72,11,13,16,96],[-22,-67,16,13,92],[76,-68,12,16,88],[86,69,9,16,64],[-77,76,15,12,85]]){
    const crown=new T.InstancedMesh(needle,leaves,count*2)
    const trunks=new T.InstancedMesh(bark,wood,count)
    for(let i=0;i<count;i++){
      const theta=random()*Math.PI*2, radius=Math.sqrt(random())
      const x=cx+Math.cos(theta)*rx*radius,z=cz+Math.sin(theta)*rz*radius
      const y=worldHeight(x,z), scale=.63+random()*.7
      object.scale.setScalar(scale)
      object.rotation.y=theta
      object.position.set(x,y+scale*1.1,z);object.updateMatrix();trunks.setMatrixAt(i,object.matrix)
      object.position.y=y+scale*3
      object.updateMatrix();crown.setMatrixAt(i*2,object.matrix)
      object.scale.setScalar(scale*.7)
      object.position.y=y+scale*4.65
      object.updateMatrix();crown.setMatrixAt(i*2+1,object.matrix)
      color.setScalar(.68+random()*.32)
      crown.setColorAt(i*2,color)
      crown.setColorAt(i*2+1,color)
    }
    scenery.add(trunks,crown)
  }

  const props=group(scenery)
  // Place structures off their marked approach points so players can connect them.
  const shedX=yard.x+9,shedZ=yard.z+4
  const shed=group(scenery,shedX,worldHeight(shedX,shedZ),shedZ)
  box(shed,0x40525c,0,1.74,0,6.6,3.8,7.4)
  box(shed,0xb77a37,0,3.71,0,7.1,.28,7.8)
  box(shed,0x27323a,3.34,1.42,.09,.13,2.77,3)
  for(const side of [-1,1])box(shed,0xd3c19c,3.36,.98,side*2.7,.12,.88,1.02)
  batch(shed)
  for(const [place,tint] of [[quarry,0xe5954a],[ridge,0xffcb61],[valley,0xd6e4cc],[yard,0xffc247]]){
    for(const side of [-1,1]){
      const x=place.x+side*2.4,z=place.z,y=worldHeight(x,z)
      cyl(props,0x534636,x,y+.55,z,.095,1.4,'y',8)
      box(props,tint,x,y+1.24,z,.54,.27,.12)
    }
  }
  const towerX=ridge.x+5,towerZ=ridge.z-1
  const towerY=worldHeight(towerX,towerZ)
  for(const x of [-.9,.9])for(const z of [-.9,.9])box(props,0x665748,towerX+x,towerY+2.6,towerZ+z,.16,5.4,.16)
  box(props,0xd3b587,towerX,towerY+5.25,towerZ,2.5,.25,2.5)
  box(props,0x665748,towerX,towerY+6.32,towerZ,2.65,.18,2.65)
  batch(props)
  return scenery
}

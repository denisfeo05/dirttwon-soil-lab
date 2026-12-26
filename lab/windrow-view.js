import * as T from 'three/webgpu'
import {attribute} from 'three/tsl'
import {Windrow} from './windrow.js'

function clodGeometry(variant){
  const geometry=new T.IcosahedronGeometry(1,1)
  const position=geometry.attributes.position
  const colors=new Float32Array(position.count*3)
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const phase=variant*3.93
    const lobe=Math.sin(x*5.61+z*2.7+phase)*Math.cos(y*5.06-z*3.81+phase)
    const edge=Math.sin(x*11.3-y*7.9+z*6.9+phase)
    const radius=.89+.23*lobe+.10*edge
    position.setXYZ(i,x*radius*(.87+.09*variant),y*radius*(.66+.055*variant),z*radius)
    const tone=.9+.14*lobe+.11*edge
    colors.set([tone,tone,tone],i*3)
  }
  geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  geometry.computeVertexNormals()
  return geometry
}

export function windrowView(scene,sim,sun,gpu,grit){
  const limit=gpu?440:240
  const windrow=new Windrow(limit)
  const material=new T.MeshStandardNodeMaterial({vertexColors:true,flatShading:true,roughness:.89})
  material.roughnessNode=attribute('clodRoughness','float')
  const meshes=Array.from({length:4},(_,variant)=>{
    const geometry=clodGeometry(variant)
    const roughness=new T.InstancedBufferAttribute(new Float32Array(limit),1).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('clodRoughness',roughness)
    const mesh=new T.InstancedMesh(geometry,material,limit)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(limit*3),3).setUsage(T.DynamicDrawUsage)
    mesh.name='Dozer windrow'
    mesh.frustumCulled=false
    mesh.castShadow=variant<2
    mesh.receiveShadow=true
    mesh.visible=false
    scene.add(mesh)
    return {mesh,roughness}
  })
  const matrix=new T.Matrix4(),rotation=new T.Quaternion(),euler=new T.Euler(0,0,0,'YXZ')
  const origin=new T.Vector3(),scale=new T.Vector3(),color=new T.Color()
  const counts=new Uint16Array(meshes.length)
  return dt=>{
    counts.fill(0)
    for(const clod of windrow.step(sim.detail?.fine??sim,dt)){
      const {mesh,roughness}=meshes[clod.variant]
      const i=counts[clod.variant]++
      origin.set(clod.x,clod.y,clod.z)
      scale.setScalar(clod.size)
      rotation.setFromEuler(euler.set(-clod.spin,clod.angle,clod.offset*.48,'YXZ'))
      mesh.setMatrixAt(i,matrix.compose(origin,rotation,scale))
      clod.tint??=grit(clod.kind,clod.wet).color
      mesh.setColorAt(i,color.setHex(clod.tint).multiplyScalar(clod.shade))
      roughness.setX(i,.94-.49*clod.wet)
    }
    for(let n=0;n<meshes.length;n++){
      const {mesh,roughness}=meshes[n],count=counts[n]
      if(mesh.castShadow&&(count||mesh.visible))sun.shadow.needsUpdate=true
      mesh.count=count
      mesh.visible=count>0
      if(count){
        for(const attribute of [mesh.instanceMatrix,mesh.instanceColor,roughness]){
          attribute.clearUpdateRanges()
          attribute.addUpdateRange(0,count*attribute.itemSize)
          attribute.needsUpdate=true
        }
      }
    }
  }
}

import * as T from 'three/webgpu'
import {attribute,smoothstep,uv} from 'three/tsl'

const capacity=192

export function dust(scene){
  const geometry=new T.PlaneGeometry(1,1)
  const opacity=new T.InstancedBufferAttribute(new Float32Array(capacity),1)
  geometry.setAttribute('particleOpacity',opacity)
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false})
  const radius=uv().sub(.5).length()
  material.opacityNode=smoothstep(.12,.49,radius).oneMinus().mul(attribute('particleOpacity','float'))
  const mesh=new T.InstancedMesh(geometry,material,capacity)
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3)
  scene.add(mesh)
  const particles=[],position=new T.Vector3(),scale=new T.Vector3()
  const transform=new T.Matrix4(),color=new T.Color()

  return {
    clear(){particles.length=0;mesh.visible=false},
    emit(x,y,z,vx,vz,tint,life){
      if(particles.length>=capacity)return
      particles.push({x,y,z,vx,vz,tint,life,age:0})
    },
    update(dt,camera){
      let count=0
      for(const puff of particles){
        puff.age+=dt
        const age=puff.age/puff.life
        if(age>=1)continue
        puff.x+=puff.vx*dt
        puff.z+=puff.vz*dt
        puff.y+=dt*(.24+.32*(1-age))
        particles[count]=puff
        position.set(puff.x,puff.y,puff.z)
        const size=.27+age*1.03
        scale.set(size,size*.73,1)
        mesh.setMatrixAt(count,transform.compose(position,camera.quaternion,scale))
        mesh.setColorAt(count,color.setHex(puff.tint))
        opacity.setX(count,(1-age)**2*Math.min(1,age*10)*.29)
        count++
      }
      particles.length=count
      mesh.count=count
      mesh.visible=count>0
      if(count){
        mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=opacity.needsUpdate=true
      }
    }
  }
}

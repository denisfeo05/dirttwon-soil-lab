import * as T from 'three/webgpu'
import {attribute,positionWorld,smoothstep,time,transformNormalToView,vec3} from 'three/tsl'
import {N} from './soil.js'
import {tileSample} from './terrain-mesh.js'
import {gridGeometry} from './grid-geometry.js'

const visibleDepth=.002

export function waterSurface(scene,sim){
  const material=new T.MeshStandardNodeMaterial({
    color:0x627273,roughness:.13,metalness:.18,transparent:true,depthWrite:false
  })
  const depth=attribute('waterDepth','float')
  material.opacityNode=smoothstep(.002,.045,depth).mul(.48)
  const p=positionWorld
  const rippleX=p.x.mul(12).add(p.z.mul(7)).add(time.mul(1.7)).sin().mul(.021)
  const rippleZ=p.z.mul(13).sub(p.x.mul(4)).sub(time.mul(1.3)).sin().mul(.019)
  material.normalNode=transformNormalToView(vec3(rippleX,1,rippleZ).normalize())
  const patches=new Map(),wetTiles=new Set()

  function write(tile,mesh,full){
    const stride=tile.stride,n=100/stride
    const {position,waterDepth}=mesh.geometry.attributes
    const left=full?0:Math.ceil(tile.left/stride),right=full?n:Math.floor(tile.right/stride)
    const top=full?0:Math.ceil(tile.top/stride),bottom=full?n:Math.floor(tile.bottom/stride)
    if(left>right||top>bottom)return
    for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++){
      const index=row*(n+1)+col,x=col*stride,z=row*stride
      const water=tileSample(tile,x,z,sim.water,N,false)
      const floor=tileSample(tile,x,z,sim.h,N)
      // Water has its own mesh at the hydraulic head, with a mostly
      // horizontal normal. The shoreline blends into the wet ground.
      position.setY(index,floor+water+.002)
      waterDepth.setX(index,water)
    }
    const start=top*(n+1)+left,end=bottom*(n+1)+right+1
    for(const [attr,width] of [[position,3],[waterDepth,1]]){
      const pending=attr.updateRanges[0]
      const from=Math.min(start*width,pending?.start??start*width)
      const to=Math.max(end*width,pending?pending.start+pending.count:0)
      attr.clearUpdateRanges()
      attr.addUpdateRange(from,to-from)
      attr.needsUpdate=true
    }
    if(full)mesh.geometry.computeBoundingSphere()
  }

  return (tiles,tileSize)=>{
    if(!sim.drainage.active.size&&!patches.size)return
    if(sim.allDirty||sim.dirty.size||!patches.size){
      wetTiles.clear()
      for(const i of sim.drainage.active){
        if(sim.water[i]<visibleDepth)continue
        const z=(i/N)|0,x=i%N
        const row=Math.min(9,(z/100)|0),col=Math.min(9,(x/100)|0)
        wetTiles.add(row*10+col)
        if(x>0&&x<1000&&x%100===0)wetTiles.add(row*10+col-1)
        if(z>0&&z<1000&&z%100===0){
          wetTiles.add((row-1)*10+col)
          if(x>0&&x<1000&&x%100===0)wetTiles.add((row-1)*10+col-1)
        }
      }
    }
    for(const [key,patch] of patches)if(!wetTiles.has(key)){
      scene.remove(patch.mesh)
      patch.mesh.geometry.dispose()
      patches.delete(key)
    }
    for(const key of wetTiles){
      const tile=tiles[key]
      let patch=patches.get(key)
      const rebuild=!patch||patch.stride!==tile.stride||patch.size!==tileSize
      if(rebuild){
        const n=100/tile.stride
        const geometry=gridGeometry(tileSize,n)
        geometry.setAttribute('waterDepth',new T.BufferAttribute(new Float32Array((n+1)**2),1))
        if(patch){
          patch.mesh.geometry.dispose()
          patch.mesh.geometry=geometry
        }else{
          patch={mesh:new T.Mesh(geometry,material)}
          scene.add(patch.mesh)
          patches.set(key,patch)
        }
        patch.stride=tile.stride
        patch.size=tileSize
        patch.mesh.position.set(tile.x,0,tile.z)
        patch.mesh.receiveShadow=true
      }
      write(tile,patch.mesh,rebuild||sim.allDirty||tile.edgeChanged)
    }
  }
}

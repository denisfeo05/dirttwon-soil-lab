import * as T from 'three/webgpu'
import {N,D,clamp} from './soil.js'
import {topsoil} from './strata.js'
import {soilIds} from './soil-materials.js'
import {asphaltSurface,gravelSurface,spoilSurface} from './pavement.js'
import {worldCover} from './world.js'
import {trackFrame} from './track-stamps.js'
import {detailStride,interpolateVertex,tileSample} from './terrain-mesh.js'
import {terrainMaterial} from './terrain-material.js'
import {waterSurface} from './water-view.js'
import {gridGeometry} from './grid-geometry.js'

const surfaceTones=[[2.12,1.73,1.36],[3.05,2.77,1.98],[1.57,.96,.78]]
const cutTones=[[1.48,1.08,.86],[2.55,2.18,1.55],[1.18,.7,.58]]
export function soilSurface(scene,sim){
  const mat=terrainMaterial(),meshes=[]
  const frame=new Float32Array(4)
  const updateWater=waterSurface(scene,sim)
  let tileSize=100*D,world=false
  // The working area can use half-grid vertices on the coarse terrain.
  // Distant undisturbed ground uses every fourth vertex.
  for(let row=0;row<10;row++)for(let col=0;col<10;col++){
    const mesh=new T.Mesh(undefined,mat)
    mesh.receiveShadow=true
    const x=(col-4.5)*tileSize,z=(row-4.5)*tileSize
    mesh.position.set(x,0,z)
    scene.add(mesh)
    meshes.push({mesh,row,col,x,z,stride:0,hole:null,worked:false,left:100,right:0,top:100,bottom:0,edges:[1,1,1,1]})
  }
  // A culled patch may still have an upload pending from an earlier frame.
  function upload(attr,start,end){
    const pending=attr.updateRanges[0]
    if(pending){
      end=Math.max(end,pending.start+pending.count)
      start=Math.min(start,pending.start)
      attr.clearUpdateRanges()
    }
    attr.addUpdateRange(start,end-start)
    attr.needsUpdate=true
  }
  function update(tile,stride,grid=sim){
    const fine=grid!==sim,N=grid.side
    const {mesh,row,col}=tile
    const n=100/stride
    const full=sim.allDirty||tile.stride!==stride||tile.edgeChanged
    if(tile.stride!==stride){
      mesh.geometry.dispose()
      mesh.geometry=gridGeometry(tileSize,n)
      tile.hole=null
      // Share a vertex buffer to fit the eight-buffer WebGPU baseline.
      mesh.geometry.setAttribute('terrainTint',new T.BufferAttribute(new Float32Array((n+1)**2*4),4))
      mesh.geometry.setAttribute('surfaceMix',new T.BufferAttribute(new Uint8Array((n+1)**2*4),4,true))
      mesh.geometry.setAttribute('soilState',new T.BufferAttribute(new Uint8Array((n+1)**2*4),4,true))
      // Byte vertex formats still need a four-byte stride on WebGPU.
      mesh.geometry.setAttribute('soilBlend',new T.BufferAttribute(new Uint8Array((n+1)**2*4),4,true))
      mesh.geometry.setAttribute('soilWork',new T.BufferAttribute(new Uint8Array((n+1)**2*4),4,true))
      mesh.geometry.setAttribute('trackFrame',new T.BufferAttribute(new Float32Array((n+1)**2*4),4))
      mesh.geometry.boundingSphere=world||tileSize>100*D?null:new T.Sphere(new T.Vector3(),6)
      tile.stride=stride
    }
    if(full&&!fine&&tile.hole!==tile.nextHole){
      // A real opening keeps shadows and depth testing on the same surface.
      const indices=mesh.geometry.index,box=tile.nextHole
      let length=0
      for(let j=0;j<n;j++)for(let u=0;u<n;u++){
        if(box&&u>=box.x&&u<box.x+100&&j>=box.z&&j<box.z+100)continue
        const a=j*(n+1)+u,b=a+n+1
        indices.array[length++]=a;indices.array[length++]=b;indices.array[length++]=a+1
        indices.array[length++]=b;indices.array[length++]=b+1;indices.array[length++]=a+1
      }
      indices.needsUpdate=true
      mesh.geometry.setDrawRange(0,length)
      tile.hole=box
    }
    const {position,terrainTint,normal,surfaceMix,soilState,soilBlend,soilWork,trackFrame:trackAttribute}=mesh.geometry.attributes
    const {h,spacing,x0,z0}=grid
    const left=full?0:Math.ceil(tile.left/stride),right=full?n:Math.floor(tile.right/stride)
    const top=full?0:Math.ceil(tile.top/stride),bottom=full?n:Math.floor(tile.bottom/stride)
    const increment=stride===.5?2:1
    for(let j=top;j<=bottom;j+=increment)for(let u=left;u<=right;u+=increment){
      const k=j*(n+1)+u
      const x=fine?u+9:col*100+u*stride,z=fine?j+9:row*100+j*stride,i=z*N+x
      const type=grid.surfaceType(i),raw=surfaceTones[type],sub=cutTones[type]
      const paving=grid.pavement.surface(i)
      const boundary=fine&&(u===0||u===n||j===0||j===n)
      const y=boundary?sim.sample(sim.h,x*spacing+x0,z*spacing+z0):fine?h[i]:tileSample(tile,u*stride,j*stride,h,N)
      const dx=h[x>0?i-1:i]-h[x<N-1?i+1:i]
      const dz=h[z>0?i-N:i]-h[z<N-1?i+N:i]
      const scale=1/Math.hypot(dx,spacing*2,dz)
      position.setY(k,y);normal.setXYZ(k,dx*scale,2*spacing*scale,dz*scale)
      const depth=Math.max(0,grid.datum[i]-grid.native[i]),cut=clamp(depth/.62,0,1)
      const exposed=grid.scar[i]*clamp(depth/.014,0,1)
      const loose=paving===spoilSurface?grid.pavement.mobile(i):paving?0:grid.fill[i]
      const deposit=loose>.001?grid.depositHeading[i]:0
      const direction=(deposit-1)*(2*Math.PI/255)
      soilWork.setXYZW(k,deposit?.5+.5*Math.sin(direction):.5,deposit?.5+.5*Math.cos(direction):.5,
        grid.pack[i],deposit?clamp(loose/.035,0,1):0)
      const mixed=grid.mixed&&grid.fill[i]>0&&!paving
      const bareCrust=clamp(grid.crust[i]/120,0,1)*clamp(1-loose/.026,0,1)
      const rootZone=exposed*clamp(1-depth/.23,0,1)
      soilBlend.setXYZW(k,mixed?grid.looseSand[i]:Number(type===soilIds.sand),
        mixed?grid.looseClay[i]:Number(type===soilIds.clay),bareCrust,rootZone)
      const worked=clamp(loose*5+Math.max(0,cut-.04)*8+exposed*.75,0,1)
      const print=grid.print[i]
      const sod=grid.strata?clamp(1-depth/(.045*grid.strata.scale[i]),0,1):1
      const cover=world&&!paving?worldCover(x*spacing+x0,z*spacing+z0,y)*sod*(1-.9*clamp(worked+print*1.3,0,1)):0
      const stamp=print>0?grid.stamps.get(i):0
      surfaceMix.setXYZW(k,cover,paving?Number(paving===gravelSurface):.53*grid.stoneShare(i),Number(paving===asphaltSurface),stamp?print:0)
      trackFrame(stamp,u*tileSize/n-tileSize/2,j*tileSize/n-tileSize/2,frame)
      if(!stamp&&grid.knifeHeading[i]){
        const heading=(grid.knifeHeading[i]-1)*2*Math.PI/255
        frame[0]=Math.sin(heading);frame[1]=Math.cos(heading)
      }
      trackAttribute.setXYZW(k,frame[0],frame[1],frame[2],frame[3])
      const wet=grid.wet[i],tone=1-.46*wet
      const pond=clamp(grid.water[i]/.018,0,1)
      soilState.setXYZW(k,wet,exposed,clamp(loose/.18,0,1),pond)
      const dry=paving===asphaltSurface?.79:paving===gravelSurface?.97:type===soilIds.sand?.98:type===soilIds.clay?.84:.94
      const damp=paving===asphaltSurface?.67:paving===gravelSurface?.85:type===soilIds.sand?.84:type===soilIds.clay?.36:.62
      const roughness=dry+(damp-dry)*wet-.08*grid.print[i]
      const finishRoughness=roughness+(.10-roughness)*pond
      const humus=grid.strata&&!loose&&grid.bed(i)===topsoil?.78:1
      const shade=humus*(1-.16*print-.12*grid.pack[i]+.08*pond)*
        clamp(1+(y*4-h[i-1]-h[i+1]-h[i-N]-h[i+N]||0)*1.3,.52,1.23)
      const r0=T.MathUtils.lerp(raw[0],sub[0],cut*.55),g0=T.MathUtils.lerp(raw[1],sub[1],cut*.55)
      const b0=T.MathUtils.lerp(raw[2],sub[2],cut*.55)
      if(paving===asphaltSurface||paving===gravelSurface){
        const tint=paving===asphaltSurface?.48:1.38
        const finish=tint*(1-.15*wet-.12*grid.print[i])*(1-.32*pond)
        terrainTint.setXYZW(k,finish,finish*1.12,finish*1.27,finishRoughness)
      }else if(world){
        const bare=1-cover
        terrainTint.setXYZW(k,
          ((r0-.19)*bare+1.01*cover-.55*pond)*tone*shade,
          ((g0-.06)*bare+1.79*cover-.28*pond)*tone*shade,
          ((b0-.12)*bare+.72*cover-.12*pond)*tone*shade,finishRoughness)
      }else terrainTint.setXYZW(k,(r0-.5*pond)*tone*shade,(g0-.22*pond)*tone*shade,
        (b0-.12*pond)*tone*shade,finishRoughness)
    }
    if(stride===.5){
      const attributes=[normal,terrainTint,surfaceMix,soilState,soilBlend,soilWork,trackAttribute]
      for(let j=top;j<=bottom;j++)for(let u=left+(j%2===0?1:0);u<=right;u+=j%2===0?2:1){
        const k=j*(n+1)+u
        position.setY(k,tileSample(tile,u*stride,j*stride,h,N))
        interpolateVertex(attributes,j,u,n+1)
      }
    }
    const start=(top*(n+1)+left)*3,end=(bottom*(n+1)+right+1)*3
    if(left<=right&&top<=bottom){
      upload(position,start,end)
      upload(normal,start,end)
      upload(terrainTint,start/3*4,end/3*4)
      upload(surfaceMix,start/3*4,end/3*4)
      upload(soilState,start/3*4,end/3*4)
      upload(soilBlend,start/3*4,end/3*4)
      upload(soilWork,start/3*4,end/3*4)
      upload(trackAttribute,start/3*4,end/3*4)
      if((world||tileSize>100*D)&&full)mesh.geometry.computeBoundingSphere()
    }
  }
  const inset={mesh:new T.Mesh(undefined,mat),left:100,right:0,top:100,bottom:0,stride:0}
  inset.mesh.receiveShadow=true
  scene.add(inset.mesh)
  function collectDirty({left,right,size}){
    // Include the coarse stitch stencil on both sides of shared edges.
    if(size)for(let z=0;z<N;z++){
      if(left[z]===N)continue
      if(sim.detail){
        const {left:x,top:y}=sim.detail
        if(z>=y&&z<=y+103&&left[z]<=x+103&&right[z]>=x){
          inset.left=Math.max(0,Math.min(inset.left,left[z]-x-4))
          inset.right=Math.min(100,Math.max(inset.right,right[z]-x+1))
          inset.top=Math.max(0,Math.min(inset.top,z-y-4))
          inset.bottom=Math.min(100,Math.max(inset.bottom,z-y+1))
        }
      }
      for(let j=Math.max(0,Math.floor((z-5)/100));j<=Math.min(9,Math.floor((z+4)/100));j++)
        for(let k=Math.max(0,Math.floor((left[z]-5)/100));k<=Math.min(9,Math.floor((right[z]+4)/100));k++){
          const tile=meshes[j*10+k]
          tile.left=Math.max(0,Math.min(tile.left,left[z]-4-k*100))
          tile.right=Math.min(100,Math.max(tile.right,right[z]+4-k*100))
          tile.top=Math.max(0,Math.min(tile.top,z-4-j*100))
          tile.bottom=Math.min(100,Math.max(tile.bottom,z+4-j*100))
        }
    }
  }
  return ()=>{
    world=sim.world
    const detail=sim.detail
    inset.mesh.visible=!!detail
    if(tileSize!==sim.spacing*100){
      tileSize=sim.spacing*100
      for(const tile of meshes){
        tile.x=(tile.col-4.5)*tileSize;tile.z=(tile.row-4.5)*tileSize
        tile.mesh.position.set(tile.x,0,tile.z)
        tile.stride=0
      }
    }
    if(sim.allDirty){
      for(const tile of meshes)tile.worked=false
    }
    collectDirty(sim.dirty)
    collectDirty(sim.finishDirty)
    for(const tile of meshes){
      if(tile.top<=tile.bottom)tile.worked=true
      const distance=Math.hypot(tile.x-sim.p.x,tile.z-sim.p.z)
      const near=detailStride(tile,sim.p,tileSize,sim.spacing)
      const x=detail?detail.left+2-tile.col*100:Infinity,z=detail?detail.top+2-tile.row*100:Infinity
      const adjacent=Math.max(Math.abs(x),Math.abs(z))<=100
      tile.nextHole=!adjacent||Math.abs(x)===100||Math.abs(z)===100?null:
        tile.hole?.x===x&&tile.hole?.z===z?tile.hole:{x,z}
      tile.nextStride=adjacent?1:near<1?near:world?(distance<30?1:distance<59&&tile.worked?2:4):
        distance<Math.max(8.7,tileSize*.9)||tile.worked?1:4
    }
    for(let i=0;i<meshes.length;i++){
      const tile=meshes[i],stride=tile.nextStride
      const neighbors=[tile.row>0?meshes[i-10]:null,tile.row<9?meshes[i+10]:null,
        tile.col>0?meshes[i-1]:null,tile.col<9?meshes[i+1]:null]
      const edges=neighbors.map(other=>Math.max(stride,other?.nextStride??stride))
      tile.edgeChanged=tile.hole!==tile.nextHole||edges.some((edge,n)=>edge!==tile.edges[n])
      tile.edges=edges
      if(sim.allDirty||tile.top<=tile.bottom||tile.stride!==stride||tile.edgeChanged)update(tile,stride)
    }
    if(detail){
      inset.edgeChanged=inset.revision!==detail.revision||inset.grid!==detail
      inset.revision=detail.revision;inset.grid=detail
      inset.mesh.position.set(detail.cx,0,detail.cz)
      if(sim.allDirty||inset.edgeChanged||inset.top<=inset.bottom)update(inset,.25,detail.fine)
      inset.left=inset.top=100;inset.right=inset.bottom=0
    }else inset.grid=null
    updateWater(meshes,tileSize)
    for(const tile of meshes){
      tile.left=tile.top=100
      tile.right=tile.bottom=0
    }
    sim.allDirty=false
    if(sim.dirty.size)sim.dirty.clear()
    if(sim.finishDirty.size)sim.finishDirty.clear()
  }
}

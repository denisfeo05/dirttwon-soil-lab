import * as T from 'three'

// Telescopic rams are anchored in the local frames of two articulated parts.
export function ram(root,from,start,to,end,r=.097){
  const geom=new T.CylinderGeometry(1,1,1,14)
  const parts=[0x343b3c,0xf6a210,0xaab4bb,0x353c3e].map((color,j)=>{
    const m=new T.Mesh(geom,new T.MeshStandardMaterial({color,roughness:j===2?.18:.5,metalness:j===2?.81:.34}))
    m.userData.dynamic=true
    m.castShadow=true;root.add(m)
    return m
  })
  const a=new T.Vector3(),b=new T.Vector3(),dir=new T.Vector3(),up=new T.Vector3(0,1,0)
  const barrel=new T.Vector3(...start),piston=new T.Vector3(...end)
  let length
  root.userData.hydraulics.push(()=>{
    for(const part of parts)part.visible=to.visible
    root.worldToLocal(from.localToWorld(a.copy(barrel)))
    root.worldToLocal(to.localToWorld(b.copy(piston)))
    const l=dir.subVectors(b,a).length()
    length??=l*.65
    const base=Math.min(length,l*.92)
    dir.normalize()
    function section(j,u,v,width){
      const o=parts[j]
      o.position.copy(a).addScaledVector(dir,(u+v)/2)
      o.scale.set(width,Math.max(.001,v-u),width)
      o.quaternion.setFromUnitVectors(up,dir)
    }
    section(0,0,.1,r*1.25)
    section(1,.08,base,r)
    section(2,base,l,r*.62)
    section(3,base-.09,base,r*1.14)
  })
}
export function line(parent,points,r=.026,color=0x202123){
  const path=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)))
  const mesh=new T.Mesh(new T.TubeGeometry(path,15,r,6,false),new T.MeshStandardMaterial({color,roughness:.65}))
  parent.add(mesh)
  return mesh
}
export function decal(parent,label,x,y,z,width,angle=0){
  const c=document.createElement('canvas')
  c.width=512;c.height=128
  const g=c.getContext('2d')
  g.fillStyle='#21262b';g.fillRect(0,0,512,128)
  g.fillStyle='#ffe2a1';g.font='italic 900 85px Arial';g.textAlign='center'
  g.fillText(label,282,95,394)
  g.fillStyle='#ffae13'
  for(let i=0;i<2;i++)g.fillRect(19+i*25,29,14,73)
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  const mesh=new T.Mesh(new T.PlaneGeometry(width,width/4),new T.MeshStandardMaterial({map,roughness:.46}))
  mesh.position.set(x,y,z);mesh.rotation.y=angle;mesh.userData.dynamic=true;parent.add(mesh)
}
export function wornPaint(){
  const c=document.createElement('canvas')
  c.width=c.height=256
  const g=c.getContext('2d')
  const grad=g.createLinearGradient(0,0,0,256)
  grad.addColorStop(0,'#fff');grad.addColorStop(.8,'#faf9f7');grad.addColorStop(1,'#e1dace')
  g.fillStyle=grad;g.fillRect(0,0,256,256)
  let seed=68
  const rand=()=>((seed=Math.imul(seed,48271)>>>0)/4294967296)
  for(let j=0;j<2300;j++){
    const y=rand()**.34*256,x=rand()*256
    g.fillStyle='rgba(62,48,38,'+(.03+rand()**8*.53)+')'
    g.fillRect(x,y,rand()**30*9+1,rand()*1.7)
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  return map
}

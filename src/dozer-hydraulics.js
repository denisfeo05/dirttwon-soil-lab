import * as T from 'three'

// A constant-section hose. Reuse its buffers and transport the normal along
// the curve so the tube stays round even when the ports move past each other.
function hose(root,part,material,start,end,side){
  const n=14,sides=7
  const path=new T.CubicBezierCurve3()
  const geo=new T.PlaneGeometry(1,1,sides,n)
  const {position,normal}=geo.attributes
  const tube=part(root,geo,material,0,0,0)
  tube.frustumCulled=false
  tube.userData.dynamic=true
  const tangent=new T.Vector3(),across=new T.Vector3(),up=new T.Vector3(),point=new T.Vector3()
  path.v0.copy(start)
  path.v1.copy(start).add(new T.Vector3(side*.1,.37,-.29))
  return ()=>{
    path.v3.copy(end)
    path.v2.copy(end).add(new T.Vector3(side*.23,.21,-.19))
    across.set(side,0,0)
    for(let i=0;i<=n;i++){
      path.getPoint(i/n,point)
      path.getTangent(i/n,tangent)
      up.crossVectors(across,tangent).normalize()
      across.crossVectors(tangent,up).normalize()
      for(let j=0;j<=sides;j++){
        const a=j*2*Math.PI/sides,c=Math.cos(a),s=Math.sin(a)
        const x=across.x*c+up.x*s,y=across.y*c+up.y*s,z=across.z*c+up.z*s
        const k=i*(sides+1)+j
        position.setXYZ(k,point.x+.021*x,point.y+.021*y,point.z+.021*z)
        normal.setXYZ(k,x,y,z)
      }
    }
    position.needsUpdate=normal.needsUpdate=true
  }
}

// The barrel, packing gland and hose fittings stay rigid. A second sliding
// sleeve lets the lift cylinders keep their stroke at full blade height.
export function dozerRam(root,kit,m,from,start,to,end,r,length,side,feed){
  const {cyl,group,batch,part}=kit
  const barrel=group(root),sleeve=group(root)
  const rod=cyl(root,m.chrome,0,0,0,r*.54,1,'y',24)
  rod.userData.dynamic=true
  cyl(barrel,m.amber,0,length/2,0,r,length, 'y',24)
  cyl(barrel,m.gold,0,length/2,0,r*1.01,length-.14,'y',24)
  for(const u of [.053,length-.054])cyl(barrel,m.iron,0,u,0,r*1.14,.097,'y',24)
  cyl(barrel,m.steel,0,length,0,r*1.03,.026,'y',24)
  cyl(barrel,m.seal,0,length+.016,0,r*.82,.016,'y',24)
  const stage=length*.76
  cyl(sleeve,m.steel,0,-stage*.5,0,r*.74,stage,'y',24)
  cyl(sleeve,m.iron,0,0,0,r*.83,.055,'y',24)
  cyl(sleeve,m.seal,0,.03,0,r*.62,.018,'y',20)
  const lines=[]
  for(const j of [0,1]){
    const y=.128+j*.108
    cyl(barrel,m.iron,r*side,y,0,.044,.08,'x',12)
    cyl(barrel,m.steel,(r+.052)*side,y,0,.037,.046,'x',6)
    const port=new T.Vector3(side*(r+.074),y,0),point=new T.Vector3()
    const source=new T.Vector3(...feed).add(new T.Vector3(j*.076*side,0,0))
    cyl(from,m.iron,source.x,source.y,source.z,.036,.082,'y',8)
    const line=group(from)
    const update=hose(line,part,m.hose,source,point,side)
    lines.push({port,point,update})
  }
  batch(barrel);batch(sleeve)
  const a=new T.Vector3(...start),b=new T.Vector3(...end)
  const axis=new T.Vector3(0,1,0),dir=new T.Vector3(),target=new T.Vector3()
  root.userData.hydraulics.push(()=>{
    root.worldToLocal(from.localToWorld(barrel.position.copy(a)))
    root.worldToLocal(to.localToWorld(target.copy(b)))
    const distance=dir.subVectors(target,barrel.position).length()
    dir.normalize()
    barrel.quaternion.setFromUnitVectors(axis,dir)
    const extension=Math.max(0,distance-length-stage)
    sleeve.visible=extension>.012
    sleeve.position.copy(barrel.position).addScaledVector(dir,length+extension)
    sleeve.quaternion.copy(barrel.quaternion)
    rod.position.copy(sleeve.position).lerp(target,.5)
    rod.scale.y=Math.max(.001,distance-length-extension)
    rod.quaternion.copy(barrel.quaternion)
    for(const {port,point,update} of lines){
      from.worldToLocal(barrel.localToWorld(point.copy(port)))
      update()
    }
  })
}

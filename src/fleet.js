import {buildDozer} from './dozer.js'
import {buildGrader} from './grader.js'
import {ram,line,decal,wornPaint} from './detail.js'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const metal=new Map(), tire=0x202328, frame=0x30353b, steel=0x798183, yellow=0xffac0c, black=0x14191c, ivory=0xfff5c5
const glass=new T.MeshStandardMaterial({color:0x517489,metalness:.37,roughness:.18,envMapIntensity:.49,opacity:.63,transparent:true,depthWrite:false})
const light=new T.MeshBasicMaterial({color:0xfffaeb}),red=new T.MeshBasicMaterial({color:0xff3621})
const orange=new T.MeshBasicMaterial({color:0xff7500})
function mat(m){
  if(typeof m!=='number')return m
  if(m===yellow&&!metal.has(m))metal.set(m,new T.MeshStandardMaterial({color:0xffae0b,map:wornPaint(),roughness:.47,metalness:.18}))
  if(!metal.has(m))metal.set(m,new T.MeshStandardMaterial({color:m,roughness:m===steel?.36:.61,metalness:m===steel?.55:.15}))
  return metal.get(m)
}
export function group(p,x=0,y=0,z=0){
  const g=new T.Group();p?.add(g);g.position.set(x,y,z);return g
}
export function part(p,geo,m,x,y,z){
  const obj=new T.Mesh(geo,mat(m));obj.castShadow=obj.receiveShadow=true
  obj.position.set(x,y,z);p.add(obj);return obj
}
export function box(p,m,x,y,z,w,h,d,r=0){
  return part(p,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),m,x,y,z)
}
export function cyl(p,m,x,y,z,r,h,axis='y',n=16){
  const obj=part(p,new T.CylinderGeometry(r,r,h,n),m,x,y,z)
  if(axis==='x')obj.rotation.z=Math.PI/2
  if(axis==='z')obj.rotation.x=Math.PI/2
  return obj
}
export function beam(p,m,a,b,r){
  const v=new T.Vector3(...a),w=new T.Vector3(...b)
  const obj=cyl(p,m,...v.clone().lerp(w,.5).toArray(),r,v.distanceTo(w),'y',8)
  obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),w.sub(v).normalize())
  return obj
}
// Collapse static parts, keeping separately animated subassemblies.
export function batch(g){
  const buckets=new Map()
  for(const obj of [...g.children]){
    if(!obj.isMesh||obj.userData.dynamic)continue
    obj.updateMatrix()
    const m=obj.material
    if(!buckets.has(m))buckets.set(m,[])
    const geo=obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry
    geo.applyMatrix4(obj.matrix)
    buckets.get(m).push(geo)
    g.remove(obj)
  }
  for(const [m,arr] of buckets)part(g,mergeGeometries(arr),m,0,0,0)
}
function beacon(parent,x,y,z){
  const light=group(parent,x,y,z)
  let root=parent
  while(root.parent)root=root.parent
  const glow=new T.MeshBasicMaterial({color:0xff9d17,transparent:true,opacity:.6,depthWrite:false})
  cyl(light,glow,0,0,0,.136,.214)
  root.userData.beacon=light
  root.userData.glow=glow
}
function cabin(p,y,z,w=1.72,d=1.68,color=yellow,interiorOnly=false){
  const cab=group(p,0,y,z)
  let root=p
  while(root.parent)root=root.parent
  root.userData.eye=group(cab,0,1.15,.095)
  box(cab,frame,0,.1,0,w,.32,d,.09)
  box(cab,black,0,.42,.15,.61,.16,.66,.07)
  box(cab,tire,0,.74,.36,.63,.74,.15,.065).rotation.x=.1
  box(cab,frame,0,1.22,.39,.39,.27,.15,.07)
  box(cab,frame,0,.49,-d*.37,w*.88,.31,.38,.07)
  const levers=root.userData.index<2
  if(!levers)beam(cab,tire,[0,.36,-.59],[0,.78,-.44],.038)
  const steering=group(cab,0,.79,-.415)
  steering.rotation.x=1.16
  const rim=group(steering)
  root.userData.rim=rim
  steering.visible=!levers
  part(rim,new T.TorusGeometry(.206,.017,8,24),black,0,0,0)
  cyl(rim,frame,0,0,0,.054,.041,'z')
  for(const a of [-.24,Math.PI+.24,-Math.PI/2])beam(rim,tire,[0,0,0],[.208*Math.cos(a),.208*Math.sin(a),0],.014)
  batch(rim)
  const panel=group(cab,0,.661,-d*.37+.092)
  panel.rotation.x=-.48
  box(panel,tire,0,0,0,.57,.204,.085,.023)
  for(const s of [-1,1]){
    cyl(panel,steel,.168*s,0,.045,.086,.02,'z',22)
    cyl(panel,black,.168*s,0,.06,.076,.02,'z',22)
    for(let i=0;i<11;i++){
      const a=i/10*4.52-.69
      box(panel,ivory,.168*s+.062*Math.cos(a),.062*Math.sin(a),.072,.005,.012,.004).rotation.z=a-Math.PI/2
    }
    const pivot=group(panel,.168*s,0,.079)
    box(pivot,red,0,.022,0,.007,.067,.006)
    root.userData[s<0?'speedNeedle':'tachNeedle']=pivot
  }
  box(panel,0x457775,0,0,.054,.116,.094,.035)
  for(let i=0;i<3;i++)box(panel,light,-.013,.028-i*.026,.073,.064-.014*i,.005,.004)
  batch(panel)
  for(const s of [-1,1]){
    box(cab,tire,s*.41,.59,.09,.13,.12,.43,.045)
    const stick=group(cab,s*.38,.59,levers?-.26:-.08)
    box(stick,frame,0,.03,0,.125,.11,.21,.023)
    for(let i=0;i<4;i++)cyl(stick,tire,0,.093+i*.022,0,.062-i*.006,.018)
    cyl(stick,steel,0,.194,0,.017,.126)
    box(stick,black,0,.278,0,.078,.115,.084,.03)
    cyl(stick,s>0?0xcd3d22:yellow,0,.321,.025,.018,.036)
    box(stick,steel,0,.282,.045,.03,.021,.007)
    batch(stick)
    root.userData.levers.push(stick)
    for(let i=0;i<5;i++)cyl(cab,i%2?0xa6331c:steel,s*(.63+i*.068),1.691,d*.48,.016,.063,'z',6)
  }
  if(interiorOnly)return cab
  box(cab,glass,0,.89,0,w-.1,1.42,d-.09,.06)
  box(cab,black,0,1.6,0,w+.12,.14,d+.1,.055)
  box(cab,color,0,1.72,0,w+.19,.17,d+.19,.07)
  box(cab,frame,0,1.825,0,w*.63,.07,d*.59,.03)
  for(const s of [-1,1]){
    for(const t of [-1,1]){
      box(cab,black,s*(w/2-.055),.9,t*(d/2-.05),.13,1.55,.14,.026)
      box(cab,frame,s*.54,1.55,t*(d/2+.065),.35,.2,.17,.04)
      box(cab,light,s*.54,1.55,t*(d/2+.16),.26,.115,.03)
    }
    const l=w/2*s
    box(cab,frame,l,.9,.27,.055,1.34,.067)
    box(cab,black,l,.41,0,.06,.085,d)
    beam(cab,frame,[l,1.45,-d/2],[l+.41*s,1.45,-d/2],.04)
    box(cab,tire,l+.4*s,1.26,-d/2,.22,.39,.11,.04)
    const mirror=box(cab,steel,l+.4*s,1.26,-d/2+.058,.18,.33,.02)
    mirror.userData.dynamic=true
    root.userData.mirrors.push(mirror)
    box(cab,steel,l+s*.05,.58,.12,.04,.05,.22)
  }
  beam(cab,black,[-.3,.27,d/2],[.4,1.23,d/2],.022)
  beam(cab,black,[.38,.95,d/2],[.38,1.42,d/2],.021)
  cyl(cab,black,-.62,1.87,.36,.15,.13)
  for(let i=0;i<4;i++)cyl(cab,orange,-.62,1.97+i*.055,.36,.117+i*.002,.049)
  beacon(cab,-.62,2.04,.36)
  cyl(cab,frame,-.62,2.173,.36,.12,.032)
  for(const s of [-1,1]){
    beam(cab,black,[s*(w*.5+.047),.43,-.14],[s*(w*.5+.047),1.23,-.14],.025)
    box(cab,frame,0,1.47,s*(d/2),w,.045,.099)
    for(let i=0;i<6;i++)box(cab,black,s*(.09+i*.075),1.865,0,.029,.045,d*.48)
  }
  cyl(cab,frame,.72,2.12,.51,.019,.76)
  batch(cab)
}
function engine(p,z,y,width,depth){
  box(p,yellow,0,y,z,width,.93,depth,.12)
  box(p,frame,0,y+.49,z,width*.74,.07,depth*.72,.025)
  for(const s of [-1,1]){
    box(p,black,s*width/2,y,z,.04,.64,depth*.65)
    for(let i=0;i<6;i++)box(p,frame,s*(width/2+.03),y-.26+i*.102,z,.04,.042,depth*.61)
  }
  cyl(p,frame,.68,y+.92,z,.135,1.2)
  cyl(p,black,.68,y+1.57,z,.091,.35)
  cyl(p,steel,.68,y+1.23,z,.15,.06)
}
function tracks(p){
  for(const s of [-1,1]){
    const x=1.23*s
    box(p,black,x,.66,0,.83,1.18,3.54,.14)
    box(p,yellow,x+s*.41,.66,0,.075,.56,3.45,.03)
    for(let j=-3;j<=3;j++){
      const end=Math.abs(j)===3,z=j*.55,r=end?.565:.32
      cyl(p,tire,x,end?.65:.44,z,r,.87,'x',22)
      cyl(p,frame,x+s*.439,end?.65:.44,z,r*.84,.085,'x')
      cyl(p,end?yellow:steel,x+s*.49,end?.65:.44,z,r*.57,.074,'x')
      cyl(p,black,x+s*.54,end?.65:.44,z,r*.23,.08,'x')
      if(end)for(let k=0;k<8;k++)cyl(p,steel,x+s*.54,.65+.236*Math.cos(k*Math.PI/4),z+.236*Math.sin(k*Math.PI/4),.033,.05,'x',6)
    }
    const belt=group(p,x,0,0)
    const length=3.3, radius=.59, total=2*length+Math.PI*2*radius
    const links=[]
    // Each tread follows the straight spans and two circular end sprockets.
    for(let j=0;j<40;j++){
      const link=group(belt)
      box(link,frame,0,0,0,.96,.095,.25)
      box(link,0x535456,0,.065,0,.96,.055,.064)
      for(const side of [-1,1])box(link,0x75695a,side*.415,.054,0,.065,.016,.18)
      links.push(link)
    }
    function advance(t){
      links.forEach((g,i)=>{
        let f=((i/40*total+t)%total+total)%total
        const s=f<total/2?1:-1
        f%=total/2
        let a=Math.max(0,(f-length)/radius)
        g.position.set(0,.66+s*radius*Math.cos(a),s*((f<length?f-length/2:length/2)+radius*Math.sin(a)))
        g.rotation.x=a+(s===1?0:Math.PI)
      })
    }
    advance(0)
    const inst=new T.InstancedMesh(new T.BoxGeometry(),mat(frame),160)
    let k=0
    links[0].children.forEach(child=>{
      child.geometry.computeBoundingBox()
      const geo=child.geometry.boundingBox.getSize(new T.Vector3())
      child.scale.copy(geo);child.updateMatrix()
      for(let i=0;i<40;i++)inst.setColorAt(k++,child.material.color)
    })
    inst.material=mat(0xffffff)
    const tmp=new T.Matrix4()
    const update=t=>{
      advance(t)
      let k=0
      for(const child of links[0].children)for(const link of links){
        link.updateMatrix()
        inst.setMatrixAt(k++,tmp.multiplyMatrices(link.matrix,child.matrix))
      }
      inst.instanceMatrix.needsUpdate=true
    }
    inst.userData.dynamic=true;inst.castShadow=inst.receiveShadow=true
    belt.clear();belt.add(inst);update(0)
    p.userData.treads.push((t,p)=>update(-t-s*p.a*1.23))
  }
}
function wheel(p,x,z,r=.65){
  const hub=group(p,x,r,z),g=group(hub)
  p.userData.wheels.push({hub,r,x,z})
  cyl(g,tire,0,0,0,r,.76,'x',24)
  for(let i=0;i<20;i++){
    const a=i/10*Math.PI
    box(g,frame,0,Math.sin(a)*r,Math.cos(a)*r,.78,.109,.08).rotation.x=-a
  }
  cyl(g,black,0,0,0,r*.73,.8,'x')
  cyl(g,yellow,0,0,0,r*.58,.825,'x')
  cyl(g,frame,0,0,0,r*.32,.88,'x')
  cyl(g,steel,0,0,0,r*.21,.92,'x')
  for(let i=0;i<10;i++){
    const a=i/5*Math.PI
    cyl(g,steel,Math.sign(x)*.431,Math.sin(a)*r*.44,Math.cos(a)*r*.44,.033,.075,'x',6)
  }
  batch(g)
  p.userData.treads.push(t=>g.rotation.x=-t/r)
}
function hazard(p,z,y,w){
  box(p,black,0,y,z,w,.27,.05)
  for(let i=-w/2+.15;i<w/2-.08;i+=.31)box(p,yellow,i,y,z+.03,.162,.287,.021).rotation.z=-.49
}
function bulldozer(p){
  buildDozer(p,{group,part,box,cyl,beam,batch,cabin,beacon})
}
function originalDozer(p){
  tracks(p)
  box(p,black,0,1.36,0,2.62,.39,4.35,.07)
  box(p,yellow,0,1.56,0,3.35,.19,4.36,.06)
  engine(p,-1.23,1.99,1.99,2.12)
  cabin(p,1.69,.75)
  box(p,yellow,0,1.86,1.875,2.33,.81,.71,.12)
  box(p,black,0,1.83,2.24,1.58,.65,.08,.04)
  for(let i=-3;i<=3;i++)box(p,0x494943,0,1.85+i*.075,2.295,1.47,.022,.05)
  for(const s of [-1,1]){
    box(p,frame,s*1.03,1.97,2.245,.32,.32,.08,.025)
    box(p,red,s*1.03,2.014,2.29,.243,.104,.04)
    box(p,orange,s*1.03,1.89,2.29,.243,.07,.04)
    for(const z of [-.24,1.54,2.03])cyl(p,black,s*1.54,1.99,z,.04,.87)
    beam(p,black,[s*1.54,2.43,-.24],[s*1.54,2.43,2.03],.043)
    beam(p,black,[s*1.54,2.43,2.03],[s*1.12,2.43,2.03],.043)
    for(const z of [-.14,1.15])cyl(p,steel,s*1.34,1.685,z,.135,.075)
  }
  box(p,yellow,0,1.22,2.12,2.1,.42,.51,.04)
  hazard(p,2.397,1.24,1.96)
  box(p,frame,0,.86,2.15,.85,.39,.53,.06)
  cyl(p,steel,0,.84,2.45,.16,.42,'x')
  const blade=group(p,0,0,-2.95)
  box(blade,yellow,0,.74,0,4.32,1.39,.26,.07).rotation.x=-.11
  box(blade,steel,0,.12,-.145,4.36,.245,.15,.025)
  box(blade,yellow,0,1.46,-.13,4.4,.15,.43,.04)
  for(let i=-6;i<=6;i++)box(blade,frame,.334*i,1.645,-.04,.17,.28,.085)
  box(blade,yellow,0,1.79,-.08,4.32,.1,.18)
  const supports=group(p)
  for(const s of [-1,1]){
    box(blade,yellow,2.12*s,.72,-.16,.135,1.41,.57)
    box(supports,yellow,1.815*s,.61,-1.59,.21,.24,2.69,.045)
    for(let k=0;k<8;k++)cyl(blade,frame,s*(.14+k*.26),.125,-.228,.034,.04,'z',6)
    ram(p,p,[s*1.83,.64,-.71],blade,[s*1.35,1.21,.12],.13)
    ram(p,p,[s*.85,2.29,-2.14],blade,[s*.85,.33,.15],.142)
    line(p,[[s*.94,2.26,-1.87],[s*1.12,2.44,-2.14],[s*1.06,2.33,-2.44],[s*.85,1.94,-2.43]])
    for(let k=0;k<6;k++)cyl(p,steel,s*(.91+k*.122),1.67,-1.99,.031,.053,'y',6)
    decal(p,'DZ 210',s*1.01,2.37,-1.26,.78,s*Math.PI/2)
    cyl(supports,frame,1.815*s,.64,-.71,.19,.28,'x')
  }
  batch(supports)
  const ripper=group(p,0,.67,3.15)
  box(ripper,yellow,0,.73,0,3.11,.36,.33,.05)
  for(const u of [-1.35,0,1.35]){
    box(ripper,frame,u,.53,.01,.19,1.07,.26,.04).rotation.x=.26
    box(ripper,steel,u,.073,-.23,.205,.15,.44).rotation.x=-.26
  }
  for(const s of [-1,1]){
    box(ripper,frame,s*.79,.69,-.39,.24,.14,.95)
    ram(p,p,[s*.81,1.95,2.16],ripper,[s*.81,.82,.02])
  }
  batch(ripper)
  p.userData.ripper=ripper
  p.userData.supports=supports
  decal(p,'DZ 210',0,2.19,2.28,.63)
  batch(blade)
  p.userData.blade=blade
}
// Taper the load at the open lip and round off its crest. The pivot stays
// on the floor, so changing fill height cannot pull the load through it.
function bucketFill(bucket,loader){
  const w=loader?2.91:1.23,d=loader?1.19:.88,h=loader?1.11:.93
  const geo=new T.PlaneGeometry(w,d,36,19)
  geo.rotateX(-Math.PI/2)
  const pos=geo.attributes.position,colors=[]
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i)*2/w,v=pos.getZ(i)*2/d*(loader?-1:1)
    const noise=2*((Math.sin(i*17.73+3.16)*45753.14)%1+1)%2-1
    const edge=Math.min(1,(1-Math.abs(u))*12,(1-Math.abs(v))*12)
    const crest=.99-.32*u*u-.22*v*v-.22*v+.016*noise
    pos.setY(i,h*crest*Math.max(0,edge))
    const shade=1+.085*noise
    colors.push(shade,shade,shade)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  const material=new T.MeshStandardMaterial({roughness:1,flatShading:true,vertexColors:true,side:T.DoubleSide})
  const dirt=part(bucket,geo,material,0,loader?.168:-.429,loader?-.11:-.38)
  dirt.visible=false
  return dirt
}
function excavator(p){
  tracks(p)
  const top=group(p,0,1.31,0)
  cyl(top,black,0,.07,0,1.25,.25)
  box(top,yellow,0,.57,.1,3.19,.86,3.87,.23)
  cabin(group(top,-.68,0,0),.82,-.73,1.56,1.97)
  engine(group(top,.02,0,0),1.05,1.02,2.91,1.76)
  hazard(top,2.05,.59,2.43)
  const boom=group(top,.71,1,-1.15),stick=group(boom,0,0,-3.3),bucket=group(stick,0,0,-3.5)
  for(const [g,len] of [[boom,3.3],[stick,3.5]]){
    box(g,yellow,0,0,-len/2,.54,.56,len,.09)
    cyl(g,frame,0,0,0,.32,.67,'x')
    cyl(g,steel,0,0,0,.17,.72,'x')
    beam(g,steel,[0,.33,-.18],[0,.44,-len+.2],.09)
    beam(g,yellow,[0,.33,-.18],[0,.41,-len*.62],.15)
    for(const s of [-1,1])beam(g,frame,[s*.17,.32,-.1],[s*.17,.35,-len+.13],.03)
    for(const s of [-1,1])line(g,[[s*.19,.28,.14],[s*.19,.49,-.12],[s*.19,.44,-.68],[s*.19,.44,-len+.3],[s*.19,.23,-len-.12]],.029)
    batch(g)
  }
  for(const s of [-1,1]){
    ram(p,top,[.71+.34*s,.59,-1.49],boom,[.34*s,.09,-2.36],.114)
    decal(boom,'EX 230',.28*s,0,-1.58,1.03,s*Math.PI/2)
  }
  ram(p,boom,[0,.31,-1.34],stick,[0,.34,-.97])
  ram(p,stick,[0,.34,-1.18],bucket,[0,.42,-.8])
  decal(top,'EX 230',0,1.06,2.05,.86)
  box(bucket,frame,0,-.52,-.45,1.51,.19,1.15)
  box(bucket,frame,0,-.02,-.92,1.51,1.11,.22)
  for(const s of [-1,1])box(bucket,frame,s*.693,-.05,-.42,.14,1,1.1)
  for(let i=-3;i<=3;i++)box(bucket,steel,i*.207,-.52,.23,.123,.14,.41)
  batch(bucket);batch(top)
  const dirt=bucketFill(bucket,false)
  Object.assign(p.userData,{top,boom,stick,bucket,dirt})
}
function truck(p){
  for(const s of [-1,1])for(const z of [-1.98,.96,2.3])wheel(p,s*1.24,z)
  box(p,frame,0,1.04,0,2.44,.63,5.64)
  box(p,yellow,0,1.65,-1.94,2.95,.93,2.04,.16)
  cabin(p,1.93,-1.91,2.88,1.84)
  const bed=group(p,0,1.54,2.96)
  box(bed,yellow,0,0,-1.9,3.22,.21,3.9)
  for(const s of [-1,1]){
    box(bed,yellow,s*1.59,.62,-1.9,.15,1.31,3.86)
    for(let i=0;i<6;i++)box(bed,yellow,s*1.68,.64,-.18-.68*i,.11,1.31,.11)
  }
  box(bed,yellow,0,.81,-3.84,3.31,1.88,.17)
  const tailgate=group(bed,0,1.25,.05)
  box(tailgate,yellow,0,-.59,0,3.22,1.17,.18)
  hazard(tailgate,.11,-.66,2.93)
  batch(tailgate);p.userData.tailgate=tailgate
  const gravel=new T.TextureLoader().load('/ground.jpg')
  gravel.wrapT=gravel.wrapS=T.RepeatWrapping
  gravel.repeat.set(2,2)
  const mix=new T.MeshStandardMaterial({map:gravel,color:0xbac6d5,roughness:.98,bumpMap:gravel,bumpScale:1.25})
  box(bed,mix,0,.61,-1.84,3.11,1.18,3.6,.26)
  const lumps=new T.InstancedMesh(new T.DodecahedronGeometry(.14),mat(0x736f6d),340)
  lumps.userData.dynamic=true
  for(let i=0;i<340;i++){
    const x=1.37*Math.sin(i*28.43),z=-1.82+1.62*Math.cos(i*13.39)
    const size=.47+.61*Math.abs(Math.sin(i*4.6))
    const y=1.2-.04*(x*x+(z+1.82)**2)+Math.sin(i)*.047
    lumps.setMatrixAt(i,new T.Matrix4().makeScale(size,size,size).setPosition(x,y,z))
  }
  bed.add(lumps)
  for(const s of [-1,1]){
    ram(p,p,[s*.84,1.16,-.51],bed,[s*.84,0,-2.51],.143)
    box(p,black,s*1.29,.94,2.97,.78,.26,.12)
    box(p,red,s*1.29,.97,3.04,.47,.12,.03)
    for(let j=0;j<3;j++)box(p,steel,s*1.47,.62+j*.24,-1.06,.39,.064,.44)
    for(let j=0;j<3;j++)box(tailgate,frame,s*(.43+.46*j),-.25,.135,.32,.048,.059)
  }
  decal(tailgate,'DT 270',0,-.96,.152,.74)
  batch(bed);Object.assign(p.userData,{bed,lumps,mix})
}
function roller(p){
  for(const s of [-1,1])wheel(p,s*1.18,1.41,.88)
  box(p,yellow,0,1.42,.64,3.1,.67,3.16,.09)
  engine(p,1.83,1.78,2.55,1.41)
  cabin(p,1.69,.2,1.89,1.64)
  const drum=group(p,0,1,-1.79)
  cyl(drum,steel,0,0,0,1,3.63,'x',36)
  cyl(drum,frame,0,0,0,.84,3.7,'x')
  cyl(drum,yellow,0,0,0,.49,3.75,'x')
  for(const s of [-1,1]){
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6
      cyl(drum,steel,1.88*s,.38*Math.cos(a),.38*Math.sin(a),.041,.08,'x',6)
    }
    line(p,[[1.81*s,1.02,-1.79],[1.84*s,1.47,-1.43],[1.77*s,1.51,-.39],[1.41*s,1.45,.03]],.04)
  }
  for(const z of [-2.84,-.74])box(p,steel,0,.88,z,3.65,.18,.061)
  decal(p,'RC 120',0,1.95,2.553,.89)
  batch(drum)
  p.userData.treads.push(t=>drum.rotation.x=-t)
  for(const s of [-1,1])box(p,yellow,s*1.9,1,-1.5,.18,.41,3.12)
  box(p,yellow,0,1,-3,3.86,.42,.15)
  hazard(p,2.58,1.52,2.39)
}
export function machine(index,classic=false){
  const g=group()
  Object.assign(g.userData,{index,treads:[],wheels:[],hydraulics:[],mirrors:[],levers:[],tandems:[]})
  ;[classic?originalDozer:bulldozer,excavator,truck,roller,grader,paver,loader][index](g)
  batch(g)
  return g
}

function steps(p,x,z){
  for(let i=0;i<4;i++)box(p,steel,x,.56+.287*i,z,.42,.071,.63)
  for(const s of [-1,1]){
    cyl(p,frame,x,.96,z+s*.32,.042,.98)
    line(p,[[x,1.39,z+s*.32],[x,2.1,z+s*.32],[x*.86,2.3,z+s*.32],[x*.74,2.25,z+s*.32]],.036)
  }
}
function grader(p){
  buildGrader(p,{group,part,box,cyl,beam,batch,cabin,beacon})
}
function paver(p){
  tracks(p)
  const green=0x187f74
  p.userData.eye=group(p,-.83,3.43,.56)
  box(p,frame,0,1.36,0,3.24,.32,4.53,.07)
  box(p,green,0,1.88,.18,2.96,1.03,2.28,.13)
  box(p,black,0,2.48,.24,2.88,.13,2.01)
  // Open operator station, folding sun roof and controls.
  box(p,green,0,3.84,.77,3.57,.14,2.36,.065)
  box(p,ivory,0,3.93,.77,3.35,.055,2.19)
  cyl(p,black,0,3.1,-.46,.112,1.59)
  cyl(p,orange,1.42,4.09,1.68,.12,.26)
  beacon(p,1.42,4.09,1.68)
  for(const s of [-1,1]){
    for(const z of [-.21,1.64])cyl(p,frame,s*1.42,2.77,z,.062,2.1)
    box(p,tire,s*.83,2.74,.79,.53,.14,.56,.05)
    box(p,black,s*.83,2.99,1.04,.59,.65,.14,.046)
    box(p,frame,s*.83,2.71,-.19,.84,.21,.42,.056).rotation.x=.39
    for(let j=0;j<5;j++)cyl(p,j%2?0xa6331c:yellow,s*(.54+.14*j),2.85,-.16,.037,.063)
    box(p,frame,s*1.39,3.68,1.87,.31,.22,.18)
    box(p,light,s*1.39,3.68,1.97,.25,.14,.04)
    box(p,black,s*1.49,1.99,.08,.063,.76,1.63)
    for(let j=0;j<7;j++)box(p,frame,s*1.53,1.66+j*.109,.08,.061,.037,1.58)
    const wing=box(p,green,s*1.71,1.31,-2.16,.15,1.46,2.53,.034)
    wing.rotation.z=-s*.39
    box(p,yellow,s*1.98,2,-2.16,.155,.16,2.59)
    for(let j=0;j<5;j++)box(p,frame,s*(1.71+.035),1.27,-1.12-.52*j,.19,1.31,.089).rotation.z=-s*.39
    box(p,green,s*1.22,1.29,1.89,.52,.7,1.22,.06)
    cyl(p,steel,s*.91,.61,-3.55,.29,1.26,'x')
    beam(p,frame,[s*1.48,1.19,.81],[s*1.65,.38,2.89],.115)
    line(p,[[s*1.45,1.55,1.24],[s*1.72,1.77,1.64],[s*1.74,.55,2.49],[s*1.54,.51,2.86]],.041)
  }
  box(p,green,0,.69,-2.18,3.19,.22,2.42)
  box(p,black,0,1.07,-2.24,3.15,.77,1.96,.23)
  box(p,green,0,1.14,-3.41,3.59,.66,.17)
  hazard(p,1.46,1.85,2.45)
  decal(p,'AP 190',0,2.18,1.35,1.07)
  const screed=group(p,0,.16,2.87)
  box(screed,frame,0,.14,0,4,.27,.93,.04)
  box(screed,steel,0,0,0,4.04,.051,.99)
  box(screed,yellow,0,.29,.45,3.91,.123,.11)
  for(const s of [-1,1]){
    box(screed,green,s*1.99,.34,0,.13,.69,1.25)
    cyl(screed,steel,s*1.62,.79,.11,.056,1.15)
    box(screed,frame,s*1.62,1.31,.11,.54,.34,.15,.041)
    box(screed,0x7dbcca,s*1.62,1.31,.196,.39,.2,.03)
    ram(p,p,[s*1.19,1.61,1.99],screed,[s*1.22,.24,-.26],.095)
  }
  batch(screed);p.userData.screed=screed
}
function loader(p){
  for(const s of [-1,1]){
    for(const z of [-1.65,1.65]){
      wheel(p,s*1.29,z,.96)
      box(p,yellow,s*1.28,2.03,z,.93,.14,1.92,.045)
    }
    steps(p,s*1.26,0)
    line(p,[[s*1.47,2.08,.82],[s*1.47,2.82,.91],[s*1.47,2.82,2.43],[s*1.47,2.06,2.58]],.039)
    box(p,red,s*1.09,1.78,2.88,.21,.13,.09)
  }
  box(p,frame,0,1.23,.09,2.07,.79,5.25,.12)
  box(p,yellow,0,1.79,.14,2.43,.43,5.53,.09)
  engine(p,1.91,2.33,2.34,1.91)
  cabin(p,1.94,.11,1.91,1.86)
  hazard(p,2.93,1.59,2.19)
  box(p,black,0,2.37,2.89,1.79,.67,.06)
  for(let j=0;j<8;j++)box(p,frame,0,2.1+j*.077,2.94,1.7,.04,.041)
  decal(p,'FL 160',0,2.32,2.979,.84)
  const bucket=group(p,0,.47,-3.63)
  box(bucket,frame,0,.62,.56,3.13,1.28,.19,.05).rotation.x=.19
  box(bucket,frame,0,.084,0,3.1,.17,1.53,.045)
  box(bucket,steel,0,.089,-.81,3.23,.161,.28)
  box(bucket,yellow,0,1.24,.67,3.28,.17,.19,.034)
  for(const s of [-1,1]){
    box(bucket,frame,s*1.53,.58,.21,.118,1.09,.94,.045)
    box(bucket,frame,s*1.53,.36,-.32,.118,.63,.77).rotation.x=-.48
    for(let j=0;j<6;j++)box(bucket,steel,s*(.13+j*.26),.072,-.96,.124,.14,.42)
    ram(p,p,[s*.64,2.14,-.91],bucket,[s*.64,.42,.67],.185)
    ram(p,p,[s*.41,2.24,-1.19],bucket,[s*.41,1.13,.77],.108)
    cyl(bucket,steel,s*.63,.43,.72,.19,.53,'x')
  }
  batch(bucket)
  const dirt=bucketFill(bucket,true)
  Object.assign(p.userData,{bucket,dirt})
}

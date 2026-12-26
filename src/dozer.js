import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {station,glazing} from './dozer-cab.js'
import {surfaces,weathering} from './dozer-surfaces.js'
import {ram} from './detail.js'
import {dozerRam} from './dozer-hydraulics.js'
import {armLength,beltTravel,bladePose,centres,drivePhase,frameAngle,gauge,grouserZ,jointHeight,knifeZ,
  lipOffset,pitch,pivotY,pivotZ,radius,reach,shoeCount,teeth,trackPose} from './dozer-geometry.js'

const pi=Math.PI,tau=2*pi,sides=[-1,1]
const V=(...xyz)=>new T.Vector3(...xyz)
const metal=(color,roughness=.55,metalness=.28,extra={})=>new T.MeshStandardMaterial({color,roughness,metalness,...extra})

function texture(w,h,draw){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  const ctx=canvas.getContext('2d')
  let seed=127
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  draw(ctx,random)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  map.wrapS=map.wrapT=T.RepeatWrapping
  return map
}
function finishes(){
  const mesh=texture(256,256,g=>{
    g.fillStyle='#484a47';g.fillRect(0,0,256,256)
    for(let i=0;i<32;i++)for(let j=-1;j<16;j++){
      const x=j*16+(i%2)*8,y=i*8
      g.fillStyle='#777771';g.fillRect(x,y+1,13,6)
      g.fillStyle='#111417';g.fillRect(x,y,13,6)
    }
  })
  return {
    ...surfaces(texture),
    steel:metal(0x9b9b93,.34,.68,{envMapIntensity:.55}),
    chrome:metal(0xdde1e0,.18,.86,{envMapIntensity:.85}),
    iron:metal(0x45474a,.5,.56,{envMapIntensity:.4}),dark:metal(0x24292c,.54,.42,{envMapIntensity:.32}),
    seal:metal(0x11151a,.78,.09),hose:metal(0x212327,.63,.1),
    dirt:metal(0x6a5340,.92,.06),
    grille:metal(0xe4e4e0,.55,.3,{map:mesh}),
    glass:glazing(texture,false),windshield:glazing(texture,true),
    lamp:new T.MeshBasicMaterial({color:0xfff6dd}),
    stop:metal(0xc8180b,.21,.17,{emissive:0x9e1005}),
    signal:metal(0xff6403,.22,.15,{emissive:0xc54803}),
    red:metal(0xbf2f1e,.44,.28),ivory:metal(0xe8e3cc,.45,.25)
  }
}

export function buildDozer(root,kit){
  const {group,part,box,cyl,beam,batch,beacon}=kit
  const m=finishes(),data=root.userData
  const bolt=(p,x,y,z,r=.025,axis='x',material=m.steel)=>cyl(p,material,x,y,z,r,r*.75,axis,6)
  function pipe(p,material,points,r=.027){
    const path=new T.CatmullRomCurve3(points.map(v=>V(...v)))
    return part(p,new T.TubeGeometry(path,Math.max(10,points.length*3),r,8,false),material,0,0,0)
  }
  // Extruded longitudinal profiles use coordinates [z,y]. The end caps get
  // planar UVs, so scuffing follows the panel instead of stretching at bevels.
  function profile(p,material,x,width,outline,b=.012){
    const shape=new T.Shape(outline.map(([z,y])=>new T.Vector2(-z,y)))
    const geo=new T.ExtrudeGeometry(shape,{depth:width-2*b,bevelEnabled:b>0,bevelThickness:b,bevelSize:b,bevelSegments:2})
    geo.translate(0,0,-width/2+b);geo.rotateY(pi/2)
    geo.computeBoundingBox()
    const {min,max}=geo.boundingBox,{position,uv,normal}=geo.attributes
    for(let j=0;j<position.count;j++){
      const u=(position.getZ(j)-min.z)/(max.z-min.z),v=(position.getY(j)-min.y)/(max.y-min.y)
      const w=(position.getX(j)-min.x)/(max.x-min.x)
      if(Math.abs(normal.getX(j))>.65)uv.setXY(j,u,v)
      else uv.setXY(j,w,Math.abs(normal.getY(j))>.65?u:v)
    }
    return part(p,geo,material,x,0,0)
  }
  function sticker(p,x,y,z,w,h,angle,paint){
    const map=texture(768,Math.round(768*h/w),paint)
    const label=part(p,new T.PlaneGeometry(w,h),metal(0xffffff,.48,.12,{map,transparent:true,alphaTest:.1}),x,y,z)
    label.rotation.y=angle
    return label
  }
  function badge(p,x,y,z,w,angle,text,light=false){
    sticker(p,x,y,z,w,w*.24,angle,(g)=>{
      g.fillStyle=light?'#f0ab1d':'#1a1e22';g.fillRect(0,0,768,185)
      g.transform(1,0,-.18,1,39,0)
      g.fillStyle=light?'#15191c':'#f9b222'
      for(let i=0;i<3;i++)g.fillRect(26+i*32,30,19,122)
      g.fillStyle=light?'#15191c':'#f5f2e7';g.font='900 148px Arial'
      g.fillText(text,140,146,576)
    })
  }
  function warning(p,x,y,z,w,angle){
    sticker(p,x,y,z,w,w*.44,angle,g=>{
      g.fillStyle='#f0eadc';g.fillRect(0,0,768,338)
      g.fillStyle='#eaad22';g.fillRect(0,0,768,104)
      g.fillStyle='#181716';g.font='900 87px Arial';g.fillText('⚠  ВНИМАНИЕ',18,86,720)
      for(let i=0;i<5;i++)g.fillRect(20,133+i*38,710-(i%3)*93,19)
    })
  }
  function lamp(p,x,y,z,s=1){
    box(p,m.seal,x,y,z,.34,.21,.18,.04)
    box(p,m.steel,x,y,z+s*.086,.3,.164,.04,.018)
    box(p,m.dark,x,y,z+s*.108,.27,.136,.022,.01)
    box(p,m.chrome,x,y,z+s*.122,.24,.11,.012,.006)
    for(let i=-1;i<=1;i++)for(const j of sides)cyl(p,m.lamp,x+i*.076,y+.03*j,z+.132*s,.028,.016,'z',12)
    for(const q of sides)box(p,m.iron,x+q*.16,y,z,.02,.18,.16)
  }

  // A shoe includes its pin, link ears, grouser, polished contact edge and
  // fasteners. Bake one multi-colour mesh and instance it around each belt.
  function shoes(){
    const pad=group()
    box(pad,m.iron,0,0,0,.912,.052,pitch*.905,.008)
    box(pad,m.steel,0,.057,grouserZ,.9,.09,.062,.007)
    box(pad,m.chrome,0,.107,grouserZ,.894,.014,.041)
    box(pad,m.iron,0,-.034,0,.62,.028,pitch*.78)
    for(const s of sides){
      box(pad,m.steel,s*.406,.046,grouserZ,.084,.058,.103,.009)
      box(pad,m.iron,s*.302,-.081,0,.063,.071,.104).rotation.x=.15
      box(pad,m.dark,s*.292,-.058,0,.086,.07,pitch*.99)
      box(pad,m.iron,s*.292,-.022,0,.098,.026,pitch*.74)
      cyl(pad,m.steel,s*.358,-.04,-pitch*.455,.038,.176,'x',12)
      cyl(pad,m.chrome,s*.358,-.04,-pitch*.455,.02,.188,'x',10)
      bolt(pad,s*.448,-.04,-pitch*.455,.027)
      for(const i of [1,2])bolt(pad,s*(.048+.11*i),.034,-.046,.021,'y')
    }
    const chunks=pad.children.map(obj=>{
      obj.updateMatrix()
      const g=obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry
      g.applyMatrix4(obj.matrix)
      const colors=[]
      const v=g.attributes.position
      for(let i=0;i<v.count;i++){
        const y=v.getY(i)
        const value=y>.1?2.65:y<-.03?.43:y>.04?1.25:.84
        colors.push(value,value*.97,value*.9)
      }
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
      return g
    })
    m.sole.vertexColors=true
    return mergeGeometries(chunks)
  }
  const pad=shoes()
  function runningGear(s){
    const axle=gauge*s
    const wheels=[]
    const belt=new T.InstancedMesh(pad,m.sole,shoeCount)
    const guide=new T.Object3D(),pose={}
    const crumbs=new T.InstancedMesh(new T.DodecahedronGeometry(1),m.dirt,shoeCount*3)
    const clay=new T.Object3D()
    crumbs.position.x=axle
    crumbs.userData.dynamic=true
    crumbs.frustumCulled=false
    root.add(crumbs)
    const coating=new Float32Array(shoeCount)
    let lastTick=0
    belt.position.x=axle
    belt.castShadow=belt.receiveShadow=true
    belt.userData.dynamic=true
    root.add(belt)
    for(let i=0;i<shoeCount;i++){
      const c=.78+.44*(.5+.5*Math.sin(i*31.7))
      belt.setColorAt(i,new T.Color(c,c*.965,c*.91))
    }
    function wheel(z,y,r,kind){
      const hub=group(root,axle,y,z)
      wheels.push([hub,r,kind])
      const large=r>.3,drive=kind===1,idler=kind===0||kind===2
      cyl(hub,m.seal,0,0,0,r*.9,.4,'x',32)
      for(const q of sides){
        cyl(hub,m.iron,q*.228,0,0,r*(drive?1.01:1.08),.062,'x',32)
        cyl(hub,m.dark,q*.262,0,0,r*.97,.028,'x',28)
      }
      cyl(hub,m.dark,s*.286,0,0,r*.94,.07,'x',32)
      cyl(hub,large?(drive?m.iron:m.amber):m.iron,s*.328,0,0,r*.78,.074,'x',28)
      cyl(hub,m.dark,s*.36,0,0,r*.62,.028,'x',24)
      cyl(hub,large?m.gold:m.steel,s*.382,0,0,r*.46,.07,'x',24)
      cyl(hub,m.iron,s*.424,0,0,r*.24,.048,'x')
      bolt(hub,s*.456,0,0,r*.13)
      if(large){
        for(let i=0;i<(drive?16:12);i++){
          const a=i/(drive?16:12)*tau
          bolt(hub,s*.422,r*.39*Math.cos(a),r*.39*Math.sin(a),.017)
        }
      }
      // A recessed bearing, retaining ring and reliefs around the final drive.
      cyl(hub,m.steel,s*.401,0,0,r*.53,.018,'x',32)
      cyl(hub,m.iron,s*.41,0,0,r*.39,.024,'x',24)
      if(!large)for(let i=0;i<5;i++){
        const a=tau*i/5
        bolt(hub,s*.432,r*.38*Math.cos(a),r*.38*Math.sin(a),.012)
      }
      if(drive)for(let k=0;k<teeth;k++){
        const a=tau*k/teeth
        cyl(hub,m.dark,s*.369,.264*Math.cos(a),.264*Math.sin(a),.041,.023,'x',10)
        bolt(hub,s*.387,.262*Math.cos(a),.262*Math.sin(a),.019)
        const tooth=box(hub,m.steel,s*.2,.418*Math.cos(a),.418*Math.sin(a),.12,.118,.078)
        tooth.rotation.x=a
        box(hub,m.chrome,s*.2,.468*Math.cos(a),.468*Math.sin(a),.08,.028,.05).rotation.x=a
      }
      if(idler){
        box(hub,m.iron,s*.08,0,0,.18,r*1.55,.12)
        cyl(hub,m.steel,s*.18,0,0,.07,.22,'x',12)
      }
      batch(hub)
    }
    centres.forEach(([z,y],n)=>wheel(z,y,.373,n))
    for(let i=0;i<7;i++)wheel(-1.154+i*.386,.293,.165,3)
    const spin=(travel,state,soil)=>{
      const offset=-beltTravel(travel,state.twist,s)
      const ticks=soil?.ticks??0
      if(ticks<lastTick||!ticks)coating.fill(0)
      const dt=Math.max(0,ticks-lastTick)/60
      lastTick=ticks
      let n=0
      for(let i=0;i<shoeCount;i++){
        trackPose(offset+i*pitch,pose)
        guide.position.set(0,pose.y,pose.z)
        guide.rotation.x=pose.angle
        guide.updateMatrix()
        belt.setMatrixAt(i,guide.matrix)
        if(!soil)continue
        if(pose.y<.15&&dt){
          const c=Math.cos(state.a),sn=Math.sin(state.a)
          const wet=soil.moistureAt(state.x+axle*c+pose.z*sn,state.z-axle*sn+pose.z*c)
          const pickup=(soil.kind==='clay'?1:soil.kind==='sand'?.38:.72)*(.25+.75*wet)
          coating[i]=Math.min(1,coating[i]+dt*(Math.abs(state.speed)+state.slip+Math.abs(state.turn))*pickup*3)
        }else coating[i]*=Math.exp(-dt*(.18+Math.abs(state.speed)*.21))
        for(let j=0;j<3;j++){
          const seed=i*73+j*41+s*11,size=coating[i]*(.62+.36*Math.sin(seed))
          if(size<.06)continue
          clay.position.set(.276*(j-1)+.094*Math.cos(seed),.028,-.052)
          clay.rotation.set(0,.15*Math.cos(seed),.12*Math.sin(seed))
          clay.scale.set(.16*size,.069*size,.064*size)
          clay.updateMatrix()
          crumbs.setMatrixAt(n++,clay.matrix.premultiply(guide.matrix))
        }
      }
      crumbs.count=n
      crumbs.instanceMatrix.needsUpdate=true
      belt.instanceMatrix.needsUpdate=true
      for(const [hub,r,kind] of wheels){
        hub.rotation.x=offset/(r>.3?radius:r)+(kind===1?Math.PI/teeth-drivePhase:0)
      }
    }
    spin(0,{twist:0});data.treads.push(spin)
    profile(root,m.dark,axle,.51,[[-1.73,.41],[-1.67,.75],[1.62,.75],[1.74,.45]])
    profile(root,m.amber,axle,.69,[[-1.31,.474],[-1.21,.693],[1.13,.77],[1.37,.613],[1.26,.46]])
    profile(root,m.gold,axle+s*.36,.046,[[-1.21,.495],[-1.14,.656],[1.11,.708],[1.25,.601],[1.18,.49]])
    for(let i=-4;i<=4;i++)bolt(root,s*1.602,.564,i*.256,.025)
    cyl(root,m.dark,s*.7,1.405,1,.334,.68,'x',22)
    cyl(root,m.iron,s*.78,1.405,1,.29,.12,'x',24)
    for(let i=0;i<10;i++){
      const a=i/10*tau
      bolt(root,s*.86,1.405+.2*Math.cos(a),1+.2*Math.sin(a),.02)
    }
    for(let j=0;j<2;j++){
      cyl(root,m.iron,axle,1.074+j*.216,-.94+j*.69,.118,.54,'x',18)
      cyl(root,m.dark,axle+s*.22,1.074+j*.216,-.94+j*.69,.086,.08,'x',16)
      beam(root,m.dark,[axle,.54,-.94+j*.69],[axle,1.074+j*.216,-.94+j*.69],.094)
    }
    box(root,m.dark,axle+s*.08,.62,-1.52,.42,.28,.46,.03)
    box(root,m.iron,axle+s*.28,.62,-1.52,.08,.22,.38)
    for(const z of [-1.28,-.52,.24,1.02]){
      profile(root,m.iron,axle+s*.463,.086,[[z-.125,.16],[z-.098,.427],[z+.098,.427],[z+.125,.16],[z+.092,.114],[z-.092,.114]],.009)
      box(root,m.steel,axle+s*.511,.144,z,.022,.042,.199,.007)
      for(const q of sides)bolt(root,axle+s*.514,.244,z+.063*q,.019)
    }
    // Grease tensioner and return spring between the idler and the bogie.
    cyl(root,m.iron,axle+s*.25,.797,-1.02,.105,.95,'z')
    cyl(root,m.chrome,axle+s*.25,.797,-1.42,.066,.38,'z')
    for(let i=0;i<11;i++)cyl(root,m.steel,axle+s*.25,.797,-.709-i*.046,.128,.029,'z',16)
    for(let i=0;i<3;i++){
      const z=-.94+i*.73,x=s*1.705
      profile(root,m.iron,x,.083,[[z-.363,.54],[z-.303,.89],[z+.22,.89],[z+.354,.73],[z+.342,.54]],.013)
      box(root,m.amber,s*1.751,.717,z,.022,.241,.598,.01)
      box(root,m.dark,s*1.769,.713,z,.024,.094,.341,.009)
      for(const q of sides)for(const y of [.643,.792])bolt(root,s*1.778,y,z+.237*q,.026)
    }
  }
  for(const s of sides)runningGear(s)
  // Central hull and forward power pack. Positive Z points to the rear.
  profile(root,m.dark,0,1.71,[[-2.23,1.46],[-1.95,.654],[-1.62,.45],[1.81,.45],[2.25,.78],[2.25,1.8],[-1.93,1.8]],.055)
  box(root,m.dark,0,.52,.08,1.52,.08,3.55,.02)
  box(root,m.iron,0,.47,.08,1.38,.03,3.4)
  profile(root,m.amber,0,1.97,[[-2.29,1.45],[-2.21,1.16],[-1.87,1.08],[.45,1.52],[.45,1.95],[-2.28,1.83]],.029)
  profile(root,m.gold,0,1.93,[[-2.31,1.65],[-2.29,2.246],[-2.12,2.426],[-.33,2.572],[-.15,2.395],[-.17,1.71]],.043)
  profile(root,m.gold,0,1.68,[[-2.196,2.356],[-2.1,2.481],[-.36,2.63],[-.278,2.512]],.018)
  profile(root,m.dark,0,1.22,[[-2.12,2.4],[-2.04,2.5],[-.42,2.61],[-.36,2.5]],.01)
  for(const s of sides){
    box(root,m.iron,s*.78,2.5,-.42,.08,.04,.18,.01)
    box(root,m.steel,s*.86,2.48,-1.92,.12,.05,.08,.012)
    box(root,m.dark,s*.9,2.18,-1.05,.04,.42,.08)
  }
  box(root,m.grille,0,1.94,-2.337,1.56,.683,.064,.03)
  for(let i=-5;i<=5;i++)box(root,m.dark,i*.127,1.93,-2.382,.033,.661,.056)
  box(root,m.iron,0,1.95,-2.418,1.62,.057,.063)
  box(root,m.dark,0,2.157,-2.412,.722,.191,.056,.014)
  badge(root,0,2.157,-2.442,.669,pi,'GRUNT')
  for(const s of sides){
    profile(root,m.gold,s*1.229,.877,[[-2.22,1.236],[-1.96,1.31],[-.06,1.91],[.27,2.027],[1.59,2.027],[2.095,1.512],[2.286,1.497],[2.286,1.637],[1.63,2.155],[.198,2.155],[-2.226,1.404]],.022)
    profile(root,m.dark,s*1.671,.04,[[-2.22,1.257],[-.051,1.937],[.269,2.051],[1.598,2.051],[2.11,1.537],[2.268,1.537],[2.268,1.589],[2.08,1.596],[1.618,2.118],[.244,2.118],[-2.22,1.322]],.005)
    profile(root,m.gold,s*1.705,.055,[[-2.18,1.29],[-.08,1.96],[.24,2.08],[1.56,2.08],[2.08,1.56],[2.22,1.56],[2.22,1.62],[2.05,1.64],[1.58,2.14],[.22,2.14],[-2.18,1.36]],.008)

    for(let i=0;i<6;i++)bolt(root,s*1.699,1.32+.112*i,-2.11+.36*i,.019)
    for(let i=0;i<4;i++){
      box(root,m.iron,s*1.78,.72+i*.28,.42,.26,.042,.4,.012)
      box(root,m.steel,s*1.78,.745+i*.28,.42,.22,.012,.08)
    }
    beam(root,m.dark,[s*1.78,.78,.18],[s*1.78,2.18,.18],.028)
    beam(root,m.dark,[s*1.78,2.18,.18],[s*1.42,2.28,.18],.026)
    beam(root,m.dark,[s*1.78,.78,.66],[s*1.78,2.18,.66],.028)
    beam(root,m.dark,[s*1.78,2.18,.66],[s*1.42,2.28,.66],.026)
    box(root,m.dark,s*.974,1.938,-1.69,.062,.76,.98,.025)
    box(root,m.grille,s*1.01,1.938,-1.69,.023,.684,.912)
    for(let i=0;i<9;i++)box(root,m.iron,s*1.032,1.651+.071*i,-1.69,.062,.028,.878).rotation.z=s*.36
    profile(root,m.dark,s*.985,.039,[[-1.114,1.781],[-1.112,2.37],[-.341,2.44],[-.319,1.997]],.012)
    profile(root,m.gold,s*1.013,.018,[[-1.076,1.831],[-1.075,2.33],[-.367,2.393],[-.35,2.036]],.006)
    badge(root,s*1.035,2.192,-.736,.677,s*pi/2,'DZ 210')
    for(const z of [-1.052,-.415])bolt(root,s*1.035,2.326,z,.018)
    box(root,m.iron,s*1.198,1.855,-.815,.49,.107,.296,.02)
    for(const k of [-1,0,1])box(root,m.steel,s*1.206,1.918,-.814+k*.082,.455,.027,.039)
    pipe(root,m.dark,[[s*1.48,1.591,-1.66],[s*1.48,2.077,-1.66],[s*1.48,2.364,-1.56],[s*1.48,2.744,-.46],[s*1.48,2.718,-.34],[s*1.48,1.963,-.34]],.029)
    box(root,m.dark,s*1.26,2.167,.889,.631,.059,1.34,.023)
    for(let i=-6;i<=6;i++)box(root,m.iron,s*1.253,2.203,.888+i*.091,.536,.024,.038)
    box(root,m.amber,s*1.614,2.117,.23,.08,.28,.189,.013)
    bolt(root,s*1.665,2.137,.23,.032)
    pipe(root,m.dark,[[s*1.498,2.139,1.54],[s*1.498,2.838,1.54],[s*1.498,2.931,1.455],[s*1.498,2.931,1.19],[s*1.498,2.854,1.1],[s*1.498,2.15,1.1]],.033)
    for(const z of [1.1,1.54])cyl(root,m.steel,s*1.498,2.241,z,.056,.073)
    lamp(root,s*.684,2.312,-2.362,-1)
    warning(root,s*1.681,2.093,.934,.255,s*pi/2)
  }

  // Insulated stack, scalloped heat shield, rain bend and two-stage precleaner.
  const stack=group(root,.603,2.489,-.898)
  cyl(stack,m.dark,0,.129,0,.201,.234)
  cyl(stack,m.seal,0,.493,0,.112,.786)
  cyl(stack,m.grille,0,.531,0,.155,.61,'y',28)
  for(const y of [.221,.327,.75,.848])cyl(stack,m.steel,0,y,0,.165,.035,'y',28)
  for(let i=0;i<8;i++)cyl(stack,m.iron,.154*Math.sin(i*pi/4),.53,.154*Math.cos(i*pi/4),.011,.62,'y',6)
  pipe(stack,m.dark,[[0,.82,0],[0,1.055,0],[.016,1.123,.042],[.045,1.156,.165]],.092)
  cyl(stack,m.seal,.046,1.157,.17,.08,.018,'z')
  cyl(stack,m.iron,.046,1.157,.188,.092,.03,'z',16)
  batch(stack)
  for(const [h,r,w,t] of [[.06,.194,.16,m.dark],[.226,.143,.28,m.iron],[.398,.198,.145,m.seal],[.484,.224,.077,m.dark],[.536,.151,.044,m.steel]])cyl(root,t,-.579,2.53+h,-1.133,r,w,'y',22)
  cyl(root,m.dark,-.579,3.12,-1.133,.168,.05,'y',22)
  for(let i=0;i<8;i++)box(root,m.iron,-.579,2.78,-1.133,.02,.16,.28).rotation.y=i*pi/8
  for(let i=0;i<11;i++)box(root,m.iron,0,2.562+i*.006,-1.354+i*.071,.66,.032,.039).rotation.x=-.081

  const cab=group(root,0,1.875,.656)
  data.station=station(root,cab,kit,m,texture)
  const frame=[[-.832,.132],[-1.004,1.615],[-.937,1.718],[.825,1.718],[.994,1.445],[.82,.123]]
  const pane=[[-.747,.332],[-.885,1.537],[.083,1.537],[.083,.332]]
  const aft=[[.202,.371],[.202,1.536],[.736,1.536],[.856,1.409],[.719,.371]]
  box(cab,m.dark,0,.088,0,1.978,.297,1.878,.053)
  for(const s of sides){
    const sheet=part(cab,new T.PlaneGeometry(1.717,1.27),s<0?m.windshield:m.glass,0,.957,s*.909)
    sheet.rotation.x=s*.119
    sheet.castShadow=false;sheet.userData.dynamic=true
  }
  for(const s of sides){
    profile(cab,m.glass,s*.951,.023,pane,.004)
    profile(cab,m.glass,s*.951,.023,aft,.004)
    const upright=(a,b,w,thick,x=s*.926)=>{
      const [z,y]=a,[u,v]=b
      box(cab,m.dark,x,(y+v)*.5,(z+u)*.5,w,Math.hypot(u-z,v-y)+.054,thick,.022).rotation.x=Math.atan2(u-z,v-y)
    }
    for(let j=0;j<frame.length;j++)upright(frame[j],frame[(j+1)%frame.length],.157,.143)
    upright([.143,.21],[.143,1.615],.123,.107)
    upright([-.791,.317],[.787,.317],.147,.139)
    for(const shape of [pane,aft]){
      const points=shape.map(([z,y])=>V(s*.97,y,z))
      for(let j=0;j<points.length;j++)beam(cab,m.seal,points[j].toArray(),points[(j+1)%points.length].toArray(),.028)
    }
    for(const [a,b] of [[[-.994,1.58],[-.834,.192]],[[.974,1.418],[.811,.171]]])upright(a,b,.181,.172,s*.946)
    for(const y of [.546,1.285]){
      box(cab,m.iron,s*1.038,y,.143,.064,.134,.15,.018)
      cyl(cab,m.steel,s*1.079,y,.144,.024,.171)
    }
    box(cab,m.dark,s*.981,.781,-.732,.075,.25,.123,.02)
    box(cab,m.steel,s*1.029,.789,-.73,.038,.158,.046,.017)
    box(cab,m.dark,s*.99,.9,.38,.02,1.18,.03)
    box(cab,m.steel,s*1.02,.78,-.28,.04,.08,.12,.012)
    beam(cab,m.dark,[s*1.04,.21,-.51],[s*1.04,1.157,-.56],.03)
    for(const y of [.267,1.133])beam(cab,m.dark,[s*.985,y,-.643],[s*1.04,y,-.535],.03)
    pipe(cab,m.iron,[[s*.894,1.55,-.913],[s*1.193,1.544,-1.031],[s*1.413,1.54,-1.045],[s*1.427,1.42,-1.123],[s*1.427,1.129,-1.123]],.028)
    const mount=group(cab,s*1.421,1.25,-1.14)
    mount.rotation.y=-s*.56
    box(mount,m.seal,0,0,0,.272,.439,.102,.042)
    box(mount,m.iron,0,0,.052,.244,.403,.019,.009)
    const mirror=part(mount,new T.PlaneGeometry(.219,.379),m.chrome,0,0,.064)
    const uv=mirror.geometry.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setX(i,1-uv.getX(i))
    mirror.castShadow=mirror.receiveShadow=false
    mirror.userData.dynamic=true;data.mirrors.push(mirror)
    lamp(cab,.702*s,1.593,1.002)
    lamp(cab,.732*s,1.596,-1.037,-1)
    for(const z of [-.935,.84])bolt(cab,s*1.044,1.633,z,.035)
  }
  for(const s of sides){
    box(cab,m.dark,0,1.563,s*.937,1.837,.154,.144,.036)
    box(cab,m.dark,0,.331,s*.864,1.799,.224,.139,.029)
    beam(cab,m.seal,[.481,.377,s*.934],[-.467,.463,s*.914],.014)
    beam(cab,m.seal,[-.817,.467,s*.893],[-.192,.437,s*.891],.016)
    cyl(cab,m.iron,.477,.418,s*.959,.047,.061,'z')
  }
  box(cab,m.seal,0,1.704,0,2.201,.164,2.217,.069)
  box(cab,m.gold,0,1.792,-.012,2.215,.127,2.228,.061)
  box(cab,m.dark,0,1.859,.039,1.479,.064,1.413,.031)
  box(cab,m.iron,0,1.89,.042,1.321,.038,1.29,.015)
  for(const s of sides)for(let i=0;i<3;i++)box(cab,m.gold,.881*s,1.855,-.422+i*.418,.103,.057,.348,.024)
  for(const [y,r,h,t] of [[1.87,.151,.066,m.seal],[1.916,.132,.052,m.iron],[2.029,.109,.185,m.signal],[2.142,.111,.038,m.dark]])cyl(cab,t,-.844,y,.709,r,h)
  beacon(cab,-.844,2.035,.709)
  cyl(cab,m.dark,.825,1.921,.696,.05,.151)
  beam(cab,m.seal,[.825,1.941,.696],[.826,2.666,.75],.009)
  batch(cab)
  for(const item of cab.children)if(item.material===m.glass)item.castShadow=false
  // Rear service enclosure with an inset radiator and a two-ear tow clevis.
  profile(root,m.gold,0,2.31,[[1.355,1.202],[2.011,1.127],[2.386,1.41],[2.386,2.039],[2.186,2.302],[1.566,2.302],[1.38,2.103]],.057)
  box(root,m.dark,0,2.071,2.379,1.786,.296,.136,.047)
  badge(root,0,2.077,2.454,1.105,0,'GRUNT')
  box(root,m.iron,0,1.643,2.419,1.789,.543,.089,.033)
  box(root,m.grille,0,1.64,2.474,1.7,.462,.035,.01)
  box(root,m.dark,0,1.64,2.39,1.62,.42,.04)
  for(const s of sides){
    box(root,m.gold,s*1.08,1.92,2.28,.16,.7,.42,.03)
    box(root,m.iron,s*1.16,1.55,2.22,.08,.5,.08)
  }
  for(let i=0;i<6;i++)box(root,m.dark,0,1.433+.077*i,2.504,1.698,.022,.071).rotation.x=.23
  for(const s of sides){
    box(root,m.dark,s*.673,1.642,2.534,.04,.474,.048,.009)
    box(root,m.seal,s*1.019,1.842,2.415,.228,.492,.129,.048)
    for(const [dy,t] of [[.132,m.stop],[0,m.signal],[-.132,m.ivory]]){
      box(root,t,s*1.019,1.839+dy,2.488,.167,.094,.035,.016)
      for(let j=0;j<4;j++)box(root,m.iron,s*1.019,1.80+dy+.026*j,2.509,.174,.006,.008)
    }
    for(const z of [1.745,2.111])cyl(root,m.iron,s*.737,2.328,z,.095,.044)
    pipe(root,m.dark,[[s*1.12,2.134,1.739],[s*1.188,2.458,1.795],[s*1.07,2.471,2.039],[s*1.04,2.267,2.151]],.03)
    warning(root,s*1.164,1.886,2.009,.307,s*pi/2)
  }
  box(root,m.iron,0,1.079,2.187,2.28,.448,.687,.081)
  box(root,m.amber,0,1.15,2.492,2.072,.299,.183,.027)
  for(const s of sides){
    sticker(root,s*.591,1.15,2.589,.812,.239,0,g=>{
      g.fillStyle='#ffba20';g.fillRect(0,0,768,256)
      g.fillStyle='#16171a'
      for(let i=-1;i<6;i++){
        const d=i*179
        g.beginPath();g.moveTo(d,0);g.lineTo(d+93,0);g.lineTo(d+93+s*158,256);g.lineTo(d+s*158,256);g.fill()
      }
    })
    for(let i=0;i<3;i++)bolt(root,s*(.554+.166*i),.934,2.538,.039,'z')
    profile(root,m.gold,s*.152,.109,[[2.242,.756],[2.696,.775],[2.794,.853],[2.794,1.037],[2.593,1.262],[2.3,1.238]],.019)
  }
  cyl(root,m.steel,0,.948,2.661,.092,.592,'x')
  for(const s of sides)bolt(root,s*.303,.948,2.661,.109)
  const tank=group(root,-1.244,2.219,1.192)
  cyl(tank,m.red,0,.251,0,.108,.464)
  for(const y of [.147,.397])cyl(tank,m.dark,0,y,0,.114,.04)
  cyl(tank,m.iron,0,.523,0,.047,.107)
  box(tank,m.red,0,.591,.05,.058,.044,.168)
  pipe(tank,m.seal,[[0,.542,0],[-.013,.573,.152],[0,.375,.182],[0,.195,.156]],.021)
  batch(tank)

  // Keep the pivot on the arc of the rigid push frame. The mouldboard
  // is a child of the yaw/tilt joint, independent of the frame pitch.
  const supports=group(root,0,pivotY,pivotZ),head=group(root)
  const blade=group(head,0,-jointHeight,knifeZ-lipOffset)
  const frameZ=-armLength+.195
  const armX=1.925
  box(supports,m.gold,0,0,frameZ,2.44,.285,.268,.035)
  cyl(supports,m.iron,0,0,-armLength,.194,.36,'y',24)
  cyl(supports,m.steel,0,0,-armLength,.13,.416,'y',24)
  for(const q of sides){
    box(blade,m.amber,0,jointHeight+q*.206,.66,.481,.083,.786,.021)
    box(blade,m.gold,0,jointHeight+q*.2,.489,.72,.125,.386,.017)
    cyl(blade,m.iron,0,jointHeight+q*.247,lipOffset-knifeZ,.127,.067)
  }
  const curveEnd=.118
  const curve=t=>-.135+.319*Math.sin(t*pi)-.051*t
  const wing=x=>-.32*Math.max(0,Math.abs(x)-1.48)
  function skin(offset,material){
    const g=new T.PlaneGeometry(4.12,1.377,32,20)
    const v=g.attributes.position
    for(let i=0;i<v.count;i++){
      const t=g.attributes.uv.getY(i)
      v.setY(i,curveEnd+t*1.377)
      v.setZ(i,curve(t)+wing(v.getX(i))+offset)
    }
    g.computeVertexNormals()
    if(!offset)material.side=T.DoubleSide
    return part(blade,g,material,0,0,0)
  }
  skin(0,m.face);skin(.076,m.gold)
  // Streaks follow the curved steel and collect in the two corners.
  const smear=texture(768,256,(g,r)=>{
    for(let i=0;i<9600;i++){
      const x=r()*768,edge=Math.abs(2*x/768-1)
      const y=246-r()**3*(58+86*edge**6+24*Math.sin(x*.051)+9*Math.sin(x*.23))
      const grey=90+Math.floor(r()*165)
      g.fillStyle='rgb('+grey+','+grey+','+grey+')'
      g.globalAlpha=.12+.76*r()
      g.fillRect(x,y,1+r()**3*9,1+r()**4*19)
    }
  })
  smear.wrapT=T.ClampToEdgeWrapping
  const stain=metal(0xffffff,.94,0,{map:smear,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide})
  const film=skin(-.004,stain)
  film.castShadow=false;film.userData.dynamic=true
  for(let j=-2;j<=2;j++){
    const x0=[-2.065,-1.48,-.52,.52,1.48][j+2],x1=[-1.48,-.52,.52,1.48,2.065][j+2]
    const x=(x0+x1)/2,yaw=Math.atan2(wing(x0)-wing(x1),x1-x0)
    const w=Math.hypot(x1-x0,wing(x1)-wing(x0))
    const segment=group(blade,x,0,wing(x))
    segment.rotation.y=yaw
    box(segment,m.gold,0,1.485,-.118,w,.146,.219,.017)
    box(segment,m.iron,0,.116,-.113,w-.009,.217,.132,.013).rotation.x=.19
    box(segment,m.steel,0,.044,-.177,w-.009,.076,.073,.009)
    box(segment,m.chrome,0,.018,-.198,w-.02,.028,.04,.006)
    for(let i=0;i<4;i++)bolt(segment,(i-1.5)*w/4,.143,-.181,.032,'z',m.steel)
    // Flush knife joint, beveled end bits and countersunk fasteners.
    box(segment,m.steel,0,.22,-.113,w-.009,.021,.034,.005)
    if(Math.abs(j)===2){
      box(segment,m.iron,0,.13,-.177,w-.013,.231,.065,.016).rotation.x=.19
      for(let i=0;i<3;i++)bolt(segment,(i-1)*w*.28,.14,-.216,.034,'z',m.steel)
    }
    batch(segment)
  }
  for(const s of sides){
    profile(blade,m.gold,2.036*s,.096,[[-.55,.154],[-.488,1.542],[-.246,1.529],[.055,1.044],[.069,.476],[-.12,.149]],.011)
    profile(blade,m.iron,2.09*s,.079,[[-.603,.018],[-.55,.516],[-.341,.49],[-.199,.045]],.009)
    for(let i=0;i<3;i++)bolt(blade,2.138*s,.123+i*.134,-.408-i*.022,.035)
    for(const u of [.31,.81,1.39,1.79]){
      profile(blade,m.amber,s*u,.096,[[-.063,.17],[.178,.463],[.18,1.11],[-.094,1.484],[.158,1.484],[.376,1.03],[.376,.476],[.19,.17]],.012)
    }
    for(const u of [.31,.81,1.39]){
      const weld=[]
      for(let i=0;i<=12;i++){
        const t=i/12
        weld.push([s*(u+.058),curveEnd+1.377*t,curve(t)+.078])
      }
      pipe(blade,m.amber,weld,.016)
    }
    cyl(blade,s===1?m.signal:m.ivory,s*1.992,1.623,-.294,.047,.181)
    const x=s*armX
    // Raised rear pivots, flanged box sections and a swept crossmember.
    cyl(root,m.iron,s*1.81,pivotY,pivotZ,.218,.526,'x',24)
    cyl(root,m.amber,s*2.087,pivotY,pivotZ,.171,.066,'x',24)
    bolt(root,s*2.138,pivotY,pivotZ,.085)
    profile(supports,m.gold,x,.253,[[-3.18,-.147],[-3.19,.15],[-1.42,.176],[-.2,.132],[.09,.088],[.09,-.105],[-.29,-.159]],.021)
    box(supports,m.amber,x,-.138,-1.69,.268,.063,2.84,.014)
    for(const z of [-2.167,-.827]){
      const half=z<-1?.617:.34
      box(supports,m.amber,x+s*.134,0,z,.018,.167,2*half,.008)
      box(supports,m.gold,x+s*.145,0,z,.012,.122,2*half-.049,.005)
      for(const q of sides)bolt(supports,x+s*.159,0,z+q*(half-.081),.026)
    }
    for(const u of [-2.96,-1.34,-.32]){
      box(supports,m.iron,x,0,u,.282,.348,.092,.012)
      for(const q of sides)bolt(supports,x+s*.15,q*.092,u,.023)
    }
    const brace=box(supports,m.gold,s*1.52,0,frameZ+.115,.915,.294,.252,.029)
    brace.rotation.y=-s*.27
    // Twin mast cylinders lift the frame without steering the blade.
    const top=[s*1.057,2.357,-2.337],bottom=[s*1.106,0,frameZ]
    cyl(root,m.iron,...top,.17,.434,'x',24)
    bolt(root,s*1.288,top[1],top[2],.085)
    cyl(supports,m.iron,...bottom,.134,.338,'x',24)
    bolt(supports,s*1.289,0,frameZ,.074)
    dozerRam(root,kit,m,root,top,supports,bottom,.121,.81,s,[s*.819,2.44,-1.91])
    // The side rams yaw and tilt the blade about the central pin.
    const base=[x,.315,-1.17],tip=[s*1.677,1.121,.364]
    for(const q of sides){
      profile(supports,m.amber,x+q*.108,.059,[[-1.391,.12],[-1.246,.39],[-1.109,.404],[-.954,.126]],.012)
      box(blade,m.gold,tip[0]+q*.119,.927,.298,.065,.62,.282,.022)
    }
    cyl(supports,m.iron,...base,.118,.328,'x',20)
    bolt(supports,x+s*.181,base[1],base[2],.065)
    cyl(blade,m.iron,...tip,.118,.384,'x',20)
    bolt(blade,s*1.885,tip[1],tip[2],.063)
    for(const q of sides)pipe(supports,m.hose,[[x+q*.039,.098,-.11],[x+q*.039,.237,-.43],
      [x+q*.039,.221,-.699],[x+q*.039,.204,-.84]],.02)
    dozerRam(root,kit,m,supports,base,blade,tip,.097,1.86,s,[x-.039,.21,-.84])
  }
  box(blade,m.gold,0,.741,.296,3.719,.214,.185,.021)
  box(blade,m.amber,0,.52,.27,3.55,.08,.12)
  for(let i=-7;i<=7;i++)box(blade,m.iron,i*.213,1.612,-.059,.063,.231,.093).rotation.x=.19
  for(let i=-5;i<=5;i++)box(blade,m.gold,i*.3,.98,.24,.08,.72,.1)
  box(blade,m.gold,0,1.723,-.026,3.183,.089,.144,.014)
  // Residue stays on the steel after lifting. It is cosmetic, like the
  // flying clods, so it never adds mass to the simulated soil.
  const residue=new T.InstancedMesh(new T.DodecahedronGeometry(1),m.dirt,96)
  residue.frustumCulled=false
  residue.userData.dynamic=true
  blade.add(residue)
  const clod=new T.Object3D()
  let buildup=0,lastTick=0
  data.setBlade=(p,soil)=>{
    supports.rotation.x=frameAngle(p.lift)
    head.position.set(0,p.lift+jointHeight,-reach(p.lift))
    head.rotation.set(0,p.angle,p.tip,'YXZ')
    if(!soil)return
    if(soil.ticks<lastTick||!soil.ticks)buildup=0
    const dt=(soil.ticks-lastTick)/60
    lastTick=soil.ticks
    const edge=bladePose(p)
    const wet=soil.moistureAt(edge.x,edge.z)
    const sticky=(soil.kind==='clay'?1:soil.kind==='sand'?.38:.73)*(.45+.75*wet)
    m.dirt.color.set(soil.kind==='clay'?0x854633:soil.kind==='sand'?0xc69458:0x795638).multiplyScalar(1-.48*wet)
    if(dt>0){
      buildup*=Math.exp(-dt*(1.12-.78*sticky))
      if(p.cut>0||p.heap>.03)buildup=Math.min(1,buildup+dt*(.5+p.heap)*sticky*2)
    }
    film.visible=buildup>.01
    stain.opacity=buildup
    stain.color.copy(m.dirt.color)
    let count=0
    for(let i=0;i<96&&buildup>.025;i++){
      const x=1.927*Math.sin(i*53.14),t=.073+(.036+.15*(x/2)**6)*(.5+.5*Math.cos(i*43.83))**4
      const k=buildup*(.69+.3*Math.sin(i*73))*(1-t)
      clod.position.set(x,curveEnd+1.377*t,curve(t)+wing(x)-.006)
      clod.rotation.set(.59,0,Math.sin(i)*.17)
      clod.scale.set(.134*k,.058*k,.056*k)
      clod.updateMatrix()
      residue.setMatrixAt(count++,clod.matrix)
    }
    residue.count=count
    residue.instanceMatrix.needsUpdate=true
  }
  data.setBlade({lift:.17,angle:0,tip:0})
  data.weather=weathering(root,supports,kit,texture)
  batch(blade);batch(supports)

  const ripper=group(root,0,.6,3.15)
  box(ripper,m.amber,0,.832,.002,3.091,.337,.387,.036)
  for(const x of [-1.34,0,1.34]){
    box(ripper,m.gold,x,.807,.036,.363,.561,.524,.029)
    profile(ripper,m.iron,x,.182,[[-.257,.037],[.051,.219],[.067,1.198],[.271,1.198],[.267,.257],[.172,.092],[-.124,.016]],.013)
    profile(ripper,m.steel,x,.221,[[-.356,.009],[-.129,.176],[.046,.119],[-.113,.016]],.006)
    cyl(ripper,m.dark,x,.855,.119,.073,.48,'x')
    for(const s of sides)bolt(ripper,x+s*.241,.855,.118,.053)
  }
  for(const s of sides){
    ram(root,root,[s*.748,1.926,2.372],ripper,[s*.748,.913,-.113],.138)
    ram(root,root,[s*.748,.857,2.193],ripper,[s*.748,.674,-.113],.145)
  }
  batch(ripper)
  Object.assign(data,{blade,ripper,supports,cabGlass:m.glass})
}

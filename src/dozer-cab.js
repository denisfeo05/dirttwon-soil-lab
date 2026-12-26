import * as T from 'three'

const sides=[-1,1]
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))

// Front and rear panes are single sheets. The clearing arc is centred on
// the spindle, and the dirt outside it remains visible from both sides.
export function glazing(texture,front){
  const map=texture(768,576,(g,r)=>{
    g.fillStyle='#87b5c5';g.fillRect(0,0,768,576)
    const fade=g.createRadialGradient(384,288,133,384,288,462)
    fade.addColorStop(0,'#c7af8200');fade.addColorStop(1,'#baa37fd0')
    g.fillStyle=fade;g.fillRect(0,0,768,576)
    for(let i=0;i<16500;i++){
      const x=r()*768,y=r()*576,d=r()**5*3+.4
      g.globalAlpha=.1+r()*.58
      g.fillStyle=r()<.5?'#b59868':'#f3eddb'
      g.fillRect(x,y,d,d)
    }
    if(front){
      g.globalAlpha=.87;g.strokeStyle='#92b7c5';g.lineWidth=285
      g.beginPath();g.arc(598,530,416,Math.PI*1.04,Math.PI*1.57);g.stroke()
      for(let i=0;i<45;i++){
        g.globalAlpha=r()*.19;g.lineWidth=1;g.strokeStyle='#e7e1cd'
        g.beginPath();g.arc(598,530,276+282*r(),Math.PI*1.04,Math.PI*1.57);g.stroke()
      }
    }
  })
  map.wrapS=map.wrapT=T.ClampToEdgeWrapping
  return new T.MeshStandardMaterial({map,metalness:.18,roughness:.078,transparent:true,
    opacity:front?.16:.22,side:T.DoubleSide,depthWrite:false,envMapIntensity:1.55})
}

function dashboard(texture){
  const map=texture(1024,320,()=>{})
  map.generateMipmaps=false;map.minFilter=T.LinearFilter
  const g=map.image.getContext('2d')
  const white='#f0f7ef',grey='#9aa9ae',gold='#ffbb2f',mint='#68edc9'
  function label(msg,x,y,size,color=white,align='center'){
    g.font='bold '+size+'px Arial';g.textAlign=align;g.fillStyle=color;g.fillText(msg,x,y)
  }
  function arc(x,r,from,to,color,width){
    g.beginPath();g.arc(x,153,r,from,to)
    g.lineWidth=width;g.strokeStyle=color;g.stroke()
  }
  function dial(x,value,max,name,units){
    const start=Math.PI*.77,span=Math.PI*1.46,ratio=clamp(value/max,0,1)
    arc(x,125,0,Math.PI*2,'#303a3d',5)
    arc(x,111,start,start+span,'#344345',11)
    arc(x,111,start,start+ratio*span,gold,11)
    for(let i=0;i<=30;i++){
      const a=start+span*i/30
      arc(x,i%5?97:94,a,a+.021,i%5?grey:white,i%5?8:15)
    }
    const a=start+span*ratio
    arc(x,98,a-.022,a+.022,'#fff6b8',32)
    label(value.toFixed(max>100?0:1).replace('.',','),x,166,63)
    label(units,x,203,24,grey)
    label(name,x,281,24,gold)
  }
  let previous=''
  function paint(p){
    const speed=Math.abs(p.speed)*3.6,rev=p.rpm,height=Math.round(p.lift*100)
    const slip=Math.round(p.slip*100),angle=Math.round(p.angle*180/Math.PI)
    const key=[speed.toFixed(1),Math.round(rev),height,slip,angle,Math.sign(p.speed)].join('/')
    if(previous===key)return
    previous=key
    g.fillStyle='#0a1115';g.fillRect(0,0,1024,320)
    dial(153,speed,14,'СКОРОСТЬ','км/ч')
    dial(871,rev,2600,'ДВИГАТЕЛЬ','об/мин')
    g.fillStyle='#1f2c31';g.fillRect(302,19,420,282)
    g.fillStyle='#101a1f';g.fillRect(307,24,410,272)
    label('GRUNT   /   DZ 210',332,66,29,gold,'left')
    label(speed<.14?'N':p.speed<0?'R':'F',675,68,39,mint)
    for(const [i,name,value] of [[0,'КРОМКА',height+' см'],[1,'ПОВОРОТ',angle+'°'],[2,'БУКСОВАНИЕ',slip+'%']]){
      const y=118+58*i
      label(name,332,y,25,grey,'left')
      label(value,690,y,37,i===2&&slip>70?'#ff7853':white,'right')
    }
    g.fillStyle='#33474b';g.fillRect(332,259,358,11)
    g.fillStyle=slip>70?'#ff7853':mint;g.fillRect(332,259,3.58*slip,11)
    map.needsUpdate=true
  }
  return {material:new T.MeshBasicMaterial({map,toneMapped:false}),paint}
}

export function station(root,cab,kit,m,texture){
  const {group,part,box,cyl,beam,batch}=kit
  const d=root.userData
  const fabric=new T.MeshStandardMaterial({color:0x384147,roughness:.94,map:texture(128,128,(g,r)=>{
    g.fillStyle='#ccc';g.fillRect(0,0,128,128)
    for(let y=0;y<128;y+=3)for(let x=0;x<128;x+=3){
      g.fillStyle=r()<.5?'#fff':'#999';g.fillRect(x+y%2,y,2,2)
    }
  })})
  const trim=new T.MeshStandardMaterial({color:0x20262b,roughness:.71})
  const accent=new T.MeshStandardMaterial({color:0xf5a625,roughness:.69})
  const rubber=m.seal
  const eye=group(cab,0,1.272,.173)
  d.eye=eye
  box(cab,trim,0,.224,.01,1.79,.045,1.57,.019)
  for(let n=-13;n<=13;n++)box(cab,rubber,n*.06,.252,-.354,.032,.011,.677)
  // Scissor suspension and pleated bellows underneath the contoured seat.
  const chair=group(cab,0,0,.163)
  for(let i=0;i<5;i++)box(chair,rubber,0,.277+.031*i,.065,.504,.023,.47,.011)
  for(const s of sides){
    for(const t of sides)beam(chair,m.iron,[s*.26,.27,t*.138+.068],[s*.26,.402,-t*.138+.068],.018)
    cyl(chair,m.steel,s*.282,.336,.068,.03,.044,'x')
    box(chair,fabric,s*.267,.495,.026,.097,.139,.559,.044)
    box(chair,fabric,s*.245,.841,.274,.097,.592,.168,.044).rotation.x=.12
    box(chair,accent,s*.212,.805,.181,.009,.489,.017,.004).rotation.x=.12
    cyl(chair,m.steel,s*.096,1.119,.332,.014,.254)
    box(chair,trim,s*.389,.531,-.04,.177,.394,.57,.047)
    box(chair,rubber,s*.389,.743,.048,.165,.075,.398,.036)
  }
  box(chair,fabric,0,.457,0,.517,.123,.601,.057)
  box(chair,fabric,0,.834,.293,.471,.613,.148,.064).rotation.x=.12
  box(chair,fabric,0,1.247,.354,.402,.225,.161,.063)
  batch(chair)
  const dash=group(cab,0,.759,-.643)
  dash.rotation.x=-.48
  box(dash,trim,0,0,-.045,1.535,.332,.204,.043)
  box(dash,rubber,0,.164,.027,1.543,.041,.199,.019)
  box(dash,m.iron,0,0,.057,.901,.313,.048,.019)
  box(dash,rubber,0,0,.08,.873,.295,.026,.011)
  const screen=dashboard(texture)
  const lcd=part(dash,new T.PlaneGeometry(.811,.253),screen.material,0,0,.096)
  lcd.castShadow=false;lcd.receiveShadow=false;lcd.userData.dynamic=true
  for(const s of sides){
    for(const q of sides)cyl(dash,m.steel,s*.419,q*.121,.095,.009,.01,'z',6)
    box(dash,rubber,s*.664,.041,.056,.136,.164,.041,.017)
    for(let j=0;j<6;j++)box(dash,m.iron,s*.664,-.017+j*.023,.082,.114,.009,.016).rotation.x=.36
    for(let j=0;j<3;j++){
      const x=s*(.492+.045*j)
      box(dash,rubber,x,-.083,.062,.036,.089,.056,.008)
      box(dash,j===0?accent:m.iron,x,-.062,.096,.025,.023,.015,.006)
    }
    cyl(dash,m.iron,s*.529,.061,.084,.057,.059,'z',24)
    cyl(dash,rubber,s*.529,.061,.108,.046,.039,'z',24)
    box(dash,accent,s*.529,.088,.129,.006,.02,.004)
  }
  batch(dash)
  const controls=[]
  for(const s of sides){
    const pedal=group(cab,s*.167,.277,-.574)
    cyl(pedal,m.steel,0,0,0,.027,.154,'x')
    box(pedal,m.iron,0,.094,0,.127,.208,.038,.015)
    for(let i=0;i<6;i++)box(pedal,rubber,0,.024+i*.029,.024,.111,.014,.015)
    batch(pedal)
    const x=s*.375
    box(cab,trim,x,.605,-.222,.192,.203,.264,.039)
    for(let j=0;j<5;j++)cyl(cab,rubber,x,.708+j*.014,-.221,.082-j*.009,.019,'y',18)
    const stick=group(cab,x,.742,-.221)
    cyl(stick,m.steel,0,.069,0,.019,.146)
    box(stick,rubber,0,.167,0,.087,.164,.091,.031)
    box(stick,trim,0,.246,.01,.111,.066,.094,.027)
    cyl(stick,s>0?m.red:accent,0,.256,.059,.022,.021,'z')
    batch(stick)
    d.levers.push(stick)
    controls.push({s,stick,pedal})
    // Lower door panels and roof vents.
    box(cab,trim,s*.848,.407,.013,.067,.33,1.46,.022)
    box(cab,m.iron,s*.805,.515,.07,.049,.05,.444,.016)
    box(cab,trim,s*.54,1.572,-.591,.486,.097,.263,.029)
    for(let j=0;j<8;j++)box(cab,rubber,s*.54,1.519,-.68+j*.024,.368,.019,.013)
  }
  // An auxiliary monitor keeps the working edge in sight past the hood.
  const monitor=group(cab,.618,1.128,-.708)
  monitor.rotation.y=-.54
  beam(cab,m.iron,[.82,1.106,-.86],[.621,1.111,-.766],.024)
  box(monitor,trim,0,0,0,.345,.228,.064,.021)
  box(monitor,rubber,0,.01,.03,.322,.189,.016,.007)
  const video=part(monitor,new T.PlaneGeometry(.305,.1715),rubber,0,.01,.041)
  video.userData.dynamic=true;video.castShadow=video.receiveShadow=false
  d.monitor=video
  for(let i=0;i<5;i++)box(monitor,i===0?accent:m.iron,.055+i*.022,-.093,.034,.014,.006,.007)
  batch(monitor)
  const operatorHead=crew(cab,kit,m,controls)
  let last=-Infinity,generation
  return (sim,inside)=>{
    const {p,ticks}=sim
    if(sim.initial!==generation||ticks<last||ticks-last>=5){
      screen.paint(p);last=ticks;generation=sim.initial
    }
    operatorHead.visible=!inside
    for(const {s,stick,pedal,arm,glove,boot} of controls){
      const forward=s<0?-clamp(p.speed/3+p.slip*.45,-1,1):clamp((p.target-p.lift)*6,-1,1)
      stick.rotation.set(forward*.26,0,s<0?p.turn*.34:p.angle*.49+p.tip*.46)
      pedal.rotation.x=-.52+.25*clamp(Math.abs(p.speed)*.32-s*p.turn*.52,0,1)
      boot.rotation.x=pedal.rotation.x*.52
      glove.position.set(0,.162,.026).applyQuaternion(stick.quaternion).add(stick.position)
      aim(arm,glove.position)
    }
  }
}

const axis=new T.Vector3(0,1,0),delta=new T.Vector3()
function aim(arm,end){
  delta.subVectors(end,arm.position)
  arm.scale.y=delta.length()
  arm.quaternion.setFromUnitVectors(axis,delta.normalize())
}

// The head is hidden for the seated camera. Each forearm pivots at the
// elbow, with its gloved hand following the corresponding control.
function crew(cab,kit,m,controls){
  const {group,part,box,beam,cyl,batch}=kit
  const worker=group(cab),head=group(worker,0,1.253,.183)
  function oval(parent,mat,x,y,z,w,h,d){
    return part(parent,new T.SphereGeometry(1,20,14).scale(w,h,d),mat,x,y,z)
  }
  const jacket=new T.MeshStandardMaterial({color:0xcb5312,roughness:.84})
  const cloth=new T.MeshStandardMaterial({color:0x182634,roughness:.95})
  const skin=new T.MeshStandardMaterial({color:0x945d43,roughness:.79})
  box(worker,jacket,0,.805,.204,.453,.55,.281,.107)
  box(worker,cloth,0,.561,.123,.429,.153,.332,.067)
  box(worker,m.ivory,0,.754,.203,.46,.049,.287,.02)
  cyl(worker,cloth,0,1.062,.193,.113,.121)
  oval(head,skin,0,-.029,0,.119,.162,.138)
  oval(head,skin,0,-.051,-.131,.024,.032,.022)
  oval(head,m.dark,0,-.01,-.088,.132,.044,.069)
  oval(head,m.gold,0,.104,0,.157,.128,.184)
  oval(head,m.gold,0,.064,-.037,.174,.022,.223)
  for(const c of controls){
    const {s}=c
    oval(head,m.seal,s*.126,-.021,.014,.041,.078,.069)
    oval(head,m.amber,s*.15,-.021,.014,.025,.062,.053)
    box(worker,m.ivory,s*.146,.943,.202,.048,.285,.289,.019)
    beam(worker,cloth,[s*.151,.567,.153],[s*.179,.534,-.27],.092)
    beam(worker,cloth,[s*.179,.534,-.27],[s*.171,.341,-.423],.072)
    c.boot=group(worker,s*.168,.327,-.449)
    box(c.boot,m.seal,0,0,-.014,.14,.121,.234,.046)
    beam(worker,jacket,[s*.203,1.008,.18],[s*.337,.842,.081],.083)
    c.arm=group(worker,s*.337,.842,.081)
    cyl(c.arm,cloth,0,.5,0,.061,1)
    cyl(c.arm,m.ivory,0,.23,0,.064,.125)
    c.glove=group(worker)
    box(c.glove,cloth,s*.035,0,.009,.088,.112,.103,.03)
    for(let i=0;i<4;i++){
      const y=.039-i*.026,z=-.052+.003*i
      box(c.glove,m.iron,s*.019,y,z,.092-.005*i,.024,.048,.011)
      box(c.glove,m.seal,-s*(.035-.002*i),y,z+.015,.033,.024,.048,.011)
    }
    oval(c.glove,m.iron,-s*.018,.027,.049,.048,.025,.023).rotation.z=s*.48
    box(c.glove,m.seal,s*.034,0,.065,.09,.092,.03,.011)
    box(c.glove,m.amber,s*.034,.022,.082,.046,.006,.005)
    batch(c.glove)
  }
  batch(worker);batch(head)
  return head
}

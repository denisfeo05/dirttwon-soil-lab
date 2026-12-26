import * as T from 'three/webgpu'
import {gradeLimit, inspectRoad, inspectSurface, minRoadLength, planRoute} from './road.js'
import {roadSession} from './road-session.js'
import {refineWorld} from './refinement.js'
import {landmarks, worldCover, worldHalf, worldLimit} from './world.js'
import {clamp} from './soil.js'

const colors = {
  cut:'#ffac48',fill:'#63c9ff',slope:'#f48ac8',ready:'#a5dc81',
  pack:'#f6d454',gravel:'#81adff',asphalt:'#b69afb',level:'#f48ac8',debris:'#ffac48'
}
const issues={
  cut:'срезать грунт',fill:'подсыпать грунт',slope:'исправить уклон',pack:'уплотнить слой',
  gravel:'добавить щебень',asphalt:'добавить асфальт',level:'выровнять слой',debris:'убрать наносы'
}
const guideColors = Object.fromEntries(Object.entries(colors).map(([name,value])=>[name,new T.Color(value)]))
const metres = new Intl.NumberFormat('ru',{minimumFractionDigits:1,maximumFractionDigits:1})
const mapSize = worldHalf*2
const toPixel = (n,canvas) => (n/mapSize+.5)*canvas.width
const hasRoom = route => route.stations.every(station=>
  station.samples.every(p=>Math.max(Math.abs(p.x),Math.abs(p.z))<=worldLimit))

export function roadView(scene,sim,{clearControls,wake,start,exit}) {
  const $=s=>document.querySelector(s)
  const panel=$('#road-progress'),result=$('#road-result'),work=$('#road-work')
  const planner=$('#road-planner'),map=$('#road-map'),context=map.getContext('2d')
  const background=document.createElement('canvas')
  background.width=background.height=160
  const relief=background.getContext('2d')
  const apply=$('#road-apply'),open=$('#open-road'),leave=$('#road-exit'),guides=$('#road-guides')
  const summary=$('#road-plan-summary'),selector=$('#road-list'),picker=$('#road-point')
  const heightAt=(x,z)=>sim.height(x,z)
  const baseAt=(x,z)=>sim.height(x,z,true)
  const sectionAt=(x,z)=>sim.roadSection(x,z)
  const stages=$('#road-stage')
  const session=roadSession(sim)
  let active=false, routes=[],selected=-1
  let editIndex=-1,draft={},cursor={x:0,z:0},preview
  let needsSurvey=false,surveyedAt=-Infinity

  const maxVertices=(Math.ceil(mapSize*Math.SQRT2/.4)*3+4)*2
  const positions=new T.BufferAttribute(new Float32Array(maxVertices*3),3)
  const shades=new T.BufferAttribute(new Float32Array(maxVertices*3),3)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',positions)
  geometry.setAttribute('color',shades)
  const lines=new T.LineSegments(geometry,new T.LineBasicMaterial({vertexColors:true,fog:false,toneMapped:false}))
  lines.frustumCulled=false
  lines.visible=false
  scene.add(lines)
  const outline=new T.BufferAttribute(new Float32Array(17*3),3)
  const outlineGeometry=new T.BufferGeometry()
  outlineGeometry.setAttribute('position',outline)
  const workGuide=new T.Line(outlineGeometry,new T.LineBasicMaterial({color:0xffe194,fog:false,toneMapped:false}))
  workGuide.visible=false
  workGuide.frustumCulled=false
  scene.add(workGuide)

  function showWorkGuide(visible) {
    workGuide.visible=visible
    if(!visible)return
    const {x,z,angle,width,length}=sim.surfaceWorkZone()
    const c=Math.cos(angle),s=Math.sin(angle)
    const corners=[[-width,-length],[width,-length],[width,length],[-width,length]]
    for(let edge=0;edge<4;edge++){
      const [u0,v0]=corners[edge],[u1,v1]=corners[(edge+1)%4]
      for(let segment=0;segment<4;segment++){
        const u=u0+(u1-u0)*segment/4,v=v0+(v1-v0)*segment/4
        const wx=x+c*u-s*v,wz=z-s*u-c*v
        outline.setXYZ(edge*4+segment,wx,heightAt(wx,wz)+.065,wz)
      }
    }
    outline.setXYZ(16,outline.getX(0),outline.getY(0),outline.getZ(0))
    outline.needsUpdate=true
  }

  function drawGuides(plan,report) {
    let index=0
    function line(a,ay,b,by,color) {
      positions.setXYZ(index,a.x,ay,a.z)
      shades.setXYZ(index++,color.r,color.g,color.b)
      positions.setXYZ(index,b.x,by,b.z)
      shades.setXYZ(index++,color.r,color.g,color.b)
    }
    const last=plan.stations.length-1
    for(let i=1;i<=last;i++) {
      const prev=plan.stations[i-1],station=plan.stations[i]
      const prevSection=report.sections[i-1],section=report.sections[i]
      for(const sample of [0,4,station.samples.length-1]) {
        const status=sample===4?section.cells.find(cell=>cell!=='ready')??'ready':section.cells[sample]
        line(prev.samples[sample],prevSection.heights[sample]+.12,
          station.samples[sample],section.heights[sample]+.12,guideColors[status])
      }
    }
    for(const i of [0,last]) {
      const station=plan.stations[i]
      for(const sample of [0,station.samples.length-1]) {
        const point=station.samples[sample],y=report.sections[i].heights[sample]
        line(point,y+.12,point,y+1.6,guideColors.ready)
      }
    }
    geometry.setDrawRange(0,index)
    positions.needsUpdate=shades.needsUpdate=true
  }

  function survey(now) {
    const plan=routes[selected]
    if(!plan)return
    const stage=plan.stage??'earth'
    const report=inspectSurface(plan,heightAt,sectionAt,stage)
    const percent=report.done?100:Math.min(99,Math.floor(report.progress*100))
    const status=report.done?(stage==='earth'?'Проезд готов':'Этап принят'):
      percent+(stage==='earth'?'% проезда готово':'% этапа готово')
    if(result.textContent!==status)result.textContent=status
    if(stage==='earth')work.textContent='Срезать '+metres.format(report.cut)+' м³ · Подсыпать '+metres.format(report.fill)+' м³'
    else{
      const failures=new Set(report.sections.flatMap(section=>section.cells.filter(cell=>cell!=='ready')))
      work.textContent=Array.from(failures,issue=>issues[issue]).join(' · ')
    }
    drawGuides(plan,report)
    needsSurvey=false
    surveyedAt=now
  }

  function drawRelief() {
    const image=relief.createImageData(background.width,background.height)
    for(let y=0;y<background.height;y++)for(let x=0;x<background.width;x++){
      const wx=(x/background.width-.5)*mapSize,wz=(y/background.height-.5)*mapSize
      const h=heightAt(wx,wz),cover=worldCover(wx,wz,h)
      const light=clamp(28+h*4.4-heightAt(wx+1.6,wz+1.6)*2.9,12,65)
      const contour=Math.abs(h-Math.round(h))<.095?9:0
      const i=(y*background.width+x)*4
      image.data[i]=48+light-26*cover-contour
      image.data[i+1]=42+light+15*cover-contour
      image.data[i+2]=30+light*.65-contour
      image.data[i+3]=255
    }
    relief.putImageData(image,0,0)
  }

  function marker(p,label,fill) {
    const px=toPixel(p.x,map),py=toPixel(p.z,map)
    context.fillStyle=fill
    context.strokeStyle='#18221b'
    context.lineWidth=2
    context.beginPath()
    context.arc(px,py,label?12:6,0,Math.PI*2)
    context.fill()
    context.stroke()
    if(label){
      context.fillStyle='#18221b'
      context.font='bold 15px Arial'
      context.textAlign='center'
      context.textBaseline='middle'
      context.fillText(label,px,py)
    }
  }

  function drawDraft() {
    preview=draft.start&&draft.finish?planRoute(draft.start,draft.finish,draft.bend,baseAt):null
    const report=preview?inspectRoad(preview,baseAt):null
    context.drawImage(background,0,0,map.width,map.height)
    const edge=toPixel(-worldLimit,map), usable=map.width-edge*2
    context.strokeStyle='#f0efca55'
    context.setLineDash([6,5])
    context.strokeRect(edge,edge,usable,usable)
    context.setLineDash([])
    for(let index=0;index<routes.length;index++){
      if(index===editIndex)continue
      const route=routes[index]
      context.beginPath()
      for(const s of route.stations)context.lineTo(toPixel(s.x,map),toPixel(s.z,map))
      context.lineWidth=4
      context.strokeStyle='#eee3ae83'
      context.stroke()
    }
    if(report){
      for(let i=1;i<preview.stations.length;i++){
        const a=preview.stations[i-1],b=preview.stations[i],section=report.sections[i]
        context.strokeStyle=colors[section.cells.find(cell=>cell!=='ready')??'ready']
        context.lineWidth=Math.max(4,map.width*3.2/mapSize)
        context.beginPath()
        context.moveTo(toPixel(a.x,map),toPixel(a.z,map))
        context.lineTo(toPixel(b.x,map),toPixel(b.z,map))
        context.stroke()
      }
    }
    for(const place of landmarks){
      marker(place,'','#e4d7b1')
      context.fillStyle='#fff4d7'
      context.font='bold 15px Arial'
      context.textAlign='center'
      context.textBaseline='top'
      context.fillText(place.name,toPixel(place.x,map),toPixel(place.z,map)+10)
    }
    marker(sim.p,'','#ffcc44')
    if(draft.start)marker(draft.start,'А','#fff2cd')
    if(draft.finish)marker(draft.finish,'Б','#fff2cd')
    if(preview?.bend)marker(preview.bend,'','#63c9ff')
    const cx=toPixel(cursor.x,map),cy=toPixel(cursor.z,map)
    context.strokeStyle='#fff9'
    context.lineWidth=1.5
    context.beginPath()
    context.moveTo(cx-7,cy);context.lineTo(cx+7,cy)
    context.moveTo(cx,cy-7);context.lineTo(cx,cy+7)
    context.stroke()

    const fits=preview&&hasRoom(preview)
    apply.disabled=!fits
    $('#road-straight').disabled=!draft.bend
    if(!draft.start||!draft.finish)summary.textContent='Выберите начало А и конец Б. Поворот можно добавить по желанию.'
    else if(!preview)summary.textContent='Между А и Б нужно не менее '+minRoadLength+' м.'
    else if(!fits)summary.textContent='Трасса выходит за границу. Сдвиньте точки ближе к центру карты.'
    else{
      summary.textContent=metres.format(preview.length)+' м · срезать '+metres.format(report.cut)+' м³ · подсыпать '+
        metres.format(report.fill)+' м³'+(preview.grade>gradeLimit?' · слишком крутой подъём':'')
    }
  }

  function selectDraft(index) {
    editIndex=index
    const route=routes[index]
    draft=route?{start:route.start,finish:route.finish,bend:route.bend}:{}
    picker.value=route?'bend':'start'
    drawDraft()
  }

  function refreshRoutes() {
    const options=routes.map((route,i)=>new Option('Проезд '+(i+1)+' · '+metres.format(route.length)+' м',String(i)))
    selector.replaceChildren(new Option('Новый проезд','-1'),...options)
    selector.value=String(selected)
    selectDraft(selected)
  }

  function place(point) {
    const limit=worldLimit-2
    cursor={x:clamp(point.x,-limit,limit),z:clamp(point.z,-limit,limit)}
    const landmark=picker.value==='bend'?undefined:landmarks.find(p=>Math.hypot(p.x-cursor.x,p.z-cursor.z)<2.5)
    draft[picker.value]=landmark?{x:landmark.x,z:landmark.z}:cursor
    if(picker.value==='start'&&!draft.finish)picker.value='finish'
    else if(picker.value==='finish')picker.value='bend'
    drawDraft()
  }

  open.onclick=()=>{
    clearControls()
    if(!active){
      start()
      active=true
      if(session.suspended)({routes,selected}=session.resume())
      refineWorld(sim)
      leave.hidden=false
      open.textContent='Карта и дороги'
      showSelected()
      return
    }
    cursor={x:sim.p.x,z:sim.p.z}
    drawRelief()
    refreshRoutes()
    planner.showModal()
  }
  selector.onchange=()=>selectDraft(Number(selector.value))
  map.onpointerdown=event=>{
    const rect=map.getBoundingClientRect()
    place({x:((event.clientX-rect.left)/rect.width-.5)*mapSize,z:((event.clientY-rect.top)/rect.height-.5)*mapSize})
  }
  map.onkeydown=event=>{
    const directions={ArrowLeft:[-2,0],ArrowRight:[2,0],ArrowUp:[0,-2],ArrowDown:[0,2]}
    const delta=directions[event.key]
    if(delta){
      event.preventDefault()
      cursor={x:clamp(cursor.x+delta[0],-worldLimit,worldLimit),z:clamp(cursor.z+delta[1],-worldLimit,worldLimit)}
      drawDraft()
    }else if(event.key==='Enter'||event.code==='Space'){
      event.preventDefault()
      place(cursor)
    }
  }
  $('#road-straight').onclick=()=>{draft.bend=null;drawDraft()}
  $('#road-cancel').onclick=()=>planner.close()
  planner.addEventListener('close',wake)
  function showSelected(){
    panel.hidden=selected<0
    lines.visible=selected>=0&&guides.getAttribute('aria-pressed')==='true'
    if(selected>=0){
      stages.value=routes[selected].stage??'earth'
      survey(performance.now())
    }
    wake()
  }
  apply.onclick=()=>{
    if(!preview||!hasRoom(preview))return
    selected=editIndex<0?routes.length:editIndex
    preview.stage=routes[selected]?.stage??'earth'
    routes[selected]=preview
    showSelected()
    planner.close()
  }
  stages.onchange=()=>{
    if(selected<0)return
    routes[selected].stage=stages.value
    survey(performance.now())
    wake()
  }
  leave.onclick=()=>{
    session.suspend({routes,selected})
    active=false
    panel.hidden=leave.hidden=true
    open.textContent='Продолжить игру'
    lines.visible=false
    exit()
  }
  guides.onclick=()=>{
    lines.visible=!lines.visible
    guides.setAttribute('aria-pressed',String(lines.visible))
    wake()
  }
  return {
    get active(){return active},
    get planning(){return planner.open},
    showWorkGuide,
    update(now,terrainChanged){
      if(!active)return
      session.record()
      needsSurvey||=terrainChanged
      if(selected>=0&&needsSurvey&&now-surveyedAt>250)survey(now)
    }
  }
}

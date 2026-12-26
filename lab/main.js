import './style.css'
import * as T from 'three/webgpu'
import {D,Pit,clamp,dt} from './soil.js'
import {defaultMoisture,moistures,soilKinds,soils} from './soil-materials.js'
import {drawTrial,trialGas,trialSample,trialSpeed} from './trial-report.js'
import {asphaltSurface,gravelSurface} from './pavement.js'
import {landscape} from './scene.js'
import {grains} from './grains.js'
import {cabCameras} from './cab-cameras.js'
import {FrameBudget,economy,high} from './frame-budget.js'
import {roadView} from './road-view.js'
import {worldHeight,worldSoil,worldSpacing,yard} from './world.js'
import {Engine} from '../src/sound.js'
import {vehicles} from '../src/vehicles.js'

const $=s=>document.querySelector(s)
const gl=location.search.includes('webgl')
async function start(){
  const canvas=$('#scene')
  const renderer=new T.WebGPURenderer({canvas,antialias:true,forceWebGL:gl||!navigator.gpu,colorBufferType:T.UnsignedByteType})
  await renderer.init()
  const gpu=!!renderer.backend.isWebGPUBackend
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(44,1,.08,250)
  const sim=new Pit(),p=sim.p
  const {update,dozer,sun}=landscape(scene,sim),particles=grains(scene,renderer,sim,sun)
  const displayFeeds=cabCameras(renderer,scene,dozer,sun)
  const eye=dozer.userData.eye,look=new T.Euler(0,0,0,'YXZ')
  const aim=new T.Quaternion()
  const vehicleSelect=$('#vehicle'),modeVehicles=[sim.vehicle,null],moistureSelect=$('#wetness')
  for(const [index,{name}] of Object.entries(vehicles))vehicleSelect.add(new Option(name,index))
  const engine=new Engine()
  engine.enabled=false
  $('#api').textContent=gpu?'WebGPU':'WebGL 2'
  $('#backend').textContent=gl?'Автовыбор WebGPU':'Перезапустить в WebGL 2'
  $('#backend').onclick=()=>{location.search=gl?'':'?webgl'}
  const budget=new FrameBudget()
  let quality=economy,paused=false
  let frames=0,stamp=performance.now(),ms=0,steps=0,accum=0,prev=0,uiTime=0,effectTime=0
  function wakeView(){
    if(budget.idle){
      frames=ms=steps=effectTime=0
      stamp=performance.now()
      $('#fps').textContent='… FPS'
    }
    budget.wake()
  }
  let yaw=-1.98,elev=.37,zoom=1,view=0,drag,demo=0,elapsed=0
  const trialResult=$('#trial-result'),trialStatus=$('#trial-status'),trialData=$('#trial-data')
  let comparison=null
  function optics(){
    camera.fov=view===3?clamp(zoom*(camera.aspect<1?90:82),50,97):camera.aspect<.94?55:44
    camera.updateProjectionMatrix()
  }
  const resize=()=>{
    wakeView()
    camera.aspect=innerWidth/innerHeight
    optics()
    const {pixels}=quality
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt(pixels/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight,false)
    if(paused)renderer.render(scene,camera)
  }
  function applyQuality(){
    $('#quality').textContent=(quality===economy?'Графика · Экономная':'Графика · Высокая')+' · '+quality.fps+' FPS'
    resize()
  }
  $('#quality').onclick=()=>{quality=quality===economy?high:economy;applyQuality()}
  applyQuality();addEventListener('resize',resize)
  const keys=new Set()
  const setView=(next=(view+1)%4)=>{
    if(comparison)return
    if(!trialResult.hidden)closeTrial()
    wakeView()
    view=next
    yaw=[-1.98,-.31,-1.55,0][view];elev=[.37,.48,1.28,.25][view];zoom=1
    optics()
    $('#hud').classList.toggle('inside',view===3)
    $('#cab').setAttribute('aria-pressed',String(view===3))
  }
  canvas.onpointerdown=e=>{
    if(comparison)return
    wakeView()
    canvas.setPointerCapture(e.pointerId)
    drag=[e.clientX,e.clientY]
  }
  canvas.onlostpointercapture=()=>drag=null
  canvas.onpointermove=e=>{
    if(!drag)return
    yaw-=(e.clientX-drag[0])*.008
    const dy=(e.clientY-drag[1])*.006
    if(view===3){
      yaw=clamp(yaw,-2.36,2.36)
      elev=clamp(elev+dy,-.74,1.25)
    }else elev=clamp(elev+dy,.09,1.49)
    drag=[e.clientX,e.clientY]
  }
  canvas.onwheel=e=>{
    if(comparison)return
    wakeView()
    zoom=clamp(zoom+e.deltaY*.00082,view===3?.64:.5,view===3?1.21:2.4)
    if(view===3)optics()
  }
  function paint(){
    for(const button of document.querySelectorAll('[data-kind]'))button.classList.toggle('active',button.dataset.kind===sim.kind)
    moistureSelect.options[0].textContent=moistureSelect.value==='mixed'?
      'Смешанная · '+Math.round(sim.moisture*100)+'%':'Смешанная'
  }
  function reset(kind=sim.kind, construction=road.active){
    closeTrial()
    demo=0;elapsed=0;keys.clear()
    if(construction){
      sim.reset('earth',null,31,worldHeight,worldSpacing,worldSoil)
      p.x=yard.x
      p.z=yard.z
      p.y=sim.height(p.x,p.z)
      p.lift=p.target=.34
    }else{
      const trial=moistures[moistureSelect.value]
      if(trial)sim.resetTrial(kind,trial.wet)
      else sim.reset(kind)
    }
    paint()
    paintVehicle(construction)
    wakeView()
  }
  function paintVehicle(enabled){
    vehicleSelect.value=sim.vehicle
    const dimensions=enabled?'200 × 200 м · Сетка 5 / 20 см':`Испытательный участок · Сетка ${Math.round(sim.spacing*100)} см`
    $('#mode-details').textContent=dimensions+' · '+vehicles[sim.vehicle].name
  }
  function closeTrial(){
    if(comparison)demo=0
    comparison=null
    trialResult.hidden=true
  }
  function beginTrialGrid(spacing){
    const {wet,x,results}=comparison
    elapsed=0
    comparison.speed=0
    comparison.samples=0
    sim.resetTrial(sim.kind,wet,spacing)
    p.x=x
    p.y=sim.height(p.x,p.z)
    paintVehicle(false)
    trialStatus.textContent=`Проход ${results.length+1} из 2 · сетка ${Math.round(spacing*100)} см · цель ${trialSpeed.toFixed(2).replace('.',',')} м/с`
    demo=1
    wakeView()
  }
  $('#compare-grids').onclick=()=>{
    closeTrial();keys.clear();drag=null
    setView(1)
    const moisture=moistures[moistureSelect.value]??moistures[defaultMoisture[sim.kind]]
    comparison={wet:moisture.wet,x:vehicles[sim.vehicle].wheels?4:0,results:[]}
    trialResult.hidden=false
    trialData.hidden=true
    beginTrialGrid(D)
  }
  $('#close-trial').onclick=()=>{closeTrial();wakeView()}
  function constructionMode(enabled){
    $('#mode-title').textContent=enabled?'Свободная игра':'Испытание отвала'
    const mode=+enabled
    modeVehicles[mode]??=sim.vehicle
    sim.vehicle=modeVehicles[mode]
    paintVehicle(enabled)
    $('#world-position').hidden=!enabled
    $('#horizon').hidden=!enabled
    $('#rain').hidden=!enabled
    const surface=$('#road-surface')
    surface.hidden=!enabled
    if(!enabled){
      surface.open=false
      $('#surface-result').textContent=''
      road.showWorkGuide(false)
    }
    $('#materials').hidden=$('#demo').hidden=enabled
    $('#reset').hidden=enabled
    view=0;drag=null
    yaw=enabled?-.84:-1.98;elev=enabled?.43:.37;zoom=enabled?1.27:1
    reset(enabled?'earth':sim.kind,enabled)
  }
  const road=roadView(scene,sim,{
    clearControls:()=>keys.clear(),
    wake:wakeView,
    start:()=>constructionMode(true),
    exit:()=>{constructionMode(false);pause()}
  })
  const pause=()=>{
    paused=!paused;keys.clear();wakeView()
    $('#modal').hidden=!paused
    if(paused)engine.update(p,true)
    else if(engine.enabled)engine.start()
  }
  const toggle=()=>{wakeView();closeTrial();demo=0;p.target=p.target>.02?-.045:.49}
  const toggleRip=()=>{
    wakeView()
    closeTrial()
    demo=0
    const scarifier=vehicles[sim.vehicle].scarifier
    if(scarifier)p.rip=p.rip<(scarifier.minLift+scarifier.maxLift)/2?scarifier.maxLift:scarifier.minLift
    else p.ripTarget=p.ripTarget>.5?0:1
  }
  function sound(){
    wakeView()
    engine.enabled=!engine.enabled
    if(engine.enabled)engine.start()
    else engine.update(p,true)
    $('#waves').setAttribute('d',engine.enabled?'M16 8q5 4 0 8m3-11q8 7 0 14':'m17 10 5 5m0-5-5 5')
  }
  $('#audio').onclick=sound
  $('#info').onclick=()=>$('#stats').hidden=!$('#stats').hidden
  $('#camera').onclick=()=>setView()
  $('#cab').onclick=()=>{if(!vehicles[sim.vehicle].wheels)setView(view===3?0:3)}
  $('#pause').onclick=$('#back').onclick=$('#help').onclick=$('#guide').onclick=pause
  $('#reset').onclick=()=>reset()
  moistureSelect.onchange=()=>reset()
  $('#rain').onclick=()=>{
    sim.rainAt(p.x,p.z)
    wakeView()
  }
  const surfaceTools=$('#road-surface')
  surfaceTools.ontoggle=wakeView
  $('#surface-apply').onclick=()=>{
    const action=$('#surface-action').value
    const area=sim.surfaceWork(action)
    const unavailable={
      compact:'Слой уже плотный, остыл или закрыт наносами',
      gravel:'Нужно чистое уплотнённое основание',
      asphalt:'Нужен чистый уплотнённый слой щебня',
      mill:'Нужен открытый асфальт'
    }
    $('#surface-result').textContent=area>0?`Обработано ${area.toFixed(1).replace('.',',')} м²`:unavailable[action]
    wakeView()
  }
  $('#blade').onclick=toggle
  $('#ripper').onclick=toggleRip
  vehicleSelect.onchange=()=>{
    closeTrial()
    demo=0;keys.clear()
    sim.setVehicle(Number(vehicleSelect.value))
    modeVehicles[+road.active]=sim.vehicle
    paintVehicle(road.active)
    if(vehicles[sim.vehicle].wheels&&view===3)setView(0)
    wakeView()
  }
  $('#demo').onclick=()=>{
    if(comparison){closeTrial();return}
    if(demo){demo=0;return}
    reset()
    if(vehicles[sim.vehicle].wheels)p.x=4
    demo=1
  }
  for(const button of document.querySelectorAll('[data-kind]'))button.onclick=()=>reset(button.dataset.kind)
  paint()
  paintVehicle(false)
  for(const b of document.querySelectorAll('[data-key]')){
    b.onpointerdown=e=>{wakeView();closeTrial();demo=0;b.setPointerCapture(e.pointerId);keys.add(b.dataset.key)}
    b.onlostpointercapture=()=>keys.delete(b.dataset.key)
  }
  addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.repeat)return
    if(road.planning)return
    if(e.code==='Escape'||e.code==='KeyH'){pause();return}
    if(paused)return
    if(e.code==='Space'&&e.target!==vehicleSelect&&e.target!==moistureSelect&&
       e.target.id!=='compare-grids'&&e.target.id!=='close-trial'){
      e.preventDefault();toggle()
    }
    if(e.code==='KeyG'){e.preventDefault();toggleRip()}
    if(e.code==='KeyM')sound()
    if(e.code==='KeyT'&&!road.active)reset()
    if(e.code==='KeyC')setView()
    if(e.code==='KeyV'&&!vehicles[sim.vehicle].wheels)$('#cab').click()
    if(/^Key[WASDQEZXRFJUKIOP]$/.test(e.code)){wakeView();closeTrial();keys.add(e.code);demo=0}
  })
  addEventListener('keyup',e=>keys.delete(e.code))
  addEventListener('blur',()=>keys.clear())
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&!paused&&!road.planning)pause()})
  function physics(){
    if(demo){
      const t=elapsed+=dt
      const grader=Boolean(vehicles[sim.vehicle].wheels)
      p.target=t<2.1?(grader?-.06:-.04):t<4.2?(grader?.18:.33):.79
      const direction=t<.48?0:t<4.24?1:t<4.92?0:t<6.45?-1:0
      sim.step({gas:comparison?trialGas(p.speed,direction):direction,swivel:t>1.91&&t<2.61?1:0,
        lean:grader&&t>2.2&&t<3.4?1:0,shift:grader&&t>2.4&&t<3.6?1:0})
      if(comparison){
        if(direction>0){comparison.speed+=Math.max(0,p.speed);comparison.samples++}
        if(t>9.5){
          const {x,speed,samples,results}=comparison
          results.push(trialSample(sim,x,speed/samples))
          if(results.length===1)beginTrialGrid(.20)
          else{
            comparison=null;demo=0
            trialStatus.textContent='После подъёма отвала и оседания вала'
            trialData.hidden=false
            drawTrial($('#trial-profile'),$('#trial-values'),results,x)
          }
        }
      }else if(t>7.5)demo=0
    }else{
      const input=(a,b)=>+keys.has('Key'+a)-keys.has('Key'+b)
      sim.step({gas:input('W','S'),steer:input('A','D'),raise:input('E','Q'),swivel:input('Z','X'),
        tilt:input('R','F'),lean:input('J','K'),shift:input('U','I'),rip:input('P','O')})
    }
  }
  const target=new T.Vector3(),dir=new T.Vector3()
  function frame(now){
    const delta=clamp((now-prev)/1000,0,.1)
    prev=now
    if(paused||road.planning)return
    accum+=delta
    if(budget.sleeping){
      // Even at rest, asphalt cools. Never replay a backlog on wake.
      const ticks=Math.floor(accum/dt)
      sim.advanceIdle(ticks)
      accum-=ticks*dt
      return
    }
    const before=performance.now()
    while(accum>=dt){
      physics();steps++;accum-=dt
      budget.tick(sim,demo||keys.size||drag)
    }
    ms+=performance.now()-before
    const changed=sim.allDirty||sim.dirty.size>0
    road.update(now,changed)
    effectTime=Math.min(.1,effectTime+delta)
    if(!budget.draw(now,quality,changed||sim.finishDirty.size))return
    const grader=Boolean(vehicles[sim.vehicle].wheels)
    const inside=view===3&&!grader
    update(inside)
    road.showWorkGuide(road.active&&surfaceTools.open)
    if(!trialResult.hidden){
      const x=vehicles[sim.vehicle].wheels?4:0
      camera.position.set(x-8.6,5.5,8.0)
      camera.lookAt(x,.5,1.8)
    }else if(inside){
      eye.getWorldPosition(camera.position)
      eye.getWorldQuaternion(camera.quaternion)
      camera.quaternion.multiply(aim.setFromEuler(look.set(-elev,yaw,0,'YXZ')))
    }else{
      const framing=vehicles[sim.vehicle].camera
      const a=p.a+yaw,r=zoom*framing.distance*(view===2?1.336:1)*Math.max(1,1.05/camera.aspect)
      target.set(p.x+framing.z*Math.sin(p.a),p.y+framing.height,p.z+framing.z*Math.cos(p.a))
      dir.set(Math.sin(a)*Math.cos(elev),Math.sin(elev),Math.cos(a)*Math.cos(elev))
      camera.position.copy(target).addScaledVector(dir,r)
      const cam=camera.position
      cam.y=Math.max(cam.y,sim.height(cam.x,cam.z)+.49)
      camera.lookAt(target)
    }
    particles(effectTime,camera)
    effectTime=0
    displayFeeds(inside,now,quality.feedMs)
    renderer.render(scene,camera)
    if(!$('#loading').hidden){$('#loading').hidden=true;stamp=now}
    engine.update({v:p.speed,rpm:p.rpm,load:p.load,slip:p.slip,
      bucketMode:'idle',type:sim.vehicle,working:p.lift<.03||(grader?(p.rip||0)<-.12:p.rip>.5)},false)
    frames++
    if(budget.sleeping||now-stamp>=650){
      $('#fps').textContent=budget.sleeping?'0 FPS · простой':Math.round(1000*frames/(now-stamp))+' FPS'
      $('#stats').innerHTML='Физика CPU · '+(ms/Math.max(steps,1)).toFixed(2)+' мс/шаг<br>Частицы · '+(gpu?'GPU':'CPU')+' · до 4 096<br>Активных ячеек · '+(sim.active.length+(sim.detail?.fine.active.length??0))
      frames=ms=steps=0;stamp=now
    }
    if(budget.sleeping||now-uiTime>70){
      uiTime=now
      $('#volume').textContent=p.moved.toFixed(2).replace('.',',')
      $('#slip').textContent=Math.round(100*p.slip)+'%'
      $('.bar i').style.width=(100*p.slip)+'%'
      const grader=Boolean(vehicles[sim.vehicle].wheels)
      $('#load').textContent=Math.round(100*clamp(p.load/14,0,1))+'%'
      $('#heap').textContent=p.heap.toFixed(1).replace('.',',')
      $('#trench').textContent=Math.round(p.trench*100)
      $('#grade').textContent=Math.round(p.grade*100)
      $('#angle').textContent=Math.round(p.angle*180/Math.PI)+'° · '+Math.round(Math.tan(p.tip)*100)+'%'+(
        grader?` · сдвиг ${Math.round((p.shift||0)*100)} см · lean ${Math.round((p.lean||0)*180/Math.PI)}°`:'')
      $('#height').textContent=Math.round(p.lift*100)+' см'+(
        grader?` · рыхлитель ${Math.round(-(p.rip||0)*100)} см`:'')
      $('#blade span').textContent=p.target>.02?'Опустить отвал':'Поднять отвал'
      $('#ripper span').textContent=grader
        ?(p.rip<-.12?'Поднять рыхлитель':'Опустить рыхлитель')
        :(p.ripTarget>.5?'Поднять рыхлитель':'Опустить рыхлитель')
      $('#demo span').textContent=demo?'Остановить':'Пробный проход'
      if(road.active){
        const grid=sim.detail?.fine??sim,i=grid.index(p.x,p.z)
        const paving=grid.pavement.surface(i)
        const name=paving===asphaltSurface?'Асфальт':paving===gravelSurface?'Щебень':soils[soilKinds[grid.surfaceType(i)]].name
        const edge=grid.edgePose(),j=grid.index(edge.x,edge.z)
        const exposed=grid.pavement.surface(j)
        const layer=exposed===asphaltSurface?'Асфальт':exposed===gravelSurface?'Щебень':
          grid.fill[j]>.002||exposed?'Насыпь · '+soils[soilKinds[grid.surfaceType(j)]].name:grid.bed(j).name
        $('#horizon').textContent='Под ножом · '+layer
        $('#world-position').textContent=`${name} · ${Math.round(grid.wet[i]*100)}% · X ${Math.round(p.x)} м · Z ${Math.round(p.z)} м`
      }
      $('#note').textContent=demo?(elapsed<2.1?'01  /  Срез грунта':elapsed<4.2?'02  /  Отвод в сторону':'03  /  Подъём и отход'):
        p.jack>.025?'Нож упёрся · Уменьшите заглубление или разрыхлите грунт':
        p.heap>4.6?'Вал полон · Поднимите или разгрузите отвал':
        (grader?p.rip<-.12:p.rip>.5)&&p.slip>.55?'Рыхлитель · Снизьте ход или приподнимите стойки':
        p.slip>.72?'Пробуксовка · Приподнимите отвал':Math.max(Math.abs(p.x),Math.abs(p.z))>=sim.driveLimit-.08?'Граница карты':''
    }
  }
  await renderer.setAnimationLoop(frame)
}
start().catch(e=>{console.error(e);$('#loading').textContent='Ошибка запуска · '+e.message})

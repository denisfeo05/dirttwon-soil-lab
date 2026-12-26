import {clamp} from './soil.js'

export const trialSpeed=1.05
const near=4,far=-5,samples=91

export function trialGas(speed,direction){
  if(!direction)return 0
  const desired=direction>0?trialSpeed:.85
  return direction*clamp(.24+(desired-direction*speed)*.92,.025,1)
}

export function trialSample(sim,x,speed){
  const profile=Array.from({length:samples},(_,i)=>sim.height(x,near+(far-near)*i/(samples-1)))
  return {spacing:sim.spacing,speed,profile,cut:sim.p.moved,balance:sim.volume()-sim.initial}
}

export function drawTrial(canvas,rows,results,cutX){
  const labels=['5 см','20 см'],colors=['#ffc137','#63d8eb']
  const number=(x,digits)=>x.toFixed(digits).replace('.',',')
  rows.replaceChildren(...results.map(({cut,speed,balance},i)=>{
    const row=document.createElement('tr')
    const label=document.createElement('th')
    label.scope='row';label.style.color=colors[i];label.textContent=labels[i]
    row.append(label)
    for(const value of [number(cut,2),number(speed,2),number(Math.abs(balance)<.000005?0:balance,5)]){
      row.insertCell().textContent=value
    }
    return row
  }))

  const ctx=canvas.getContext('2d'),{width,height}=canvas
  const values=results.flatMap(result=>result.profile)
  const low=Math.min(-.20,Math.floor(Math.min(...values)*4)/4),high=Math.ceil(Math.max(.5,...values)*4)/4
  const left=64,right=width-36,top=46,bottom=height-40
  const hz=y=>bottom-(y-low)*(bottom-top)/(high-low)
  ctx.clearRect(0,0,width,height)
  ctx.font='23px Roboto, sans-serif'
  ctx.fillStyle='#d9e3e7'
  ctx.fillText(`Профиль вдоль прохода · X ${cutX} м`,left,25)
  ctx.font='20px Roboto, sans-serif'
  ctx.strokeStyle='#ffffff30'
  for(let i=0;i<5;i++){
    const level=low+(high-low)*i/4,y=hz(level)
    ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);ctx.stroke()
    ctx.fillText(number(level,1),2,y+7)
  }
  ctx.fillText(`Z ${near} м`,left,bottom+30)
  ctx.textAlign='right';ctx.fillText(`${far} м`,right,bottom+30);ctx.textAlign='left'
  for(const [i,result] of results.entries()){
    ctx.strokeStyle=colors[i];ctx.lineWidth=3
    ctx.beginPath()
    result.profile.forEach((value,k)=>{
      const x=left+(right-left)*k/(samples-1),y=hz(value)
      if(k)ctx.lineTo(x,y)
      else ctx.moveTo(x,y)
    })
    ctx.stroke()
  }
}

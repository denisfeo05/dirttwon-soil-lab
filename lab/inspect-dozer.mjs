import {chromium} from 'playwright'
import {mkdir} from 'node:fs/promises'

const out='/tmp/dozer-inspect'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1600,height:1000}})
page.on('pageerror',err=>console.error('PAGE',err))
await page.goto('http://localhost:5173/lab/index.html',{waitUntil:'networkidle'})
await page.waitForSelector('#loading',{state:'hidden',timeout:20000})
await page.addStyleTag({content:'#hud,#modal,#loading{display:none!important}'})
await page.waitForTimeout(500)

const canvas=page.locator('#scene')
const box=await canvas.boundingBox()
const cx=box.x+box.width/2, cy=box.y+box.height/2

async function zoom(delta,steps=1){
  for(let i=0;i<steps;i++){
    await page.mouse.move(cx,cy)
    await page.mouse.wheel(0,delta)
    await page.waitForTimeout(50)
  }
}
async function orbit(dx,dy){
  await page.mouse.move(cx,cy)
  await page.mouse.down()
  await page.mouse.move(cx+dx,cy+dy,{steps:16})
  await page.mouse.up()
  await page.waitForTimeout(150)
}
async function shot(name){
  await page.addStyleTag({content:'#hud,#modal,#loading{display:none!important}'})
  await page.screenshot({path:`${out}/${name}.png`})
  console.log('saved',name)
}

await shot('01-default')
await zoom(-500,7)
await shot('02-close')
await orbit(520,30)
await shot('03-front-left')
await orbit(480,10)
await shot('04-front')
await orbit(500,-20)
await shot('05-right')
await orbit(520,40)
await shot('06-rear')
await orbit(500,-10)
await shot('07-left')
await zoom(-400,3)
await shot('08-left-close')
await orbit(-180,90)
await shot('09-track')
await orbit(80,-140)
await shot('10-cab')
await orbit(260,40)
await shot('11-blade')
await page.keyboard.press('Space')
await page.waitForTimeout(700)
await shot('12-blade-down')
await browser.close()
console.log('done',out)

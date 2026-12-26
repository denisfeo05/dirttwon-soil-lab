// Metres in chassis coordinates. +Z points aft, positive travel is forward.
export const gauge=1.21,shoeCount=54,teeth=15,grouserZ=.022
const tau=2*Math.PI
const centres=[[-1.69,.564],[1,1.405],[1.72,.564]]
// Sample the unloaded spans by arc length. Their slope is tangent at both ends.
function span([z,y],[b,c],sag){
  const n=64,points=[]
  let length=0
  for(let i=0;i<=n;i++){
    const t=i/n,u=z+(b-z)*t,v=y+(c-y)*t-sag*Math.sin(Math.PI*t)**2
    if(i)length+=Math.hypot(u-points[i-1].z,v-points[i-1].y)
    points.push({z:u,y:v,length,angle:-Math.atan2(c-y-sag*Math.PI*Math.sin(tau*t),b-z)})
  }
  return {points,length,angle:points[0].angle}
}
const spans=centres.map((a,i)=>span(a,centres[(i+1)%3],[.045,.012,0][i]))
export const pitch=spans.reduce((sum,l)=>sum+l.length,0)/(shoeCount-teeth)
export const radius=pitch*teeth/tau
const loop=shoeCount*pitch
let start=0
for(const [i,l] of spans.entries()){
  l.start=start
  start+=l.length+radius*((spans[(i+1)%3].angle-l.angle+tau)%tau)
}
export const drivePhase=(spans[0].start+spans[0].length)/radius-spans[0].angle
export function trackPose(distance,out){
  const t=((distance%loop)+loop)%loop
  const l=t<spans[1].start?spans[0]:t<spans[2].start?spans[1]:spans[2]
  const u=t-l.start,points=l.points
  let z,y,a
  if(u>=l.length){
    const end=points.at(-1)
    z=end.z;y=end.y;a=l.angle+(u-l.length)/radius
  }else{
    let j=Math.min(points.length-2,Math.floor(u/l.length*(points.length-1)))
    while(points[j].length>u)j--
    while(points[j+1].length<u)j++
    const p=points[j],q=points[j+1],f=(u-p.length)/(q.length-p.length)
    z=p.z+(q.z-p.z)*f;y=p.y+(q.y-p.y)*f;a=p.angle+(q.angle-p.angle)*f
  }
  const normal=u>=l.length?a:l.angle
  out.y=y+radius*Math.cos(normal)
  out.z=z+radius*Math.sin(normal)
  out.angle=a
  return out
}
export {centres}
export const beltTravel=(distance,heading,side)=>distance+side*heading*gauge
const bottomOrigin=spans[2].start+centres[2][0]-grouserZ
export const shoePhase=(v,travel)=>(v+travel+bottomOrigin)/pitch
export const shoePressure=(v,travel)=>.5+.5*Math.cos(shoePhase(v,travel)*tau)

// The rigid U-frame rotates about the rear trunnions. The head carries
// an independent angle/tilt joint. Heights refer to the centre of the knife.
export const pivotY=.61,pivotZ=.812,armLength=3.48,jointHeight=.56
export const lipOffset=1.17,knifeZ=.175,maxYaw=.46,maxTip=.13
export const frameAngle=lift=>Math.asin((lift+jointHeight-pivotY)/armLength)
export const reach=lift=>armLength*Math.cos(frameAngle(lift))-pivotZ
export function bladePose(p){
  // Transform the centre point and the unit vector along the edge through
  // the head and chassis (YXZ). Project onto the horizontal soil grid.
  const {sin,cos}=Math
  const ca=cos(p.angle),sa=sin(p.angle),ct=cos(p.tip),st=sin(p.tip)
  const cr=cos(p.roll),sr=sin(p.roll),cp=cos(p.pitch),sp=sin(p.pitch)
  const x=jointHeight*st*ca-lipOffset*sa,y=p.lift+jointHeight*(1-ct)
  const z=-reach(p.lift)-jointHeight*st*sa-lipOffset*ca
  const right=cr*x-sr*y,up=sr*x+cr*y,back=sp*up+cp*z
  const dx=cr*ct*ca-sr*st,dy=sr*ct*ca+cr*st,dz=sp*dy-cp*ct*sa
  const span=Math.hypot(dx,dz)
  return {
    x:p.x+right*cos(p.a)+back*sin(p.a),
    z:p.z-right*sin(p.a)+back*cos(p.a),
    base:p.y+cp*up-sp*z,
    angle:p.a+Math.atan2(-dz,dx),span,slope:(cp*dy+sp*ct*sa)/span
  }
}

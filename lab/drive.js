// Longitudinal and yaw dynamics in SI units. Each belt (or the locked grader
// tandem) settles where engine force meets the shear strength of the ground.
export const gravity=9.81
// Newtons of draft per unit of the blade solver's resistance.
export const draftForce=18000
const slowest=.25
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h))

// Janosi–Hanamoto shear curve averaged over a contact of the given length.
export function shearShare(slip,length,shearK){
  const j=Math.abs(slip)*length/shearK
  if(j<1e-6)return 0
  return Math.sign(slip)*(1-(1-Math.exp(-j))/j)
}
export function slipRatio(belt,ground){
  return clamp((belt-ground)/Math.max(Math.abs(belt),Math.abs(ground),slowest),-1,1)
}
// The governor holds the commanded speed until torque or power runs out.
export function engineForce(belt,command,{stall,power,governor}){
  const limit=belt*command>0?Math.min(stall,power/Math.max(Math.abs(belt),.01)):stall
  const force=governor*(command-belt)
  return force*belt<0?clamp(force,-stall,stall):clamp(force,-limit,limit)
}
// Engine force falls with belt speed while ground thrust rises, so there is
// one crossing. The belt has little inertia and is solved without a time step.
export function solveBelt(ground,command,engine,soil){
  let low=Math.min(ground,command,0)-1,high=Math.max(ground,command,0)+1
  for(let n=0;n<26;n++){
    const belt=(low+high)/2
    const thrust=soil.capacity*shearShare(slipRatio(belt,ground),soil.length,soil.shearK)
    if(engineForce(belt,command,engine)>thrust)low=belt
    else high=belt
  }
  const belt=(low+high)/2,slip=slipRatio(belt,ground)
  return {belt,slip,force:soil.capacity*shearShare(slip,soil.length,soil.shearK)}
}
// Resistance opposes motion and can stop the machine, but never reverse it.
export function resist(speed,force,mass,dt){
  return Math.sign(speed)*Math.max(0,Math.abs(speed)-force*dt/mass)+0
}
// Sideways creep of a rolling contact, growing sharply near the friction limit.
export function creep(force,capacity,compliance){
  const used=Math.min(.92,Math.abs(force)/Math.max(capacity,1))
  return Math.sign(force)*Math.min(.5,compliance*used/(1-used))
}

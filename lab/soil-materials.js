const lerp=(a,b,t)=>a+(b-a)*t
export const moistures={
  dry:{name:'Сухой',wet:.10},
  damp:{name:'Влажный',wet:.45},
  wet:{name:'Мокрый',wet:.88}
}
export const defaultMoisture={earth:'damp',sand:'dry',clay:'wet'}
// Keyframes: dry / damp / wet. slope is rise/run, hold is extra native face height.
// cohesion (Pa), friction (tan of the angle) and shearK (m) set traction.
// Game calibration in SI: Bekker kc [Pa·m^(1-n)], kPhi [Pa/m^n], unitWeight [N/m³].
export const soils={
  earth:{
    name:'Суглинок',
    dry:{slope:.62,bulk:1.22,strength:.92,shear:1.05,flow:.30,pace:2,hold:.22,stick:.18,rut:.030,packRate:.62,packSlope:.16,cohesion:16000,friction:0.54,shearK:0.09,kc:160000,kPhi:1450000,sinkExponent:1.02,unitWeight:17800},
    damp:{slope:.78,bulk:1.25,strength:1,shear:.86,flow:.24,pace:2,hold:.40,stick:.38,rut:.027,packRate:.69,packSlope:.18,cohesion:14000,friction:0.53,shearK:0.08,kc:190000,kPhi:1720000,sinkExponent:1.04,unitWeight:18300},
    wet:{slope:.50,bulk:1.28,strength:.82,shear:.70,flow:.16,pace:2,hold:.28,stick:.64,rut:.034,packRate:.74,packSlope:.10,cohesion:8000,friction:0.37,shearK:0.12,kc:95000,kPhi:810000,sinkExponent:1.02,unitWeight:18800}
  },
  sand:{
    name:'Песок',
    dry:{slope:.67,bulk:1.12,strength:.62,shear:1.55,flow:.42,pace:1,hold:.012,stick:.05,rut:.040,packRate:.55,packSlope:.14,cohesion:1000,friction:0.62,shearK:0.11,kc:14000,kPhi:1760000,sinkExponent:1.1,unitWeight:15800},
    damp:{slope:.90,bulk:1.08,strength:.76,shear:1.18,flow:.26,pace:2,hold:.22,stick:.26,rut:.032,packRate:.60,packSlope:.16,cohesion:3000,friction:0.62,shearK:0.09,kc:24000,kPhi:2100000,sinkExponent:1.08,unitWeight:16600},
    wet:{slope:.40,bulk:1.10,strength:.48,shear:1.72,flow:.50,pace:1,hold:.010,stick:.12,rut:.046,packRate:.50,packSlope:.08,cohesion:1000,friction:0.42,shearK:0.14,kc:9000,kPhi:1230000,sinkExponent:1.08,unitWeight:17400}
  },
  clay:{
    name:'Глина',
    dry:{slope:.84,bulk:1.24,strength:1.72,shear:.50,flow:.10,pace:3,hold:.95,stick:.42,rut:.018,packRate:.58,packSlope:.08,cohesion:27000,friction:0.34,shearK:0.06,kc:255000,kPhi:1850000,sinkExponent:0.95,unitWeight:17100},
    damp:{slope:.62,bulk:1.32,strength:1.38,shear:.54,flow:.11,pace:2,hold:1.15,stick:.88,rut:.022,packRate:.76,packSlope:.05,cohesion:20000,friction:0.24,shearK:0.08,kc:205000,kPhi:1310000,sinkExponent:0.97,unitWeight:17900},
    wet:{slope:.27,bulk:1.36,strength:1.08,shear:.58,flow:.12,pace:2,hold:.72,stick:1.18,rut:.026,packRate:.82,packSlope:.03,cohesion:14000,friction:0.21,shearK:0.12,kc:145000,kPhi:690000,sinkExponent:1.03,unitWeight:19100}
  }
}
const fields=['slope','bulk','strength','shear','flow','hold','stick','rut','packRate','packSlope','cohesion','friction','shearK','kc','kPhi','sinkExponent','unitWeight']
const dry=moistures.dry.wet,damp=moistures.damp.wet,soak=moistures.wet.wet
function curve(a,b,c){
  return w=>w<=dry?a:w<=damp?lerp(a,b,(w-dry)/(damp-dry)):
    w<=soak?lerp(b,c,(w-damp)/(soak-damp)):c
}
const curves={}
for(const [kind,soil] of Object.entries(soils)){
  curves[kind]={}
  for(const key of fields)curves[kind][key]=curve(soil.dry[key],soil.damp[key],soil.wet[key])
}
export function resolve(kind,wet){
  const soil=soils[kind],w=Math.max(0,Math.min(1,wet))
  const pace=(w-dry)/(damp-dry)<.5?soil.dry.pace:(w-damp)/(soak-damp)<.5?soil.damp.pace:soil.wet.pace
  const mat={name:soil.name,wet:w,pace}
  for(const key of fields)mat[key]=curves[kind][key](w)
  return mat
}

export const soilKinds=Object.keys(soils)
export const soilIds=Object.fromEntries(soilKinds.map((kind,id)=>[kind,id]))
export const minReposeSlope=Math.fround(Math.min(...soilKinds.flatMap(kind=>
  ['dry','damp','wet'].map(wet=>soils[kind][wet].slope))))
// Small shared tables keep the exact piecewise curves out of per-cell state.
export const lookup=Object.fromEntries(fields.map(key=>[key,soilKinds.map(kind=>curves[kind][key])]))

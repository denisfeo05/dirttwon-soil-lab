import {soilIds} from './soil-materials.js'

// Horizons in bank metres below the original surface. Loose fill and plastic
// settlement never change the depth of a cut into the parent material.
const {earth,sand,clay}=soilIds
const profiles=[
  [[.045,earth,'Дёрн',1.22],[.23,earth,'Плодородный слой',.79],[.54,earth,'Суглинок',1],
   [.91,sand,'Песчаная прослойка',1],[1.53,clay,'Плотная глина',1.19]],
  [[.69,sand,'Карьерный песок',1],[1.12,earth,'Суглинок',1.07],[1.82,clay,'Глина',1.12]],
  [[.48,clay,'Глина',1],[.81,sand,'Песчаная прослойка',1],[1.62,clay,'Плотная глина',1.22]]
]
export const stony={bottom:Infinity,type:earth,name:'Каменистое основание',strength:2.45}
for(const beds of profiles){
  for(const [i,[bottom,type,name,strength]] of beds.entries())beds[i]={bottom,type,name,strength}
  beds.push(stony)
}
export const topsoil=profiles[earth][1]

export class Strata{
  constructor(size){
    this.parent=new Uint8Array(size)
    this.scale=new Float32Array(size)
    this.rubble=new Float32Array(size)
  }
  seed(i,x,z,type){
    this.parent[i]=type
    this.scale[i]=1+.19*Math.sin(.28*x+.16*z)+.12*Math.cos(.41*z-.08*x)
  }
  bed(i,depth){
    const beds=profiles[this.parent[i]]
    for(const bed of beds)if(depth<bed.bottom*this.scale[i])return bed
    return stony
  }
  // Integrate every crossed layer, including a cut that begins in loose fill.
  excavate(sim,i,cut,total){
    let depth=Math.max(0,sim.datum[i]-sim.native[i])
    const end=depth+cut
    for(const bed of profiles[this.parent[i]]){
      const bottom=Math.min(end,bed.bottom*this.scale[i])
      if(bottom<=depth)continue
      const share=(bottom-depth)/total
      if(bed.type===sand)sim.parcelSand+=share
      if(bed.type===clay)sim.parcelClay+=share
      if(bed===stony)sim.parcelRock+=share
      depth=bottom
      if(depth>=end)break
    }
    sim.soilType[i]=this.bed(i,end).type
  }
}

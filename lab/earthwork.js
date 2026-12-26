// Forces between tools and ground, in SI units and per metre of tool width.
export const unitWeight=17000
const looseWeight=13500
// Worn cutting edge: width of the flat that has to be pressed into the soil.
const edgeFlat=.03

// Rankine passive wedge ahead of the edge. Cohesion grows with depth, soil
// weight with its square, and the windrow on top adds a surcharge.
export function cuttingForce(depth,surcharge,cohesion,friction){
  if(depth<=0)return 0
  const root=Math.sqrt(1+friction*friction)+friction
  return 2*cohesion*depth*root+(.5*unitWeight*depth*depth+looseWeight*surcharge*depth)*root*root
}
// Dragging loose soil along the ground and up the moldboard, per square metre.
export const windrowDrag=(height,friction)=>looseWeight*height*(.45+friction*1.45)

// Vertical force needed to push the edge down. A moving edge is drawn in by
// its rake, so it needs less than half of the static force.
export function edgeForce(depth,cohesion,friction,moving){
  if(depth<=0)return 0
  const seat=Math.min(1,depth/.004)
  const force=seat*edgeFlat*(9*cohesion+unitWeight*depth*(8+30*friction))+3.5*cohesion*depth
  return force*(1-.55*moving)
}

// Bekker's pressure–sinkage equation, inverted for the loaded footprint.
export function bekkerSinkage(pressure,width,kc,kPhi,n,pack){
  const support=(kc/width+kPhi)*(1+2.35*pack)
  return Math.min(.15,(Math.max(0,pressure)/support)**(1/n))
}

export const bearingLayer=.32

// Only driven-over ground allocates settlement storage. Stock in the cell
// stays unchanged; the compacted bearing layer occupies less space.
export class Settlement {
  constructor(grid){
    this.grid=grid
    this.pitch=Math.ceil(grid/32)
    this.tiles=new Array(this.pitch**2)
    this.count=0
  }
  key(i){
    return (((i/this.grid)|0)>>5)*this.pitch+((i%this.grid)>>5)
  }
  offset(i){
    return ((((i/this.grid)|0)&31)<<5)+((i%this.grid)&31)
  }
  get(i){
    if(!this.count)return 0
    return this.tiles[this.key(i)]?.[this.offset(i)]??0
  }
  set(i,value){
    const key=this.key(i)
    let tile=this.tiles[key]
    if(!tile){
      if(value===0)return
      this.tiles[key]=tile=new Float32Array(1024)
      this.count++
    }
    tile[this.offset(i)]=value
  }
}

// Apparent cohesion of the exposed bank is weaker than its cutting strength.
// The Rankine critical height uses the local unit weight and friction angle.
export function faceHeight(cohesion,friction,hold,scar,weight=unitWeight){
  const intact=.06+.36*hold*hold+.14*scar
  return 4*cohesion*intact*(Math.hypot(1,friction)+friction)/weight
}

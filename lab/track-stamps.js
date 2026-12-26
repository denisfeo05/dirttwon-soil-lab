import {pitch} from '../src/dozer-geometry.js'

const turn=2*Math.PI
const directions=255
const tileSide=32

export function trackHeading(angle){
  const turns=angle/turn
  return 1+Math.round((turns-Math.floor(turns))*directions)%directions
}

// Pack one heading and the contact phase at the stamped sample into two bytes.
// Allocate the tiles only where a track has actually touched the ground.
export class TrackStamps {
  constructor(grid){
    this.grid=grid
    this.tilesAcross=Math.ceil(grid/tileSide)
    this.tiles=[]
  }
  get(i){
    const row=(i/this.grid)|0,col=i%this.grid
    const tile=this.tiles[(row>>5)*this.tilesAcross+(col>>5)]
    return tile?.[((row&31)<<5)+(col&31)]??0
  }
  set(i,heading,phase,overwrite=true){
    const row=(i/this.grid)|0,col=i%this.grid
    const key=(row>>5)*this.tilesAcross+(col>>5)
    let tile=this.tiles[key]
    if(!tile){
      if(!heading)return
      tile=this.tiles[key]=new Uint16Array(tileSide**2)
    }
    const offset=((row&31)<<5)+(col&31)
    if(!overwrite&&tile[offset])return
    const cycle=Math.round((phase-Math.floor(phase))*256)&255
    tile[offset]=(heading<<8)|cycle
  }
}

// Convert a contact phase to the phase at the tile origin. Interpolating a
// unit-circle pair avoids the seam between the last and first tooth of a cycle.
export function trackFrame(stamp,x,z,out){
  if(!stamp){
    out[0]=out[1]=out[2]=out[3]=0
    return
  }
  const angle=((stamp>>8)-1)*turn/directions
  const dx=Math.sin(angle),dz=Math.cos(angle)
  const phase=turn*((stamp&255)/256+(x*dx+z*dz)/pitch)
  out[0]=dx;out[1]=dz;out[2]=Math.cos(phase);out[3]=Math.sin(phase)
}

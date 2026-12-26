// Covered cells live in sparse 32 × 32 tiles. Thickness stocks are in metres
// at full density; packing changes height without changing the amount laid.
const side=32, cells=side*side
export const gravelDepth=.15, asphaltDepth=.08
export const basePacking=.85, gravelPacking=.85, asphaltPacking=.90
const gravelSwell=.14, asphaltSwell=.08, coolingTime=55
export const gravelSurface=1, asphaltSurface=2, spoilSurface=3
const gravelExpansion=pack=>1+gravelSwell*(1-pack)
const asphaltExpansion=pack=>1+asphaltSwell*(1-pack)

export class Pavement {
  constructor(size){
    this.size=size
    this.tilesAcross=Math.ceil(size/side)
    this.tiles=new Map()
    this.clock=0
  }

  tile(i,create=false){
    if(!create&&!this.tiles.size)return
    const row=(i/this.size)|0,col=i%this.size
    const key=(row>>5)*this.tilesAcross+(col>>5)
    let tile=this.tiles.get(key)
    if(!tile&&create){
      tile={
        gravel:new Float64Array(cells), gravelPack:new Float32Array(cells),
        asphalt:new Float64Array(cells), asphaltPack:new Float32Array(cells),
        hotUntil:new Float32Array(cells), cover:null
      }
      this.tiles.set(key,tile)
    }
    return tile
  }

  slot(i){return (((i/this.size)|0)&31)*side+((i%this.size)&31)}

  // Transfer dense stock, not expanded thickness, across a change of grid.
  readStock(i,out,offset=0){
    const t=this.tile(i),k=this.slot(i)
    if(!t){out.fill(0,offset,offset+9);return}
    out[offset]=t.gravel[k]
    out[offset+1]=t.gravel[k]*t.gravelPack[k]
    out[offset+2]=t.asphalt[k]
    out[offset+3]=t.asphalt[k]*t.asphaltPack[k]
    out[offset+4]=t.hotUntil[k]
    const cover=t.cover,spoil=cover?.spoil[k]??0
    out[offset+5]=cover?.stones[k]??0
    out[offset+6]=spoil
    out[offset+7]=spoil*(cover?.sand[k]??0)
    out[offset+8]=spoil*(cover?.clay[k]??0)
  }
  writeStock(i,stock,o=0){
    const g=stock[o],a=stock[o+2],stones=stock[o+5],soil=stock[o+6]
    const t=this.tile(i,g+a+stones+soil>0)
    if(!t)return
    const k=this.slot(i)
    t.gravel[k]=g;t.gravelPack[k]=g?stock[o+1]/g:0
    t.asphalt[k]=a;t.asphaltPack[k]=a?stock[o+3]/a:0
    t.hotUntil[k]=stock[o+4]
    if(!t.cover&&!stones&&!soil)return
    const cover=this.cover(t)
    cover.stones[k]=stones;cover.spoil[k]=soil
    cover.sand[k]=soil?stock[o+7]/soil:0
    cover.clay[k]=soil?stock[o+8]/soil:0
  }
  cover(t){
    return t.cover??={
      stones:new Float64Array(cells),spoil:new Float64Array(cells),
      sand:new Float32Array(cells),clay:new Float32Array(cells)
    }
  }

  surface(i){
    const t=this.tile(i)
    if(!t)return 0
    const k=this.slot(i)
    return t.cover?.spoil[k]>0?spoilSurface:t.cover?.stones[k]>0?gravelSurface:
      t.asphalt[k]>0?asphaltSurface:t.gravel[k]>0?gravelSurface:0
  }

  height(i){
    const t=this.tile(i)
    if(!t)return 0
    const k=this.slot(i)
    return t.gravel[k]*gravelExpansion(t.gravelPack[k])+t.asphalt[k]*asphaltExpansion(t.asphaltPack[k])+
      (t.cover?.stones[k]??0)*gravelExpansion(0)+(t.cover?.spoil[k]??0)
  }

  section(i){
    const t=this.tile(i)
    if(!t)return {gravel:0,gravelPack:0,asphalt:0,asphaltPack:0,cover:0}
    const k=this.slot(i)
    return {
      gravel:t.gravel[k]*gravelExpansion(t.gravelPack[k]),gravelPack:t.gravelPack[k],
      asphalt:t.asphalt[k]*asphaltExpansion(t.asphaltPack[k]),asphaltPack:t.asphaltPack[k],
      cover:(t.cover?.stones[k]??0)*gravelExpansion(0)+(t.cover?.spoil[k]??0)
    }
  }

  mobile(i){
    const t=this.tile(i)
    if(!t)return 0
    const k=this.slot(i)
    if(t.cover?.spoil[k]>0)return t.cover.spoil[k]
    if(t.cover?.stones[k]>0)return t.cover.stones[k]*gravelExpansion(0)
    return t.asphalt[k]>0?0:t.gravel[k]*gravelExpansion(t.gravelPack[k])
  }
  gravelPackAt(i){
    const t=this.tile(i),k=this.slot(i)
    return t.cover?.stones[k]>0?0:t.gravelPack[k]
  }
  spoilMix(i){
    const t=this.tile(i),k=this.slot(i)
    return {sand:t.cover.sand[k],clay:t.cover.clay[k]}
  }

  lay(i,layer){
    const existing=this.tile(i),k=this.slot(i)
    if(layer==='gravel'){
      if(existing&&(existing.asphalt[k]>0||existing.cover?.spoil[k]>.001||existing.gravel[k]>=gravelDepth))return false
      const t=existing??this.tile(i,true)
      t.gravelPack[k]*=t.gravel[k]/gravelDepth
      t.gravel[k]=gravelDepth
      return true
    }
    if(!existing||existing.gravel[k]*gravelExpansion(existing.gravelPack[k])<gravelDepth||
      existing.gravelPack[k]<gravelPacking||existing.cover?.spoil[k]>.001||existing.cover?.stones[k]>.001||
      existing.asphalt[k]>=asphaltDepth)return false
    existing.asphaltPack[k]*=existing.asphalt[k]/asphaltDepth
    existing.asphalt[k]=asphaltDepth
    existing.hotUntil[k]=this.clock+coolingTime
    return true
  }

  compact(i,amount){
    const t=this.tile(i)
    if(!t)return false
    const k=this.slot(i)
    if(t.cover?.spoil[k]>0||t.cover?.stones[k]>0)return false
    if(t.asphalt[k]>0){
      if(t.hotUntil[k]<=this.clock||t.asphaltPack[k]>=1)return false
      t.asphaltPack[k]=Math.min(1,t.asphaltPack[k]+amount)
      return true
    }
    if(t.gravel[k]<=0||t.gravelPack[k]>=1)return false
    t.gravelPack[k]=Math.min(1,t.gravelPack[k]+amount)
    return true
  }

  mill(i){
    const t=this.tile(i)
    if(!t)return false
    const k=this.slot(i)
    if(t.asphalt[k]<=0||t.cover?.spoil[k]>0||t.cover?.stones[k]>0)return false
    t.asphalt[k]=t.asphaltPack[k]=t.hotUntil[k]=0
    return true
  }

  // Return the excavated road material and the depth still available to the
  // earth solvers. A blade or wheel reaches earth only after the cover is gone.
  cut(i,depth){
    const t=this.tile(i)
    if(!t)return null
    const k=this.slot(i),top=t.cover
    let spoil=0,cover=0
    if(top){
      spoil=Math.min(depth,top.spoil[k])
      top.spoil[k]-=spoil
      depth-=spoil
      cover=Math.min(depth/gravelExpansion(0),top.stones[k])
      top.stones[k]-=cover
      depth=Math.max(0,depth-cover*gravelExpansion(0))
    }
    const sand=top?.sand[k]??0,clay=top?.clay[k]??0
    if(t.asphalt[k]>0)return {depth:0,gravel:cover,spoil,sand,clay}
    const expansion=gravelExpansion(t.gravelPack[k])
    const gravel=Math.min(depth/expansion,t.gravel[k])
    t.gravel[k]-=gravel
    if(t.gravel[k]===0)t.gravelPack[k]=0
    return {depth:Math.max(0,depth-gravel*expansion),gravel:cover+gravel,spoil,sand,clay}
  }

  // The return value is the earth stock that can go into an uncovered cell.
  deposit(i,amount,gravel,sand,clay){
    const stone=amount*gravel,soil=amount-stone
    const t=this.tile(i,stone>0)
    if(!t)return soil
    const k=this.slot(i)
    const asphalt=t.asphalt[k]>0
    if(!asphalt&&stone>0){
      const previous=t.gravel[k]
      t.gravel[k]+=stone
      t.gravelPack[k]*=previous/t.gravel[k]
    }
    if(t.gravel[k]<=0&&!asphalt)return soil
    if(soil<=0&&(!asphalt||stone<=0))return 0
    // Soil and aggregate pushed onto pavement stay above its binding layer.
    const top=this.cover(t)
    if(asphalt)top.stones[k]+=stone
    if(soil>0){
      const previous=top.spoil[k]
      top.spoil[k]+=soil
      top.sand[k]=(top.sand[k]*previous+sand*soil)/top.spoil[k]
      top.clay[k]=(top.clay[k]*previous+clay*soil)/top.spoil[k]
    }
    return 0
  }

  volume(layer,area){
    let total=0
    for(const t of this.tiles.values())for(let k=0;k<cells;k++){
      total+=layer==='asphalt'?t.asphalt[k]:layer==='gravel'?t.gravel[k]+(t.cover?.stones[k]??0):(t.cover?.spoil[k]??0)
    }
    return total*area
  }
}

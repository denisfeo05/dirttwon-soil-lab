import * as T from 'three/webgpu'

const size=512
const {lerp,smoothstep}=T.MathUtils

function hash(x,y,seed){
  let value=Math.imul(x+41,374761393)+Math.imul(y+71,668265263)+Math.imul(seed,69069)
  value=Math.imul(value^(value>>>13),1274126177)
  return ((value^(value>>>16))>>>0)/4294967296
}

function wrap(i,n){return (i%n+n)%n}

function noise(u,v,nx,ny,seed){
  const x=u*nx,y=v*ny,i=Math.floor(x),j=Math.floor(y)
  const s=x-i,t=y-j,px=s*s*(3-2*s),py=t*t*(3-2*t)
  const left=wrap(i,nx),right=wrap(i+1,nx),top=wrap(j,ny),bottom=wrap(j+1,ny)
  return lerp(lerp(hash(left,top,seed),hash(right,top,seed),px),
    lerp(hash(left,bottom,seed),hash(right,bottom,seed),px),py)
}

function clod(u,v){
  const period=27,x=u*period,y=v*period,i=Math.floor(x),j=Math.floor(y)
  let mound=0
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const col=i+dx,row=j+dy,a=wrap(col,period),b=wrap(row,period)
    const px=x-col-.15-.70*hash(a,b,13),py=y-row-.15-.70*hash(a,b,14)
    const radius=.20+.38*hash(a,b,15)
    const rim=Math.hypot(px,py*.86)+.08*Math.abs(px-py)
    mound=Math.max(mound,(1-smoothstep(rim,radius*.14,radius))*(.48+.52*hash(a,b,16)))
  }
  return mound
}

function sand(u,v,grain){
  const bed=noise(u,v,7,9,1),pockets=noise(u,v,21,24,2)
  const speck=noise(u,v,212,208,3)*.65+grain*.35
  const fleck=smoothstep(speck,.76,.98)
  return [.32+.15*bed+.10*pockets+.31*speck+.10*fleck,
    .18+.12*pockets+.61*speck,.83+.14*speck,.15+.58*pockets+.21*bed]
}

function loam(u,v,grain){
  const bed=noise(u,v,8,7,11),crumb=noise(u,v,79,71,12)
  const lumps=clod(u,v),stone=smoothstep(lumps,.58,.91)
  return [.31+.17*bed+.15*crumb+.14*lumps+.16*stone+.07*grain,
    .10+.15*bed+.16*crumb+.51*lumps+.06*grain,.62+.24*lumps+.10*crumb,.26+.61*lumps+.12*bed]
}

function clay(u,v,grain){
  const tint=noise(u,v,7,9,21),smear=noise(u,v,69,14,22),pores=noise(u,v,186,174,23)
  const groove=1-smoothstep(smear,.15,.46)
  return [.35+.25*tint+.13*smear+.04*pores-.075*groove,
    .41+.21*smear+.12*pores+.04*grain-.14*groove,.46+.32*tint+.13*smear,.23+.61*smear+.06*tint]
}

// Linear channels carry albedo variation, height, roughness and material structure.
// Reconstruct normals from the height gradient after triplanar projection.
function packedTexture(pattern,seed){
  const bytes=new Uint8Array(size*size*4)
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const channels=pattern((col+.5)/size,(row+.5)/size,hash(col,row,seed))
    const index=(row*size+col)*4
    for(let k=0;k<4;k++)bytes[index+k]=Math.round(255*T.MathUtils.clamp(channels[k],0,1))
  }
  const texture=new T.DataTexture(bytes,size,size)
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  texture.magFilter=T.LinearFilter
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.anisotropy=4
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}

export function soilTextures(){
  return {sand:packedTexture(sand,4),loam:packedTexture(loam,17),clay:packedTexture(clay,24)}
}

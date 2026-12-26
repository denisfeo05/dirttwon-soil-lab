import * as T from 'three/webgpu'
import {attribute,mix,normalViewGeometry,normalWorldGeometry,positionLocal,positionView,positionWorld,
  smoothstep,texture,vec2,vec3,vec4} from 'three/tsl'
import {pitch} from '../src/dozer-geometry.js'
import {soilTextures} from './soil-textures.js'
import diffuse from '../public/ground.jpg?inline'

// The companion tile packs turf, aggregate, asphalt and loose-clod variation.
// Seeded periodic noise keeps the material repeatable and available offline.
const size=256
function hash(x,y){
  let n=Math.imul(x+41,374761393)+Math.imul(y+71,668265263)
  n=Math.imul(n^(n>>>13),1274126177)
  return ((n^(n>>>16))>>>0)/4294967296
}
function noise(x,y,period,vertical=period){
  const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j
  const get=(a,b)=>hash((a+period)%period,(b+vertical)%vertical)
  const px=u*u*(3-2*u),py=v*v*(3-2*v)
  const a=T.MathUtils.lerp(get(i,j),get(i+1,j),px)
  const b=T.MathUtils.lerp(get(i,j+1),get(i+1,j+1),px)
  return T.MathUtils.lerp(a,b,py)
}
function stone(x,y,period=34,cracks=false){
  const ix=Math.floor(x),iy=Math.floor(y)
  let near=Infinity,next=Infinity,tone=0
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
    const sx=ix+dx,sy=iy+dz,cx=(sx+period)%period,cy=(sy+period)%period
    const a=hash(cx,cy),b=hash(cy+period,cx)
    const px=x-sx-.13-.74*a,py=y-sy-.13-.74*b
    const distance=(Math.abs(px)+Math.abs(py))*.38+(px*px+py*py)*.62
    if(distance<near){
      next=near;near=distance;tone=a
    }else next=Math.min(next,distance)
  }
  if(cracks)return 1-T.MathUtils.smoothstep(next-near,.018,.096)
  const body=T.MathUtils.smoothstep(next-near,.018,.25)
  return .24+body*(.25+.32*tone)
}

function faceTile(){
  const data=new Uint8Array(size*size*4)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,i=(y*size+x)*4
    const warp=noise(u*13,v*13,13)-.5
    const roots=u*14+.48*Math.sin(v*Math.PI*4)+warp*.51
    const line=roots-Math.floor(roots)
    const branch=line+.21*Math.sin(v*Math.PI*10+u*Math.PI*2)
    const distance=Math.min(Math.abs(line-.50),Math.abs(branch-.32)*1.5)
    const length=T.MathUtils.smoothstep(noise(u*14,v*8,14,8),.43,.67)
    data[i]=255*stone((u+warp*.032+1)*16,(v+1)*16,16,true)
    data[i+1]=255*(1-T.MathUtils.smoothstep(distance,.010,.058))*length
  }
  const tile=new T.DataTexture(data,size,size)
  tile.generateMipmaps=true
  tile.needsUpdate=true
  return tile
}
function reliefTile(){
  const data=new Uint8Array(size*size*4)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,j=(y*size+x)*4
    const broad=noise(u*9,v*9,9),fine=hash(x,y)
    const fibre=noise(u*98,v*45,98,45)
    data[j]=255*(.28+.28*broad+.28*fibre+.12*fine)
    data[j+1]=255*(stone(u*34,v*34)+.11*fine)
    data[j+2]=255*(.34+.16*broad+.27*fine+.10*noise(u*114,v*114,114))
    const clumps=noise(u*42,v*42,42)
    data[j+3]=255*(.12+.29*broad+.49*clumps+.10*fine)
  }
  const tile=new T.DataTexture(data,size,size)
  tile.generateMipmaps=true
  tile.needsUpdate=true
  return tile
}

function tiled(map){
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.anisotropy=4
  return map
}

function triplanar(map,position,weights){
  return texture(map,position.zy).mul(weights.x)
    .add(texture(map,position.xz).mul(weights.y))
    .add(texture(map,position.xy).mul(weights.z))
}

// Project the relief gradient onto the geometric tangent plane, including
// the track stamp. Derivatives keep the mapping stable on both backends.
function reliefNormal(height){
  const sx=positionView.dFdx(),sy=positionView.dFdy()
  const x=sy.cross(normalViewGeometry),y=normalViewGeometry.cross(sx)
  const determinant=sx.dot(x)
  const gradient=x.mul(height.dFdx()).add(y.mul(height.dFdy())).mul(determinant.sign())
  return normalViewGeometry.mul(determinant.abs().max(1e-10)).sub(gradient).normalize()
}

export function terrainMaterial(){
  const earth=tiled(new T.TextureLoader().load(diffuse))
  earth.colorSpace=T.SRGBColorSpace
  const relief=tiled(reliefTile())
  const faces=tiled(faceTile())
  const maps=soilTextures()
  const material=new T.MeshStandardNodeMaterial()
  const masks=attribute('surfaceMix','vec4')
  const state=attribute('soilState','vec4')
  const blend=attribute('soilBlend','vec4')
  const frame=attribute('trackFrame','vec4')
  const work=attribute('soilWork','vec4')
  const tint=attribute('terrainTint','vec4')
  const axes=normalWorldGeometry.abs().pow(5)
  const weights=axes.div(axes.x.add(axes.y).add(axes.z))
  const ground=triplanar(earth,positionWorld.div(3.6),weights)
  const texels=triplanar(relief,positionWorld.div(2.4),weights)
  const detail=triplanar(faces,positionWorld.div(1.7),weights)
  const sandTex=triplanar(maps.sand,positionWorld.div(1.65),weights)
  const loamTex=triplanar(maps.loam,positionWorld.div(2.2),weights)
  const clayTex=triplanar(maps.clay,positionWorld.div(1.85),weights)
  const turf=smoothstep(.22,.72,masks.x.add(texels.r.sub(.5).mul(.23)))
  const gravel=smoothstep(.24,.76,masks.y.add(texels.g.sub(.5).mul(.56)))
  const asphalt=smoothstep(.36,.67,masks.z.add(texels.b.sub(.5).mul(.30)))
  const earthWeight=gravel.max(asphalt).oneMinus()
  const direction=frame.xy.div(frame.xy.length().max(.001))
  const phase=positionLocal.xz.dot(direction).mul(2*Math.PI/pitch)
  const phaseCos=phase.cos(),phaseSin=phase.sin()
  const ridge=frame.z.mul(phaseCos).add(frame.w.mul(phaseSin))
  const flank=frame.w.mul(phaseCos).sub(frame.z.mul(phaseSin))
  const groove=smoothstep(.33,.86,ridge.add(flank.mul(.52).mul(ridge.oneMinus())))
  const track=masks.w.mul(groove).mul(earthWeight)
    .mul(smoothstep(1.05,3.05,phase.fwidth()).oneMinus()).mul(state.w.mul(.82).oneMinus())

  // Texture heights break up the edges of the cut and spoil without leaving
  // a material trace where the corresponding layer does not exist.
  const sandWeight=blend.x.mul(turf.oneMinus())
  const clayWeight=blend.y.mul(turf.oneMinus())
  const loamWeight=sandWeight.add(clayWeight).oneMinus()
  const structure=loamTex.a.mul(loamWeight).add(sandTex.a.mul(sandWeight)).add(clayTex.a.mul(clayWeight))
  const loose=smoothstep(.07,.53,state.z.add(structure.sub(.5).mul(.41)))
    .mul(smoothstep(.022,.095,state.z))
  const fresh=smoothstep(.065,.65,state.y.add(structure.sub(.50).mul(.19)))
    .mul(smoothstep(.012,.065,state.y)).mul(loose.oneMinus())
  const foot=smoothstep(.038,.19,state.z).mul(smoothstep(.44,.78,state.z).oneMinus()).mul(earthWeight)

  const world=positionWorld.xz
  const broad=texture(relief,vec2(world.x.add(world.y.mul(.37)),world.y.sub(world.x.mul(.37))).mul(.13))
  const slope=normalWorldGeometry.xz
  const steepness=slope.length()
  const deposited=work.xy.mul(2).sub(1).mul(work.w)
  const flow=slope.mul(2.1).add(deposited.mul(.72))
  const along=flow.div(flow.length().max(.18))
  // Blend fixed axes to keep streak phase continuous across cells and tiles.
  const directionMix=vec4(along.x,along.y,along.x.add(along.y).mul(Math.SQRT1_2),
    along.x.sub(along.y).mul(Math.SQRT1_2)).abs().pow(7)
  const directionWeight=directionMix.div(directionMix.dot(vec4(1)).max(.001))
  const run=vec4(world.x,world.y,world.x.add(world.y).mul(Math.SQRT1_2),world.x.sub(world.y).mul(Math.SQRT1_2))
  const across=vec4(run.y,run.x,run.w,run.z)
  const tonguePhase=across.mul(36).add(broad.a.mul(8)).add(run.mul(2.5))
  const streak=smoothstep(.11,.84,tonguePhase.sin().mul(.5).add(.5))
    .mul(smoothstep(1.0,3.8,tonguePhase.fwidth()).oneMinus()).dot(directionWeight)
  const tongues=streak
    .mul(smoothstep(.34,.62,sandTex.a.add(broad.r.sub(.50).mul(.25))))
    .mul(smoothstep(.19,.62,steepness)).mul(loose).mul(mix(.08,1,work.w)).mul(work.z.mul(.82).oneMinus())
  const layerPhase=run.mul(23).add(broad.r.mul(6))
  const depositBand=layerPhase.sin().mul(.5).add(.5).pow(2)
    .mul(smoothstep(1.0,3.8,layerPhase.fwidth()).oneMinus()).dot(directionWeight)
    .mul(loose).mul(work.w).mul(smoothstep(.16,.68,steepness).oneMinus()).mul(work.z.oneMinus())
  const trackPrint=masks.w.mul(earthWeight).mul(state.w.oneMinus())
  const compacted=work.z.mul(.65).add(trackPrint.mul(.55)).clamp(0,1).mul(earthWeight)
  const shoulder=smoothstep(.07,.31,trackPrint).mul(smoothstep(.35,.76,trackPrint).oneMinus())
    .mul(smoothstep(.24,.63,structure.add(broad.a.mul(.19))))

  const sandGrain=mix(.69,1.29,sandTex.r).mul(mix(.79,1.14,broad.a.add(sandTex.a).mul(.5)))
  const sandColor=vec3(.182,.138,.093).mul(sandGrain)
    .mul(mix(1,.64,state.x)).mul(fresh.mul(mix(.05,-.16,state.x)).add(1))
    .mul(tongues.mul(.16).sub(depositBand.mul(.19)).add(1))
  const wall=smoothstep(.22,.62,axes.y.oneMinus())
  const roots=detail.g.mul(blend.w).mul(wall).mul(loamWeight).mul(loose.oneMinus())
  const cracks=detail.r.mul(fresh).mul(wall).mul(mix(.82,.33,state.x))
  const bladePhase=positionWorld.x.mul(direction.y).sub(positionWorld.z.mul(direction.x)).mul(156)
  const polish=bladePhase.add(texels.r.mul(.92)).sin().mul(.5).add(.5)
    .mul(fresh).mul(smoothstep(.4,.8,frame.xy.length())).mul(masks.w.oneMinus())
    .mul(smoothstep(.85,2.7,bladePhase.fwidth()).oneMinus())
  const chips=smoothstep(.63,.91,loamTex.a).mul(loose)
  const loamTone=mix(.56,1.32,loamTex.r).mul(mix(.78,1.19,broad.r))
  const loamBare=vec3(.166,.127,.091).mul(loamTone).mul(blend.z.mul(.11).add(1))
    .mul(mix(1,.78,state.x)).mul(mix(1,.72,fresh)).mul(loose.mul(-.1).add(1))
    .add(vec3(.107,.072,.036).mul(chips))
  const loamColor=mix(loamBare,ground.rgb.mul(.89).add(texels.r.mul(.045)),turf)
  const clayColor=vec3(.170,.131,.110).mul(mix(.69,1.20,clayTex.r)).mul(mix(.84,1.13,broad.r))
    .mul(mix(1,.66,state.x)).mul(mix(1,.72,fresh)).mul(cracks.mul(-.61).add(1))
    .add(vec3(.045,.026,.016).mul(polish))
  const earthColor=loamColor.mul(loamWeight).add(clayColor.mul(clayWeight)).add(sandColor.mul(sandWeight))
    .mul(compacted.mul(-.19).add(shoulder.mul(.12)).add(1))
    .add(vec3(.17,.088,.032).mul(roots))
  const aggregate=texels.g.mul(.36).add(.075)
  const asphaltGrain=texels.b.mul(.18).add(.084)
  const color=mix(mix(earthColor,vec3(aggregate),gravel),vec3(asphaltGrain),asphalt)
  material.colorNode=vec4(color.mul(tint.rgb).mul(track.mul(-.22).add(1)).mul(foot.mul(-.17).add(1)),1)
  material.aoNode=foot.mul(-.24).add(1)
  const baseRoughness=tint.w
  const clayFinish=mix(clayTex.b,clayTex.b.mul(.49),state.x).sub(polish.mul(.12)).sub(fresh.mul(.08))
  const sandFinish=mix(sandTex.b,sandTex.b.mul(.57),state.x)
  const loamFinish=mix(mix(loamTex.b,loamTex.b.mul(.65),state.x),mix(.91,.55,state.x),loose).sub(fresh.mul(.11))
  const finish=loamFinish.mul(loamWeight).add(clayFinish.mul(clayWeight)).add(sandFinish.mul(sandWeight))
    .sub(compacted.mul(.1)).clamp(.19,.99)
  material.roughnessNode=mix(baseRoughness,finish,earthWeight.mul(state.w.oneMinus()))
  const loamRelief=loamTex.g.mul(mix(.012,.048,loose)).mul(fresh.mul(-.68).add(1))
    .add(roots.mul(.0035)).add(texels.r.mul(turf).mul(.005))
  const clayRelief=clayTex.g.mul(mix(.005,.021,loose)).mul(fresh.mul(-.61).add(1))
    .sub(cracks.mul(.007)).add(polish.mul(.0017))
  const sandRelief=sandTex.g.mul(mix(.0011,.0024,loose)).mul(fresh.mul(-.38).add(1))
    .add(tongues.mul(.003)).add(depositBand.mul(.0025))
  const earthRelief=loamRelief.mul(loamWeight).add(clayRelief.mul(clayWeight)).add(sandRelief.mul(sandWeight))
    .mul(compacted.mul(-.62).add(1)).add(shoulder.mul(.005))
  const height=mix(mix(earthRelief,texels.g.mul(.014),gravel),texels.b.mul(.004),asphalt)
  material.normalNode=reliefNormal(height.sub(track.mul(.0085)).mul(state.w.mul(-.52).add(1)))
  return material
}

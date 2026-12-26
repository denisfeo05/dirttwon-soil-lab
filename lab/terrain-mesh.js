export const tileCells=100

function tangent(before,after){
  return before*after>0?2*before*after/(before+after):0
}

// Monotone cubic at half a cell. It interpolates terrain heights without
// introducing a higher crest or a deeper rut than the adjacent samples.
function midpoint(a,b,c,d){
  const delta=c-b
  return (b+c)*.5+(tangent(b-a,delta)-tangent(delta,d-c))*.125
}

function rowSample(field,x,z,size,smooth){
  const i=Math.floor(x),offset=z*size
  if(i===x)return field[offset+i]
  const b=field[offset+i],c=field[offset+i+1]
  if(!smooth)return (b+c)*.5
  return midpoint(field[offset+Math.max(0,i-1)],b,c,field[offset+Math.min(size-1,i+2)])
}

function halfSample(field,x,z,size,smooth){
  const j=Math.floor(z),b=rowSample(field,x,j,size,smooth)
  if(j===z)return b
  const c=rowSample(field,x,j+1,size,smooth)
  if(!smooth)return (b+c)*.5
  return midpoint(rowSample(field,x,Math.max(0,j-1),size,smooth),b,c,
    rowSample(field,x,Math.min(size-1,j+2),size,smooth))
}

export function tileSample(tile,x,z,field,size,smooth=true){
  const gx=tile.col*tileCells+x,gz=tile.row*tileCells+z
  const side=z===0?0:z===tileCells?1:x===0?2:x===tileCells?3:-1
  if(side>=0&&tile.edges[side]>tile.stride){
    const horizontal=side<2,offset=horizontal?x:z,stride=tile.edges[side]
    const start=offset-offset%stride
    const t=(offset-start)/stride
    if(t){
      // The boundary must follow the actual segment drawn by the coarser tile.
      const col=horizontal?tile.col*tileCells+start:gx
      const row=horizontal?gz:tile.row*tileCells+start
      const index=row*size+col,end=index+stride*(horizontal?1:size)
      return field[index]*(1-t)+field[end]*t
    }
  }
  if(Number.isInteger(x)&&Number.isInteger(z))return field[gz*size+gx]
  return halfSample(field,gx,gz,size,smooth)
}

export function detailStride(tile,p,size,spacing){
  const half=size/2
  const within=(extra)=>Math.max(Math.abs(tile.x-p.x)-half,Math.abs(tile.z-p.z)-half)<extra
  return spacing>=.19&&within(tile.stride===.5?8:6)?.5:1
}

// Integer samples are written first. Midpoints can blend their material and
// normal attributes from the four surrounding vertices without querying soil.
export function interpolateVertex(attributes,row,col,width){
  const top=row&~1,left=col&~1
  const bottom=top+(row-top)*2,right=left+(col-left)*2
  const a=top*width+left,b=top*width+right,c=bottom*width+left,d=bottom*width+right
  const i=row*width+col
  for(const {array,itemSize} of attributes){
    for(let k=0;k<itemSize;k++){
      array[i*itemSize+k]=(array[a*itemSize+k]+array[b*itemSize+k]+array[c*itemSize+k]+array[d*itemSize+k])*.25
    }
  }
}

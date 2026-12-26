import {BufferAttribute,BufferGeometry} from 'three'

// Both surfaces use world coordinates for texturing. Write the horizontal
// grid straight into the upload buffers, without temporary JS arrays or UVs.
export function gridGeometry(size,n){
  const width=n+1,count=width*width
  const position=new Float32Array(count*3),normal=new Float32Array(count*3)
  const Index=count>65535?Uint32Array:Uint16Array
  const indices=new Index(n*n*6)
  const step=size/n
  let k=0
  for(let row=0;row<=n;row++)for(let col=0;col<=n;col++){
    const a=row*width+col,b=a+width
    position[3*a]=col*step-size/2
    position[3*a+2]=row*step-size/2
    normal[3*a+1]=1
    if(row===n||col===n)continue
    indices[k++]=a;indices[k++]=b;indices[k++]=a+1
    indices[k++]=b;indices[k++]=b+1;indices[k++]=a+1
  }
  const geometry=new BufferGeometry()
  geometry.setIndex(new BufferAttribute(indices,1))
  geometry.setAttribute('position',new BufferAttribute(position,3))
  geometry.setAttribute('normal',new BufferAttribute(normal,3))
  return geometry
}

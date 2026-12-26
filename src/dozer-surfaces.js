import * as T from 'three'

// Bake the relief and the finish from the same scratch pattern. The green
// and blue channels are linear roughness and metalness, independent of sRGB.
export function surfaces(texture){
  function finish(kind,base){
    const paint=kind==='paint',blade=kind==='blade'
    const size=512
    const map=texture(size,size,(g,r)=>{
      const gradient=g.createLinearGradient(0,0,0,size)
      const stops=paint?[base,base,base,base,'#a16c2f']:
        blade?['#625446','#898783','#999d9e','#b9bec0','#e2dfd5']:
        ['#857766','#62564a','#484542','#585049','#a0998c']
      stops.forEach((v,j)=>gradient.addColorStop(j/4,v))
      g.fillStyle=gradient;g.fillRect(0,0,size,size)
      for(let j=0;j<19000;j++){
        const x=r()*size,y=r()*size
        g.fillStyle=r()<.53?'#271704':'#fff8ea'
        g.globalAlpha=r()*(paint?.048:blade?.093:.16)
        if(blade)g.fillRect(x,y,1+r(),1+r()**4*115)
        else g.fillRect(x,y,1+r()**12*24,1+r())
      }
      // Primer underneath edge chips, with a smaller bare steel centre.
      if(paint)for(let i=0;i<165;i++){
        g.save()
        g.translate(256,256);g.rotate(Math.floor(r()*4)*Math.PI/2)
        g.translate(-256,-256)
        const x=r()*512,y=1+r()**4*15,w=1+11*r()**3,h=1+3*r()
        g.globalAlpha=.88;g.fillStyle='#593e26';g.fillRect(x,y,w,h)
        g.fillStyle='#97938b';g.fillRect(x+1,y+.5,w*.74,h*.57)
        g.restore()
      }
      for(let i=0;i<1850;i++){
        const x=r()*512,y=512*r()**.18,d=.2+r()**6*(paint?3:6)
        g.globalAlpha=(.16+r()*.7)*(y/512)**4
        g.fillStyle=r()<.53?'#432715':'#976138'
        g.fillRect(x,y,d*1.6,d*.78)
        if(i%11===0)g.fillRect(x,y,.8,r()*35)
      }
    })
    const pixels=map.image.getContext('2d').getImageData(0,0,size,size).data
    const packed=new Uint8Array(pixels.length),normal=new Uint8Array(pixels.length)
    for(let i=0;i<pixels.length;i+=4){
      const chip=paint&&pixels[i]-pixels[i+2]<95
      const light=pixels[i+1]/255
      packed[i+1]=Math.min(255,chip?124:paint?198-110*light:blade?182-126*light:243-115*light)
      packed[i+2]=chip?187:paint?32:blade?198:137
      packed[i+3]=255
      const x=(i/4)%size,y=Math.floor(i/(size*4))
      const dx=x&&x<size-1?pixels[i-3]-pixels[i+5]:0
      const dy=y&&y<size-1?pixels[i+size*4+1]-pixels[i-size*4+1]:0
      normal[i]=128+Math.max(-90,Math.min(90,dx))
      normal[i+1]=128+Math.max(-90,Math.min(90,dy))
      normal[i+2]=normal[i+3]=255
    }
    function data(bytes){
      const t=new T.DataTexture(bytes,size,size)
      t.flipY=true;t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter
      t.magFilter=T.LinearFilter;t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true
      return t
    }
    const orm=data(packed),strength=paint?.37:blade?.66:.83
    return new T.MeshStandardMaterial({map,roughness:1,metalness:1,roughnessMap:orm,
      metalnessMap:orm,normalMap:data(normal),normalScale:new T.Vector2(strength,strength),
      envMapIntensity:paint?.52:.47,side:blade?T.DoubleSide:T.FrontSide})
  }
  return {gold:finish('paint','#ffb11b'),amber:finish('paint','#df8e0b'),
    face:finish('blade'),sole:finish('track')}
}

export function weathering(root,supports,kit,texture){
  const {part,cyl}=kit
  const dust=texture(768,192,(g,r)=>{
    for(let i=0;i<12500;i++){
      const x=r()*768,y=192-192*r()**3*(.74+.12*Math.sin(x*.034)+.14*Math.sin(x*.089))
      const d=.35+4*r()**6
      g.globalAlpha=.12+.76*r()
      g.fillStyle=r()<.5?'#b8a99a':'#fff6ee'
      g.beginPath();g.ellipse(x,y,d,d*(.7+2*r()),-.41,0,Math.PI*2);g.fill()
    }
  })
  const film=new T.MeshStandardMaterial({map:dust,transparent:true,depthWrite:false,roughness:.91,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  const grease=new T.MeshStandardMaterial({color:0x362719,roughness:.23,metalness:.3})
  const oil=texture(128,256,(g,r)=>{
    for(let i=0;i<100;i++){
      const x=64+(r()-.5)*68
      g.fillStyle='#392415';g.globalAlpha=.08+r()*.19
      g.fillRect(x,0,1+r()*7,(256-Math.abs(x-64)*5)*r())
    }
  })
  const stain=new T.MeshStandardMaterial({map:oil,roughness:.26,transparent:true,depthWrite:false})
  function coat(parent,mat,x,y,z,w,h,angle){
    const patch=part(parent,new T.PlaneGeometry(w,h),mat,x,y,z)
    patch.rotation.y=angle
    patch.castShadow=false;patch.userData.dynamic=true
    return patch
  }
  for(const s of [-1,1]){
    coat(supports,film,s*2.072,0,-2.16,1.18,.13,s*Math.PI/2)
    coat(supports,film,s*2.072,0,-.827,.63,.123,s*Math.PI/2)
    // Foot traffic scuffs the paint around the steps and grab rails.
    coat(root,film,s*1.284,2.162,.964,.756,1.18,0).rotation.x=-Math.PI/2
    coat(root,film,s*1.041,2.025,-.743,.89,.16,s*Math.PI/2)
    coat(root,film,s*1.19,1.626,1.865,.52,.45,s*Math.PI/2)
    cyl(root,grease,s*2.059,.61,.812,.19,.04,'x',32)
    cyl(supports,grease,s*2.079,.315,-1.17,.127,.019,'x',24)
    coat(supports,stain,s*2.054,.036,-1.171,.177,.31,s*Math.PI/2)
    coat(root,stain,s*1.043,2.126,-.415,.078,.31,s*Math.PI/2)
  }
  coat(root,film,0,1.029,2.536,2.19,.277,0)
  let amount=0,last=0
  return sim=>{
    const {p,ticks}=sim
    if(ticks<last||!ticks)amount=0
    const elapsed=Math.max(0,ticks-last)/60
    last=ticks
    const wet=sim.moistureAt(p.x,p.z)
    amount=Math.min(1,amount+elapsed*(Math.abs(p.speed)*.056+p.slip*.19+p.heap*.021)*(.5+wet))
    film.color.set(sim.kind==='clay'?0x914f37:sim.kind==='sand'?0xc99c62:0x795336)
    film.color.multiplyScalar(1-.56*wet)
    film.opacity=.32+.66*amount
    film.roughness=.95-.29*wet*amount
  }
}

export class Engine{
  enabled=true
  start(){
    if(!this.enabled)return
    if(this.ctx){this.ctx.resume();return}
    const ctx=this.ctx=new AudioContext()
    const master=this.gain=ctx.createGain(),filter=this.filter=ctx.createBiquadFilter()
    filter.type='lowpass';filter.frequency.value=185
    master.gain.value=0
    filter.connect(master);master.connect(ctx.destination)
    this.tones=[1,1.52,2.01].map(ratio=>{
      const osc=ctx.createOscillator()
      osc.type='sawtooth';osc.connect(filter);osc.start()
      return {osc,ratio}
    })
    const noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
    const data=noise.getChannelData(0)
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
    const src=ctx.createBufferSource(),g=this.grit=ctx.createGain(),dust=ctx.createBiquadFilter()
    src.buffer=noise;src.loop=true
    dust.type='lowpass';dust.frequency.value=810
    src.connect(dust);dust.connect(g);g.connect(ctx.destination);g.gain.value=0;src.start()
  }
  update(p,paused){
    if(!this.ctx)return
    if(paused||!this.enabled){
      if(this.ctx.state==='running')this.ctx.suspend()
      return
    }
    const t=this.ctx.currentTime,v=Math.abs(p.v)
    this.gain.gain.setTargetAtTime(.039+v*.003,t,.06)
    const contact=Math.min(1,p.load*.21)*Math.min(1,v+p.slip)
    const load=Math.max(contact,p.bucketMode!=='idle'?.58:p.working?Math.min(v*.21,.48):0)
    this.filter.frequency.setTargetAtTime(175+contact*110+p.slip*70,t,.12)
    this.grit.gain.setTargetAtTime(.054*load+v*.006,t,.06)
    for(const {osc,ratio} of this.tones){
      osc.frequency.setTargetAtTime((p.rpm*(.038+p.type*.001)+load*6+Math.sin(t*5)*.8)*ratio,t,.074)
    }
  }
}

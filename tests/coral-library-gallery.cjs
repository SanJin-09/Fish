const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
module.exports=async function gallery(ev,c,wait,port){
  const out=path.resolve('docs/coral-modules/previews');fs.mkdirSync(out,{recursive:true});
  await c('Emulation.setDeviceMetricsOverride',{width:860,height:480,deviceScaleFactor:1,mobile:false});
  await c('Page.navigate',{url:'http://127.0.0.1:'+port+'/?coralLab'});
  for(let i=0;i<150 && !await ev('!!window.coralLab');i++)await wait(100);
  const assets=await ev('coralLab.query().map(({faces,coarseFaces,...rest})=>({...rest,triangles:[faces.length,coarseFaces.length]}))');
  const {createHash}=require('node:crypto');const hashes=new Set();
  async function shot(name,options,n){
    assert.equal(await ev('coralLab.set('+JSON.stringify(options)+')'),n);
    await ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
    const {data}=await c('Page.captureScreenshot',{format:'png',clip:{x:225,y:0,width:635,height:480,scale:1}});
    const png=Buffer.from(data,'base64'),hash=createHash('sha256').update(png).digest('hex');
    assert(!hashes.has(hash),'identical frame '+name);hashes.add(hash);
    fs.writeFileSync(path.join(out,name+'.png'),png);
  }
  for(const a of assets)await shot(a.id,{species:a.speciesId,role:a.role,variant:a.variantId,size:'single'},1);
  for(const species of ['staghorn','brain','tube','table']){
    for(const [size,n] of Object.entries({S:2,M:7,L:16,XL:29}))await shot(species+'-'+size,{species,size,sun:1,zoom:1},n);
    await shot(species+'-far',{species,size:'L',sun:1,zoom:.55},16);
    await shot(species+'-night',{species,size:'L',sun:0,zoom:.55},16);
  }
  await shot('tube-guides',{species:'tube',size:'single',role:'core',variant:1,guides:true,sun:1,yaw:45,zoom:1},1);
  await shot('table-source',{species:'table',role:'standard',mode:'source',guides:false},1);
  const audits=[];
  const audit=require('./coral-library-depth.cjs').toString();
  for(const species of ['staghorn','brain','tube','table']){
    const result=await ev('('+audit+')('+JSON.stringify(species)+')');
    console.log(result);
    assert(result.overlapCells>0 && result.emptyCells>0 && result.mismatches===0);
    assert(result.maxRootOverlap<1e-5 && result.maxGroundGap<1e-5);
    audits.push(result);
  }
  fs.writeFileSync(path.join(out,'../depth-check.json'),JSON.stringify(audits,null,2)+'\n');
  fs.writeFileSync(path.join(out,'../catalog.json'),JSON.stringify(assets,null,2)+'\n');
  console.log(assets.length+' assets, '+hashes.size+' distinct rendered frames');
};

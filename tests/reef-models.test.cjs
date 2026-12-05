const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'../entities/reef',name+'.js'),'utf8');
const models=vm.runInNewContext(read('landscape')+read('decoration-models')+'\nReefModels');
test('stone and leaf are closed oriented two-manifolds with positive volume',()=>{
  for(const {positions:p,indices:f} of [models.stone,models.leaf,models.shortLeaf]) {
    const edges=new Map();let volume=0;
    for(let i=0;i<f.length;i+=3){
      const [a,b,c]=f.slice(i,i+3);
      for(const [u,v] of [[a,b],[b,c],[c,a]]) {
        const k=[Math.min(u,v),Math.max(u,v)].join(',');
        const pair=edges.get(k)||[0,0]; pair[+(u>v)]++;edges.set(k,pair);
      }
      const [x,y,z]=[a,b,c].map(n=>p.slice(3*n,3*n+3));
      const cross=[y[1]*z[2]-y[2]*z[1],y[2]*z[0]-y[0]*z[2],y[0]*z[1]-y[1]*z[0]];
      volume+=x.reduce((s,n,k)=>s+n*cross[k],0)/6;
    }
    assert(volume>0);for(const pair of edges.values()) assert.deepEqual(pair,[1,1]);
  }
});
test('stone reproduces all original Three.js anchoring triangles',async()=>{
  const {IcosahedronGeometry}=await import('../vendor/three-r180/three.module.min.js');
  const p=new IcosahedronGeometry(1,1).attributes.position, expected=[];
  const key=v=>v.map(n=>Math.round(n*1e5)).join(',');
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),f=1+.17*Math.sin(3*x+4*z)*Math.cos(5*y-z);
    expected.push(key([x*f,Math.sign(y)*Math.abs(y)**.72*f,z*f]));
  }
  const triangles=points=>Array.from({length:points.length/3},(_,i)=>points.slice(i*3,i*3+3).sort().join('|')).sort();
  const {positions,indices}=models.stone;
  assert.deepEqual(triangles(Array.from(indices,i=>key(positions.slice(i*3,i*3+3)))),triangles(expected));
});
test('water current keeps the leaf root fixed and moves its tip continuously',()=>{
  const b={x:1,y:0,z:2,bend:1,height:3,width:.5,c:1,s:0};
  assert.deepEqual(models.leafPoint(b,0,0,0,1),models.leafPoint(b,0,0,0,3));
  const tip=t=>models.leafPoint(b,1,1,0,t);
  assert(Math.abs(tip(1).x-tip(3).x)>.01);
  assert(Math.abs(tip(1).x-tip(1.01).x)<.004);
});

test('LOD hysteresis and sealed four-section leaf preserve rest geometry at shared stations',()=>{
  assert.equal(models.leafLod(1,16,0),1);
  assert.equal(models.leafLod(1,18,1),1);
  assert.equal(models.leafLod(1,18,0),0);
  assert.equal(models.leafLod(1,20,1),0);
  const low=models.shortLeaf.positions,high=models.leaf.positions;
  for(let i=0;i<low.length/3;i++){
    const j=i===16?32:8*Math.floor(i/4)+i%4;
    assert.deepEqual(low.slice(i*3,i*3+3),high.slice(j*3,j*3+3));
  }
});

test('colony detail responds to projected size and retains the previous level in the transition band',()=>{
  assert.equal(models.colonyLod(1,24,0),1);
  assert.equal(models.colonyLod(1,26,1),1);
  assert.equal(models.colonyLod(1,26,0),0);
  assert.equal(models.colonyLod(1,30,1),0);
});

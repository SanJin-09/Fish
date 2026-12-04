// Local units are fractions of the snout-to-peduncle length (+Y dorsal).
// Caps cross the membrane along a local plane, leaving the fin base sand-coloured.
const BlacktipShape = {
  key:'blacktip', length:1.275, pivot:.56, focusSpan:1.15,
  sections:[
    [0,.012,.018,-.014],[.045,.039,.059,-.012],[.105,.065,.086,-.005],
    [.18,.091,.102,.001],[.28,.107,.107,.008],[.39,.111,.100,.012],
    [.51,.100,.085,.012],[.63,.078,.065,.007],[.74,.056,.043,.002],
    [.84,.036,.027,-.001],[.93,.022,.016,.002],[1,.022,.014,.012]
  ],
  fins:[],
  fans:[
    {...medianFin('dorsal',[.40,.107],[[-.11,-.005],[-.048,.059],[.051,.194],
      [.062,.190],[.058,.052],[.097,.001],[.126,-.019]],.004),cap:[0,1,0,.137],silhouette:true},
    {...medianFin('secondDorsal',[.85,.029],[[-.038,-.002],[.025,.054],[.031,.017],[.061,-.006]],.005),cap:[0,1,0,.037]},
    {...medianFin('tail',[1,.012],[[-.015,.018],[.055,.059],[.182,.180],[.275,.234],
      [.239,.147],[.204,.121],[.209,.111],[.082,.013],[.068,-.014]],.035,'tail'),
      cap:[0,1,0,.165],silhouette:true},
    {...medianFin('tail',[1,.012],[[.068,-.014],[.125,-.131],[.082,-.112],
      [.011,-.042],[-.014,-.015]],.035,'tail'),cap:[0,-1,0,.094],silhouette:true},
    ...pairedFins('pectoral',[.27,-.034,.091],[[0,.027,.005],[.072,.010,.13],
      [.189,-.070,.25],[.19,-.077,.239],[.144,-.059,.100],[.084,-.018,.008]],.026)
      .map(fin=>({...fin,cap:[0,0,Math.sign(fin.root[2]),.184],silhouette:true})),
    ...pairedFins('pelvic',[.63,-.052,.028],[[0,.007,.005],[.079,-.051,.064],
      [.100,-.050,.056],[.083,-.014,.017]],.015).map(fin=>({...fin,cap:[0,-1,0,.039]})),
    {...medianFin('anal',[.84,-.03],[[-.045,.003],[.025,-.047],[.065,-.047],[.043,-.005]],.005),cap:[0,-1,0,.037]}
  ],
  eye:{x:.119,y:.016,z:.085,rx:.014,ry:.012}, conformDetails:true,
  // Requiem sharks have five separate openings on each side.
  gillArcs:Array.from({length:5},(_,i)=>[[.197+i*.015,.034],[.207+i*.015,.008],[.194+i*.015,-.029]]),
  colors:{back:[128,118,109],side:[176,161,139],belly:[248,245,228],fin:[174,148,120],
    tail:[164,143,124],finRim:[155,132,111],cap:[32,35,39],eye:[33,35,38],iris:[175,157,120],gill:[94,83,76]},
  patternLevels:2, // Broad stored back/side/belly bands cover the overview mesh.
  surfaceMaterial(s,h,base) { return h<-.37+.12*Math.cos(5*s) ? 'belly' : base; },
  amplitude:.071,exponent:2.45,wave:4.6,turnBend:.115,idleFrequency:.32,frequency:1.18,
  velocityResponse:12,skyFill:.21,overviewStride:2,projectedArea:[.043,.19],
  lodThresholds:[6500,4000,22,5]
};

// Radial inflation is greatest over the abdomen. Swell the attachments with the
// skin and progressively erect the spines. Both poses share topology and phase.
const PorcupineShape = {
  key:'porcupinefish',length:1.21,pivot:.51,focusSpan:.93,
  sections:[
    [0,.035,.036,-.031],[.055,.105,.099,-.017],[.135,.173,.149,.004],
    [.24,.212,.188,.012],[.36,.222,.204,.010],[.49,.213,.196,.008],
    [.61,.184,.166,.013],[.72,.143,.125,.019],[.81,.095,.080,.019],
    [.89,.051,.042,.012],[.95,.030,.025,.009],[1,.028,.020,.009]
  ],
  fins:[],
  fans:[
    medianFin('dorsal',[.805,.102],[[-.050,.003],[.013,.097],[.061,.107],[.092,.069],[.075,-.018]],.12),
    medianFin('anal',[.809,-.067],[[-.048,-.006],[.022,-.087],[.069,-.087],[.087,-.047],[.065,.012]],.12),
    medianFin('tail',[1,.009],[[-.012,.017],[.075,.064],[.159,.092],[.195,.069],
      [.211,.012],[.203,-.048],[.165,-.082],[.067,-.053],[-.013,-.018]],.055,'tail'),
    ...pairedFins('pectoral',[.34,-.022,.181],[[.004,.035,.006],[.051,.072,.070],
      [.117,.061,.100],[.139,.008,.117],[.113,-.042,.089],[.044,-.040,.028]],.195,'pectoral')
  ], // Diodontids lack pelvic fins.
  eye:{x:.183,y:.079,z:.150,rx:.041,ry:.045},conformDetails:true,
  operculum:[[.298,.029],[.279,-.005],[.30,-.044]],
  colors:{back:[159,130,85],side:[223,187,121],belly:[245,235,217],spot:[124,95,63],
    fin:[198,170,113],finRim:[169,143,95],tail:[170,141,92],pectoral:[214,182,123],
    spine:[199,171,122],eye:[34,31,27],iris:[218,188,132],gill:[127,99,66]},
  surfaceMaterial(s,h,base) {
    if (s>.13 && s<.83 && h>-.47) {
      const x=s*8+.28*Math.sin(5*h), y=2.2*h+.45*Math.sin(20*s);
      if ((x-Math.floor(x)-.48)**2+(y-Math.floor(y)-.48)**2<.048) return 'spot';
    }
    return base;
  },
  morphLengthGain:1,morphResponse:12,
  morphAmount:fish=>Number(!!fish.inflatedUntil),
  morphVertex(x,y,z) {
    const swell=Math.sin(Math.PI*Math.min(1,x))**.70;
    return [x,y*(1+.91*swell),z*(1+1.11*swell)];
  },
  addDetails({sections,lod,add,tri,morphTips}) {
    if (lod>=4) return;
    const count=[10,8,6,4][lod];
    for (let row=1;row<sections.length-1;row++) {
      const [x,h,w,offset]=sections[row];
      if(x<.22 || x>.83) continue;
      for(let i=0;i<count;i++) {
        const a=2*Math.PI*(i+.5*(row%2))/count, c=Math.cos(a), s=Math.sin(a);
        const y=offset+h*c, z=w*s, r=.018;
        const root=add(x-r,y-.012*c,z-.012*s);
        const left=add(x+r,y-.014*c-r*s,z-.014*s+r*c);
        const right=add(x+r,y-.014*c+r*s,z-.014*s-r*c);
        const tip=add(x+.055,y+.026*c,z+.026*s);
        const raised=this.morphVertex(x+.016,y,z);
        morphTips.set(tip,[raised[0],raised[1]+.095*c,raised[2]+.095*s]);
        tri(root,left,tip,'spine'); tri(left,right,tip,'spine'); tri(right,root,tip,'spine');
      }
    }
  },
  amplitude:.025,exponent:3.3,wave:4.0,turnBend:.044,idleFrequency:1.65,frequency:3.25,
  velocityResponse:8,skyFill:.22,overviewStride:2,projectedArea:[.143,.24],
  lodThresholds:[240,85,15,4]
};
